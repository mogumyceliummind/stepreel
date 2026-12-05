// 依輸出裝置記音量(D-0028 第 8 點):耳機、喇叭各記一份音量與靜音,切換裝置時自動套用。
// 預設關閉。瀏覽器要有麥克風權限才給輸出裝置的 ID 與名稱;權限只用來讀裝置清單,不收音。

const FLAG_KEY = 'stepreel-watch-device-audio';
const MAP_KEY = 'stepreel-watch-device-volumes';

interface Saved {
  volume: number;
  muted: boolean;
}

interface Device {
  key: string;
  label: string;
}

interface Options {
  video: HTMLVideoElement;
  button: HTMLButtonElement;
  say: (text: string, ms?: number) => void;
}

let opts: Options;
let enabled = false;
/** 目前的輸出裝置;還不知道是 null */
let current: Device | null = null;
/** 每次 sync 加一;插拔耳機常連發好幾次 devicechange,較舊的結果晚到時要丟掉 */
let syncSeq = 0;

function load<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 不能存就只在這次有效
  }
}

/** 系統目前的預設輸出裝置。Chrome 的「預設」項目和實際裝置的 groupId 相同,用實際裝置的 deviceId 當 key */
async function defaultOutput(): Promise<Device | null> {
  const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
  const def = list.find((d) => d.deviceId === 'default') ?? list[0];
  if (!def?.label) return null; // 沒有權限時沒有名稱
  const real = list.find((d) => d.deviceId !== 'default' && d.groupId === def.groupId);
  const label = (real ?? def).label.replace(/^(預設|Default)\s*-\s*/, '');
  // 對不到實際裝置時用 groupId(也是瀏覽器給的雜湊),不用名稱當 key:名稱可能帶人名
  return { key: real?.deviceId ?? def.groupId, label };
}

function render() {
  const b = opts.button;
  b.setAttribute('aria-pressed', String(enabled));
  b.dataset.tip = enabled
    ? `依輸出裝置記音量:開${current ? `(${current.label})` : ''}`
    : '依輸出裝置記音量:關';
}

/** 換到新裝置:有記過就套用,沒記過就把目前的音量記給它 */
async function sync(announce: boolean) {
  const seq = ++syncSeq;
  const dev = await defaultOutput().catch(() => null);
  if (!enabled || seq !== syncSeq) return;
  if (!dev) {
    // 權限被撤銷了
    setEnabled(false);
    opts.say('沒有麥克風權限,已關閉「依輸出裝置記音量」', 5000);
    return;
  }
  const changed = dev.key !== current?.key;
  current = dev;
  render();
  if (!changed) return;
  const saved = load<Record<string, Partial<Saved>>>(MAP_KEY, {})[dev.key];
  // 存的值壞掉(被改過)就當成沒記過
  if (saved && typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1) {
    // current 已經換成新裝置,接著觸發的 volumechange 回存的就是這組值
    opts.video.volume = saved.volume;
    opts.video.muted = saved.muted === true;
    if (announce) opts.say(`${dev.label}:${saved.muted ? '靜音' : `音量 ${Math.round(saved.volume * 100)}%`}`);
  } else {
    remember();
  }
}

/** 音量或靜音變了:記到目前的裝置 */
export function remember() {
  if (!enabled || !current) return;
  const map = load<Record<string, Saved>>(MAP_KEY, {});
  map[current.key] = { volume: opts.video.volume, muted: opts.video.muted };
  store(MAP_KEY, map);
}

function setEnabled(on: boolean) {
  enabled = on;
  if (!on) current = null;
  store(FLAG_KEY, on);
  render();
}

/** 打開時要一次麥克風權限,拿到就立刻關掉,不收音 */
async function toggle() {
  if (enabled) {
    setEnabled(false);
    opts.say('已關閉。麥克風權限可在瀏覽器的網站設定撤銷', 5000);
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
  } catch {
    opts.say('沒有麥克風權限,不能分辨輸出裝置', 5000);
    return;
  }
  setEnabled(true);
  await sync(false);
  if (current) opts.say(`已開啟,目前是 ${current.label}`, 4000);
}

export function initDeviceAudio(o: Options) {
  opts = o;
  if (!navigator.mediaDevices?.enumerateDevices) {
    o.button.hidden = true;
    return;
  }
  o.button.addEventListener('click', () => void toggle());
  navigator.mediaDevices.addEventListener('devicechange', () => void sync(true));
  enabled = load<boolean>(FLAG_KEY, false) === true;
  render();
  if (enabled) void sync(false);
}
