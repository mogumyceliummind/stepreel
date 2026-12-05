// 影片播放器:開啟本機影片,旋轉、逐格、存下畫面。安裝後可在系統設為影片的預設程式(file_handlers)。
import { dropPending, hasUnexported, initClips, loopTarget, mark, onRotate, onTime, onVideo, setHere, setMode, tutoring, type Clip } from './clips';
import { framePng, frameSize, snapFps, stamp, stepTime } from './frames';
import { endLasso, lassoActive, lassoRegion, startLasso } from './lasso';
import { initUpdates } from './pwa';
import { version } from '../package.json';

interface LaunchQueue {
  setConsumer(fn: (p: { files?: readonly FileSystemFileHandle[] }) => void): void;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage');
const video = $<HTMLVideoElement>('video');
const seek = $<HTMLInputElement>('seek');
const volume = $<HTMLInputElement>('volume');
const picker = $<HTMLInputElement>('file');
const notice = $('notice');
const needsVideo = ['play', 'back', 'next', 'left', 'right', 'save', 'lasso-on', 'copy', 'clip-mark'].map((id) => $<HTMLButtonElement>(id));

const DEFAULT_FPS = 30;
const MULT_KEY = 'stepreel-watch-step';
const mults = [...document.querySelectorAll<HTMLButtonElement>('#mult button')];
/** 逐格一次跳幾格 */
let mult = 1;
let file: File | null = null;
let url = '';
let angle: Clip['angle'] = 0;
let fps = DEFAULT_FPS;
/** 影像軌結束的時間;音軌常常比較長,逐格超過這裡會出現錯的畫面 */
let videoEnd = Infinity;
let noticeTimer = 0;
/** 目前這支影片能不能轉檔 */
let convertible: Promise<boolean> = Promise.resolve(false);
/** 影片載入後要做的事;沒有就從頭播 */
let afterLoad: (() => void) | null = null;
/** 上一次看到的播放位置;循環選中的步驟用(D-0027) */
let lastTime = 0;
/** 目前的影片載入好了(換影片到 loadedmetadata 之間是 false) */
let loaded = false;

const ready = () => video.readyState >= 2 && video.videoWidth > 0;

function say(text: string, ms = 2000) {
  clearTimeout(noticeTimer);
  notice.textContent = text;
  notice.hidden = false;
  if (ms) noticeTimer = window.setTimeout(() => (notice.hidden = true), ms);
}

function clock(sec: number): string {
  const s = Number.isFinite(sec) ? Math.floor(sec) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
}

function syncTime() {
  seek.value = String(video.currentTime);
  $('now').textContent = clock(video.currentTime);
}

function syncDuration() {
  const ok = Number.isFinite(video.duration);
  seek.disabled = !ok;
  seek.max = ok ? String(video.duration) : '0';
  $('total').textContent = clock(video.duration);
}

function rotate(dir: -1 | 1 | 0) {
  setAngle((dir ? (angle + dir * 90 + 360) % 360 : 0) as Clip['angle']);
  onRotate(angle);
}

function setAngle(a: Clip['angle']) {
  endLasso();
  angle = a;
  video.style.setProperty('--angle', `${angle}deg`);
  video.classList.toggle('side', angle % 180 !== 0);
}

function open(f: File) {
  file = f;
  afterLoad = null;
  dropPending();
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(f);
  notice.hidden = true;
  $('empty').hidden = true;
  $('info').textContent = '';
  document.title = `${f.name} - stepreel 播放器`;
  fps = DEFAULT_FPS;
  videoEnd = Infinity;
  loaded = false;
  // 不通知步驟:換到某一步的影片時,方向由那一步決定
  setAngle(0);
  needsVideo.forEach((b) => (b.disabled = true));
  video.src = url;
  video.playbackRate = Number($<HTMLSelectElement>('rate').value);
  convertible = inspect(f);
}

/** 讀格率,並在音軌不能播時提示(瀏覽器會直接靜音,不會報錯)。回傳畫面能不能轉檔 */
async function inspect(f: File): Promise<boolean> {
  const { ALL_FORMATS, BlobSource, Input } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(f), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    const rate = track ? (await track.computePacketStats(200)).averagePacketRate : 0;
    const end = track ? await track.computeDuration() : 0;
    const silent = audio !== null && !(await audio.canDecode());
    const ok = track !== null && (await track.canDecode());
    if (f !== file) return ok;
    if (rate > 0) fps = snapFps(rate);
    if (end > 0) videoEnd = end;
    $('info').textContent = [
      track && `${track.displayWidth}×${track.displayHeight}`,
      rate > 0 && `${fps} fps`,
      track?.codec,
      audio && (audio.codec ?? '未知音訊'),
    ].filter(Boolean).join(' · ');
    if (silent && !video.error) say(`這個瀏覽器可能不能播這支影片的聲音(${audio.codec ?? '未知格式'})`, 6000);
    return ok;
  } catch {
    // 讀不懂的容器:能不能播由 <video> 決定,格率用預設值
    return false;
  } finally {
    input.dispose();
  }
}

function toggle() {
  if (!ready()) return;
  if (video.paused) void video.play().catch(() => {});
  else video.pause();
}

function step(dir: -1 | 1) {
  if (!ready()) return;
  video.pause();
  video.currentTime = stepTime(video.currentTime, fps, dir * mult, Math.min(video.duration, videoEnd));
}

/** 跳到步驟的影片與位置並暫停;是另一支影片的就先開那一支 */
function show(c: Clip, t: number, done?: () => void) {
  const go = () => {
    setAngle(c.angle);
    video.pause();
    jump(t);
    done?.();
  };
  if (c.file === file && ready()) return go();
  open(c.file);
  afterLoad = go;
}

function jump(t: number) {
  video.currentTime = t;
  lastTime = t;
}

/** 目前畫面的縮圖(長邊 240),方向和畫面上看到的一樣;跳轉中就等跳完 */
async function thumb(): Promise<string> {
  if (video.seeking) await new Promise((ok) => video.addEventListener('seeked', ok, { once: true }));
  const { w, h } = frameSize(video, angle);
  const k = Math.min(1, 240 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.scale(k, k);
  ctx.drawImage(video, -video.videoWidth / 2, -video.videoHeight / 2);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/** 檢查要不要循環選中的步驟,並更新修剪時間軸的指針 */
function tick() {
  const t = video.currentTime;
  // 播到結尾時留著結尾前的位置,給 ended 判斷要不要循環
  if (video.ended) return onTime();
  const back = video.paused ? null : loopTarget(lastTime, t);
  if (back === null) lastTime = t;
  else jump(back);
  onTime();
}

let ticking = false;
/** 播放中每一格跑一次 tick */
function frameLoop() {
  if (video.paused) {
    ticking = false;
    return;
  }
  tick();
  requestAnimationFrame(frameLoop);
}

function setMult(n: number) {
  mult = n;
  mults.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.value) === n)));
}

function lasso() {
  if (lassoActive()) return endLasso();
  if (!ready()) return;
  video.pause();
  const { w, h } = frameSize(video, angle);
  startLasso(w, h);
  say('按住拖曳圈選範圍,Esc 取消', 4000);
}

async function save() {
  if (!ready() || !file) return;
  const region = lassoRegion();
  const name = `${file.name.replace(/\.[^.]+$/, '')}_${stamp(video.currentTime)}${angle ? `_r${angle}` : ''}${region ? '_lasso' : ''}.png`;
  try {
    const png = framePng(video, angle, region);
    endLasso();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await png);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    say('已存成 PNG');
  } catch {
    say('無法存下這個畫面');
  }
}

async function copy() {
  if (!ready()) return;
  try {
    const region = lassoRegion();
    const png = framePng(video, angle, region);
    endLasso();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    say(region ? '已複製圈選範圍' : '已複製畫面');
  } catch {
    say('無法複製這個畫面');
  }
}

function fullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => {});
}

function setVolume(v: number) {
  video.volume = Math.min(1, Math.max(0, v));
  video.muted = false;
}

// ---- 影片事件 ----

video.addEventListener('loadedmetadata', async () => {
  const src = video.src;
  // MediaRecorder 錄的 WebM 沒寫長度:跳到很後面,瀏覽器就會算出來
  if (video.duration === Infinity) {
    const done = new Promise((ok) => video.addEventListener('seeked', ok, { once: true }));
    video.currentTime = 1e7;
    await done;
    if (src !== video.src) return;
    video.currentTime = 0;
  }
  if (!video.videoWidth) say('這個瀏覽器不能播這支影片的畫面', 0);
  needsVideo.forEach((b) => (b.disabled = false));
  loaded = video.videoWidth > 0;
  onVideo();
  if (afterLoad) afterLoad();
  else void video.play().catch(() => {});
  afterLoad = null;
});
video.addEventListener('durationchange', () => {
  syncDuration();
  onVideo();
});
video.addEventListener('timeupdate', syncTime);
video.addEventListener('seeking', syncTime);
video.addEventListener('seeking', onTime);
video.addEventListener('seeked', () => (lastTime = video.currentTime));
for (const e of ['play', 'pause']) {
  video.addEventListener(e, () => ($('play').textContent = video.paused ? '播放' : '暫停'));
}
video.addEventListener('play', endLasso);
video.addEventListener('play', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(frameLoop);
});
video.addEventListener('timeupdate', tick); // 背景分頁的 requestAnimationFrame 很慢
// 步驟標到影片最後一格時,播到結尾就停了,走不到終點的判斷
video.addEventListener('ended', () => {
  const back = loopTarget(lastTime, Infinity);
  if (back === null) return;
  jump(back);
  void video.play().catch(() => {});
});
video.addEventListener('volumechange', () => (volume.value = String(video.muted ? 0 : video.volume)));
video.addEventListener('error', () => {
  needsVideo.forEach((b) => (b.disabled = true));
  say(`這個瀏覽器不能播「${file?.name ?? ''}」的格式`, 0);
});

// ---- 操作 ----

const on = (id: string, fn: () => void) => $(id).addEventListener('click', fn);
on('play', toggle);
on('back', () => step(-1));
on('next', () => step(1));
on('left', () => rotate(-1));
on('right', () => rotate(1));
on('save', () => void save());
on('copy', () => void copy());
on('lasso-on', lasso);
on('lasso-save', () => void save());
on('lasso-copy', () => void copy());
on('lasso-cancel', endLasso);
for (const b of mults) {
  b.addEventListener('click', () => {
    setMult(Number(b.value));
    try {
      localStorage.setItem(MULT_KEY, b.value);
    } catch {
      // 不能存就只在這次有效
    }
  });
}
on('full', fullscreen);
on('open', () => picker.click());
on('open-big', () => picker.click());
video.addEventListener('click', toggle);
video.addEventListener('dblclick', fullscreen);
seek.addEventListener('input', () => jump(Number(seek.value)));
volume.addEventListener('input', () => setVolume(Number(volume.value)));
$('rate').addEventListener('change', (e) => (video.playbackRate = Number((e.target as HTMLSelectElement).value)));
picker.addEventListener('change', () => {
  const f = picker.files?.[0];
  picker.value = ''; // 再選同一個檔案也要觸發
  if (f) open(f);
});

const KEYS: Record<string, () => void> = {
  ' ': toggle,
  k: toggle,
  ',': () => step(-1),
  '.': () => step(1),
  '<': () => (tutoring() ? setHere('start') : step(-1)),
  '>': () => (tutoring() ? setHere('end') : step(1)),
  t: () => setMode(!tutoring()),
  '[': () => ready() && rotate(-1),
  ']': () => ready() && rotate(1),
  s: () => void save(),
  c: () => void copy(),
  a: lasso,
  i: () => void mark(),
  // 圈選中先取消圈選,再按一次才取消片段
  escape: () => (lassoActive() ? endLasso() : dropPending()),
  f: fullscreen,
  m: () => (video.muted = !video.muted),
  arrowleft: () => ready() && jump(video.currentTime - 5),
  arrowright: () => ready() && jump(video.currentTime + 5),
  arrowup: () => setVolume(video.volume + 0.05),
  arrowdown: () => setVolume(video.volume - 0.05),
};
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target === $('clip-title')) return;
  const key = e.key.toLowerCase();
  // 焦點在控制項上時,空白鍵與方向鍵留給控制項
  const onControl = e.target instanceof Element && e.target.closest('button, input, select');
  if (onControl && (key === ' ' || key.startsWith('arrow'))) return;
  const fn = KEYS[key];
  if (!fn) return;
  e.preventDefault();
  fn();
});
// 用滑鼠按按鈕不搶焦點,之後空白鍵仍是播放/暫停(修剪把手要拿焦點,才能用 ← → 逐格)
for (const id of ['bar', 'steps', 'side']) {
  $(id).addEventListener('mousedown', (e) => {
    if (e.target instanceof Element && e.target.closest('button:not(.handle)')) e.preventDefault();
  });
}
for (const el of [seek, volume, $('rate')]) el.addEventListener('change', () => el.blur());

document.addEventListener('dragover', (e) => {
  e.preventDefault();
  stage.classList.add('drop');
});
document.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) stage.classList.remove('drop');
});
document.addEventListener('drop', (e) => {
  e.preventDefault();
  stage.classList.remove('drop');
  const f = e.dataTransfer?.files[0];
  if (f) open(f);
});

// 全螢幕時,滑鼠停住就收起控制列
let idleTimer = 0;
document.addEventListener('mousemove', () => {
  const root = document.documentElement;
  root.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => root.classList.add('idle'), 2500);
});

initClips({
  // 跳轉中 readyState 會暫時變低,這裡只看影片有沒有載入
  current: () => (file && loaded ? { file, time: video.currentTime, angle } : null),
  limit: () => (loaded && Number.isFinite(video.duration) ? Math.min(video.duration, videoEnd) : 0),
  canConvert: () => convertible,
  show,
  seek: (t) => {
    video.pause();
    jump(t);
  },
  step: (t, n) => stepTime(t, fps, n, Math.min(video.duration, videoEnd)),
  mult: () => mult,
  thumb,
  say,
});
needsVideo.forEach((b) => (b.disabled = true));
try {
  const saved = Number(localStorage.getItem(MULT_KEY));
  if (mults.some((b) => Number(b.value) === saved)) setMult(saved);
} catch {
  // 讀不到就用預設的 1 格
}

// 離線可用(D-0025);版本號、檢查更新、提示新版(D-0026)
const checkUpdate = initUpdates({
  updateState: $('update'),
  reloadBtn: $<HTMLButtonElement>('update-reload'),
  canReload: () => {
    // 片段不保存,重新載入就沒了
    if (hasUnexported()) say('先匯出或刪除片段,再更新', 4000);
    return !hasUnexported();
  },
});
$('version').textContent = `v${version}`;
if (checkUpdate) {
  const b = $<HTMLButtonElement>('check-update');
  b.hidden = false;
  b.addEventListener('click', async () => {
    b.disabled = true;
    b.textContent = '檢查中…';
    const r = await checkUpdate();
    b.disabled = false;
    b.textContent = '檢查更新';
    say({ latest: '已是最新版本', available: '有新版本,按下方的「立即更新」', failed: '無法確認有沒有新版本,請稍後再試' }[r], 4000);
  });
}

// 從檔案總管開啟(安裝後)
const queue = (window as unknown as { launchQueue?: LaunchQueue }).launchQueue;
queue?.setConsumer((p) => {
  const h = p.files?.[0];
  if (h) void h.getFile().then(open, () => say('無法讀取這個檔案'));
});
