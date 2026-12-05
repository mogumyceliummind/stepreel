// 錄製頁與影片播放器的 Service Worker(D-0022、D-0025):建置時產生 dist/sw.js、dist/watch/sw.js。
// 不用 vite-plugin-pwa:預先快取的清單從這次建置的輸出算出來,寫進 sw.js;
// 清單或檔案內容變了,sw.js 的內容就變,瀏覽器據此發現新版。
import type { Plugin, Rolldown } from 'vite';

/** 兩個 App 各一份,只快取自己用到的檔案;試播頁、M1 實測頁、step-reel.js 不經過快取 */
const APPS = [
  { entry: 'main', dir: '', prefix: 'stepreel-' },
  { entry: 'watch', dir: 'watch/', prefix: 'stepreel-watch-' },
];

export function pwa(): Plugin {
  return {
    name: 'stepreel-sw',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      for (const { entry: name, dir, prefix } of APPS) {
        const entry = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry && c.name === name);
        if (!entry || entry.type !== 'chunk') this.error(`找不到入口 ${name}`);
        const html = `${dir}index.html`;
        if (!bundle[html]) this.error(`找不到 ${html}`);

        // 從入口沿著 import 收集 JS,加上它們引用的 CSS 與資源
        const files = new Set<string>([html]);
        const visit = (f: string) => {
          const c = bundle[f];
          if (!c || c.type !== 'chunk' || files.has(f)) return;
          files.add(f);
          c.viteMetadata?.importedCss.forEach((x) => files.add(x));
          c.viteMetadata?.importedAssets.forEach((x) => files.add(x));
          c.imports.forEach(visit);
          c.dynamicImports.forEach(visit);
        };
        visit(entry.fileName);

        const list = [...files].sort();
        for (const f of list) if (!bundle[f]) this.error(`快取清單裡的 ${f} 不在建置輸出`);
        // 版本取所有快取檔案內容的雜湊:index.html 改字(檔名不變)也算新版
        const version = fnv1a(list.map((f) => f + '\0' + content(bundle[f])).join('\0'));
        // 清單改成相對於 sw.js 所在的資料夾
        const urls = list.map((f) => (f.startsWith(dir) ? f.slice(dir.length) : `../${f}`));

        this.emitFile({
          type: 'asset',
          fileName: `${dir}sw.js`,
          source: `// 由 vite.pwa.ts 產生,不要手改\n(${swMain.toString()})(${[urls, version, prefix].map((x) => JSON.stringify(x)).join(', ')});\n`,
        });
      }
    },
  };
}

function content(o: Rolldown.OutputChunk | Rolldown.OutputAsset): string {
  if (o.type === 'chunk') return o.code;
  return typeof o.source === 'string' ? o.source : Array.from(o.source, (b) => String.fromCharCode(b)).join('');
}

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---- 以下是 sw.js 本體:轉成字串後在 Service Worker 裡執行,不能引用這個檔案的其他東西 ----

interface SwEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface SwFetchEvent extends SwEvent {
  request: Request;
  respondWith(r: Promise<Response>): void;
}
interface SwScope {
  location: Location;
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', fn: (e: SwEvent) => void): void;
  addEventListener(type: 'fetch', fn: (e: SwFetchEvent) => void): void;
  addEventListener(type: 'message', fn: (e: MessageEvent) => void): void;
}

/**
 * 預先快取 index.html 與它的 JS、CSS(檔名有雜湊),之後一律從快取回應,離線也能用。
 * 清單以外的請求(試播頁、M1 頁、step-reel.js、圖示、manifest)完全不攔,照常走網路。
 * 新版裝好後停在 waiting,等頁面按「重新載入」送 skip-waiting 才接手(D-0022 第 3 點)。
 */
function swMain(files: string[], version: string, prefix: string) {
  const sw = self as unknown as SwScope;
  const CACHE = prefix + version;
  // sw.js 所在的資料夾(/stepreel/ 或 /stepreel/watch/),也是註冊範圍
  const base = new URL('./', sw.location.href).href;
  const urls = files.map((f) => new URL(f, base).href);
  const index = new URL('index.html', base).href;

  sw.addEventListener('install', (e) => {
    // cache: 'reload' 跳過 HTTP 快取(Pages 有 10 分鐘),避免拿到舊的 index.html 配新清單
    e.waitUntil(caches.open(CACHE).then((c) => c.addAll(urls.map((u) => new Request(u, { cache: 'reload' })))));
  });

  sw.addEventListener('activate', (e) => {
    e.waitUntil(
      (async () => {
        // 同網域的其他專案、另一個 App 也有快取:只刪「自己的前綴 + 版本」的舊版
        const own = new RegExp(`^${prefix}[0-9a-f]{8}$`);
        for (const k of await caches.keys()) if (own.test(k) && k !== CACHE) await caches.delete(k);
        await sw.clients.claim();
      })(),
    );
  });

  sw.addEventListener('message', (e) => {
    if (e.data === 'skip-waiting') void sw.skipWaiting();
  });

  sw.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const u = new URL(req.url);
    u.search = '';
    u.hash = '';
    let key = u.href;
    // 網址沒寫 index.html 也給快取的頁面
    if (req.mode === 'navigate' && key === base) key = index;
    if (!urls.includes(key)) return;
    e.respondWith(
      caches
        .open(CACHE)
        .then((c) => c.match(key))
        .then((r) => r ?? fetch(req)),
    );
  });
}
