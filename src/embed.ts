// 錄製頁的嵌入碼(D-0020):線上版 step-reel.js 加套件 manifest 的完整網址,產生兩行 HTML。

/** 線上版播放元件(D-0018 不版本化;第一次不相容修改前凍結,D-0020 第 4 點) */
export const PLAYER_URL = 'https://mogumyceliummind.github.io/stepreel/step-reel.js';

const STORE_KEY = 'stepreel.embed.packageUrl';

export type Parsed<T> = { ok: true; value: T; warning?: string } | { ok: false; error: string };

/**
 * 使用者填的套件網址 → manifest.json 的完整網址。
 * 可以填資料夾(結尾有沒有 `/` 都可以)或直接填 `.../manifest.json`。
 */
export function manifestUrl(input: string): Parsed<string> {
  const text = input.trim();
  if (!text) return { ok: false, error: '填入套件資料夾的網址。' };
  let u: URL;
  try {
    u = new URL(text);
  } catch {
    return { ok: false, error: '要填完整網址,以 https:// 開頭。' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, error: '要填完整網址,以 https:// 開頭。' };
  if (u.username || u.password) return { ok: false, error: '網址不能帶帳號密碼。' };
  u.hash = '';
  if (!/\/manifest\.json$/i.test(u.pathname)) {
    const last = u.pathname.slice(u.pathname.lastIndexOf('/') + 1);
    // 只擋常見的檔案;資料夾名稱可能有點(例如 v1.2)
    if (/\.(zip|html?|json|js|mp4|webm|webp|gif|png|jpe?g)$/i.test(last)) return { ok: false, error: `「${last}」不是套件資料夾;填 zip 解壓後、放 manifest.json 的資料夾網址。` };
    if (u.search) return { ok: false, error: '資料夾網址不能帶「?」參數;要帶參數請直接填 manifest.json 的網址。' };
    u.pathname = (u.pathname.endsWith('/') ? u.pathname : u.pathname + '/') + 'manifest.json';
  }
  const warning =
    u.protocol === 'http:' && !isLocalHost(u.hostname) ? 'http 網址放在 https 的網頁上會被瀏覽器擋下;能用 https 就用 https。' : undefined;
  return { ok: true, value: u.href, warning };
}

function isLocalHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
}

/** 自動前進次數:留空回傳 null(不輸出屬性,用套件的設定) */
export function loopsAttr(input: string): Parsed<number | null> {
  const text = input.trim();
  if (!text) return { ok: true, value: null };
  const n = Number(text);
  if (!Number.isInteger(n) || n < 0 || n > 99) return { ok: false, error: '自動前進次數填 0 ~ 99 的整數,或留空。' };
  return { ok: true, value: n };
}

function escAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 兩行嵌入碼;不放說明文字(D-0008) */
export function embedCode(manifest: string, loops: number | null): string {
  const extra = loops === null ? '' : ` advance-after-loops="${loops}"`;
  return `<script type="module" src="${escAttr(PLAYER_URL)}"></script>\n<step-reel src="${escAttr(manifest)}"${extra}></step-reel>`;
}

function load(): string {
  try {
    return localStorage.getItem(STORE_KEY) ?? '';
  } catch {
    return '';
  }
}

function save(value: string) {
  try {
    localStorage.setItem(STORE_KEY, value);
  } catch {
    // 私密視窗或封鎖網站資料時存不了,不影響產生嵌入碼
  }
}

export interface EmbedElements {
  url: HTMLInputElement;
  loops: HTMLInputElement;
  code: HTMLTextAreaElement;
  copy: HTMLButtonElement;
  state: HTMLElement;
}

/** 接上錄製頁的嵌入碼區塊 */
export function initEmbed(el: EmbedElements) {
  el.url.value = load();

  const update = () => {
    const m = manifestUrl(el.url.value);
    const l = loopsAttr(el.loops.value);
    if (!m.ok || !l.ok) {
      el.code.value = '';
      el.copy.disabled = true;
      // 還沒填網址時不算錯,只是還不能產生
      el.state.textContent = !m.ok && !el.url.value.trim() && l.ok ? '' : !m.ok ? m.error : (l as { error: string }).error;
      el.state.classList.toggle('error', !!el.state.textContent);
      return;
    }
    el.code.value = embedCode(m.value, l.value);
    el.copy.disabled = false;
    el.state.textContent = m.warning ?? '';
    el.state.classList.toggle('error', !!m.warning);
  };

  el.url.addEventListener('input', () => {
    save(el.url.value.trim());
    update();
  });
  el.loops.addEventListener('input', update);

  el.copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(el.code.value);
      el.state.textContent = '已複製。';
      el.state.classList.remove('error');
    } catch {
      el.code.focus();
      el.code.select();
      el.state.textContent = '不能自動複製;已選取程式碼,請按 Ctrl+C。';
      el.state.classList.add('error');
    }
  };

  update();
}
