// PWA 部分(D-0022):註冊 Service Worker、提示新版(錄製頁與播放器共用),接收「用 App 開啟」的 zip(錄製頁)。
// sw.js 只在正式建置產生(vite.pwa.ts),開發伺服器不註冊,免得快取擋住改動。

interface LaunchParams {
  files?: readonly FileSystemFileHandle[];
}
interface LaunchQueue {
  setConsumer(fn: (p: LaunchParams) => void): void;
}

export interface UpdateOptions {
  /** 新版提示(含重新載入按鈕) */
  updateState: HTMLElement;
  reloadBtn: HTMLButtonElement;
  /** 回傳 false 時不重新載入(例如錄影、轉檔中);自己負責告訴使用者原因 */
  canReload(): boolean;
}

export interface PwaOptions extends UpdateOptions {
  /** 在檔案總管用 App 開啟 zip 時(只有 Chromium 的 file_handlers) */
  openFile(f: File): void;
}

export function initPwa(o: PwaOptions) {
  const queue = (window as unknown as { launchQueue?: LaunchQueue }).launchQueue;
  queue?.setConsumer((p) => {
    const h = p.files?.[0];
    if (h && h.kind === 'file') void h.getFile().then(o.openFile, () => {});
  });
  initUpdates(o);
}

export function initUpdates(o: UpdateOptions) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  // 按下重新載入才換版;第一次安裝時 clients.claim 也會觸發 controllerchange,那時不重整
  let requested = false;
  sw.addEventListener('controllerchange', () => {
    if (requested) location.reload();
  });

  const offer = (reg: ServiceWorkerRegistration) => {
    o.updateState.hidden = false;
    o.reloadBtn.onclick = () => {
      if (!o.canReload()) return;
      requested = true;
      // 看按下當時的 waiting(提示後可能又來了更新的版本);
      // 沒有 waiting 表示另一個分頁已經換版,直接重整就會拿到新版
      if (reg.waiting) reg.waiting.postMessage('skip-waiting');
      else location.reload();
    };
  };

  // 相對於頁面:/stepreel/sw.js,範圍 /stepreel/;播放器是 /stepreel/watch/
  sw.register('sw.js', { scope: './' }).then(
    (reg) => {
      // 已經有舊版時,新版裝好才提示;第一次安裝不提示。
      // 不看 sw.controller:第一次開播放器時,控制頁面的可能是錄製頁的 Service Worker
      if (reg.waiting && reg.active) offer(reg);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        const first = !reg.active;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && !first) offer(reg);
        });
      });
      // 開著不關的 App 視窗也會定期檢查新版(離線時失敗,忽略)
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    },
    (e) => console.warn('Service Worker 註冊失敗', e),
  );
}
