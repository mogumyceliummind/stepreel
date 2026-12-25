// 影片播放器:開啟本機影片,旋轉、逐格、存下畫面。安裝後可在系統設為影片的預設程式(file_handlers)。
import { initDeviceAudio, remember as rememberDevice } from './device-audio';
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
const osd = $('osd');
const needsVideo = ['play', 'back', 'next', 'left', 'right', 'save', 'lasso-on', 'copy', 'clip-mark'].map((id) => $<HTMLButtonElement>(id));

const DEFAULT_FPS = 30;
const MULT_KEY = 'stepreel-watch-step';
const RATE_KEY = 'stepreel-watch-rate';
/** 音量與靜音,存成 { volume, muted } */
const AUDIO_KEY = 'stepreel-watch-audio';
const REPEAT_KEY = 'stepreel-watch-repeat';
/** 逐格一次最多跳幾格;步進器每次乘或除以 2 */
const MAX_MULT = 8;
/** 播放速度的範圍與步進器每次的增減 */
const RATE_MIN = 0.25;
const RATE_MAX = 4;
const RATE_STEP = 0.25;
/** 逐格一次跳幾格 */
let mult = 1;
let rate = 1;
/** 整支影片循環播放(D-0030) */
let repeat = false;
let file: File | null = null;
let url = '';
let angle: Clip['angle'] = 0;
let fps = DEFAULT_FPS;
/** 影像軌結束的時間;音軌常常比較長,逐格超過這裡會出現錯的畫面 */
let videoEnd = Infinity;
let noticeTimer = 0;
let osdTimer = 0;
/** 逐格時是程式暫停的,pause 事件不叫出控制列 */
let quietPause = false;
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

/** 角落的短暫提示:逐格、調速度的快捷鍵用,只在觀看模式(D-0029) */
function hint(text: string) {
  if (tutoring()) return;
  clearTimeout(osdTimer);
  osd.textContent = text;
  osd.hidden = false;
  osdTimer = window.setTimeout(() => (osd.hidden = true), 1200);
}

function clock(sec: number): string {
  const s = Number.isFinite(sec) ? Math.floor(sec) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
}

/** 到百分之一秒,逐格時看得出差別 */
function clockFine(sec: number): string {
  const cs = Math.floor(((Number.isFinite(sec) ? sec : 0) % 1) * 100);
  return `${clock(sec)}.${String(cs).padStart(2, '0')}`;
}

function syncTime() {
  seek.value = String(video.currentTime);
  const d = video.duration;
  seek.style.setProperty('--p', String(Number.isFinite(d) && d > 0 ? Math.min(1, video.currentTime / d) : 0));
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
  video.playbackRate = rate;
  syncRepeat();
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

function step(dir: -1 | 1): boolean {
  if (!ready()) return false;
  if (!video.paused) quietPause = true;
  video.pause();
  video.currentTime = stepTime(video.currentTime, fps, dir * mult, Math.min(video.duration, videoEnd));
  return true;
}

/** 用快捷鍵逐格:控制列不出來,角落顯示跳了幾格與時間 */
function stepKey(dir: -1 | 1) {
  if (step(dir)) hint(`${dir > 0 ? '+' : '−'}${mult} 格 · ${clockFine(video.currentTime)}`);
}

function rateKey(r: number) {
  setRate(r);
  hint(`速度 ${rate}×`);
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
  syncRepeat();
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

/** 存設定;不能存(隱私模式、空間滿)就只在這次有效 */
function remember(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 不處理
  }
}

function recall(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function setMult(n: number, save = true) {
  mult = Math.min(MAX_MULT, Math.max(1, n));
  $('mult-value').textContent = `x${mult}`;
  $('mult-value').setAttribute('aria-label', `每次跳 ${mult} 格,按一下恢復 1 格`);
  limit('mult-down', mult <= 1, 'mult-value');
  limit('mult-up', mult >= MAX_MULT, 'mult-value');
  if (save) remember(MULT_KEY, mult);
}

function setRate(r: number, save = true) {
  // 取到 0.25 的倍數,避免連按累積出 0.7500001
  rate = Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(r / RATE_STEP) * RATE_STEP));
  video.playbackRate = rate;
  $('rate-value').textContent = `${rate}×`;
  $('rate-value').setAttribute('aria-label', `速度 ${rate} 倍,按一下恢復`);
  limit('rate-down', rate <= RATE_MIN, 'rate-value');
  limit('rate-up', rate >= RATE_MAX, 'rate-value');
  if (save) remember(RATE_KEY, rate);
}

function setRepeat(on: boolean, save = true) {
  repeat = on;
  syncRepeat();
  $('repeat').setAttribute('aria-pressed', String(on));
  $('repeat').dataset.tip = `循環播放:${on ? '開' : '關'}(L)`;
  if (save) remember(REPEAT_KEY, on);
}

/**
 * 原生的 loop 接回開頭時不會觸發 pause、ended,控制列不會每一輪跳出來。
 * 只在播放中打開:暫停時跳到結尾,瀏覽器也會因為 loop 跳回開頭。
 * 教學模式不用,否則「循環這一步」標到影片結尾時會回到影片開頭;由 ended 處理。
 */
function syncRepeat() {
  video.loop = repeat && !video.paused && !tutoring();
}

/** 步進器到上下限時停用按鈕;焦點在它上面就移到中間的數值,鍵盤使用者不會掉到頁首 */
function limit(id: string, off: boolean, fallback: string) {
  const b = $<HTMLButtonElement>(id);
  if (off && document.activeElement === b) $(fallback).focus();
  b.disabled = off;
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
  video.addEventListener(e, () => {
    syncRepeat();
    const play = $('play');
    const word = video.paused ? '播放' : '暫停';
    play.classList.toggle('playing', !video.paused);
    play.setAttribute('aria-label', word);
    play.dataset.tip = `${word}(空白鍵)`;
  });
}
video.addEventListener('play', endLasso);
video.addEventListener('play', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(frameLoop);
});
video.addEventListener('timeupdate', tick); // 背景分頁的 requestAnimationFrame 很慢
// 步驟標到影片最後一格時,播到結尾就停了,走不到終點的判斷;不循環步驟時才看整支循環
video.addEventListener('ended', () => {
  const back = loopTarget(lastTime, Infinity) ?? (repeat ? 0 : null);
  if (back === null) return;
  jump(back);
  void video.play().catch(() => {});
});
/** 音量條留著靜音前的音量,只把喇叭打叉 */
function syncVolume() {
  volume.value = String(video.volume);
  const mute = $('mute');
  mute.setAttribute('aria-pressed', String(video.muted));
  mute.dataset.tip = video.muted ? '取消靜音(M)' : '靜音(M)';
  mute.dataset.level = video.volume === 0 ? '0' : video.volume < 0.5 ? '1' : '2';
  volume.parentElement?.classList.toggle('muted', video.muted);
}

/** 說明框放不下時改成對齊按鈕的左或右邊;寬度用字型估算,::after 量不到 */
let tipCtx: CanvasRenderingContext2D | null = null;
function alignTip(el: HTMLElement) {
  const text = el.dataset.tip ?? '';
  tipCtx ??= document.createElement('canvas').getContext('2d');
  if (!tipCtx) return;
  tipCtx.font = `12px ${getComputedStyle(el).fontFamily}`;
  const half = (tipCtx.measureText(text).width + 18) / 2;
  const r = el.getBoundingClientRect();
  const mid = r.left + r.width / 2;
  const align = mid - half < 4 ? 'start' : mid + half > document.documentElement.clientWidth - 4 ? 'end' : '';
  if (align) el.dataset.tipAlign = align;
  else delete el.dataset.tipAlign;
}
video.addEventListener('volumechange', () => {
  syncVolume();
  remember(AUDIO_KEY, { volume: video.volume, muted: video.muted });
  rememberDevice();
});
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
on('mult-down', () => setMult(mult / 2));
on('mult-up', () => setMult(mult * 2));
on('mult-value', () => setMult(1));
on('rate-down', () => setRate(rate - RATE_STEP));
on('rate-up', () => setRate(rate + RATE_STEP));
on('rate-value', () => setRate(1));
on('repeat', () => setRepeat(!repeat));
on('mute', () => (video.muted = !video.muted));
on('full', fullscreen);
on('open', () => picker.click());
on('open-big', () => picker.click());
video.addEventListener('click', toggle);
video.addEventListener('dblclick', fullscreen);
seek.addEventListener('input', () => jump(Number(seek.value)));
volume.addEventListener('input', () => setVolume(Number(volume.value)));
picker.addEventListener('change', () => {
  const f = picker.files?.[0];
  picker.value = ''; // 再選同一個檔案也要觸發
  if (f) open(f);
});

const KEYS: Record<string, () => void> = {
  ' ': toggle,
  k: toggle,
  ',': () => stepKey(-1),
  '.': () => stepKey(1),
  '<': () => (tutoring() ? setHere('start') : stepKey(-1)),
  '>': () => (tutoring() ? setHere('end') : stepKey(1)),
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
  l: () => setRepeat(!repeat),
  '-': () => rateKey(rate - RATE_STEP),
  '=': () => rateKey(rate + RATE_STEP),
  '+': () => rateKey(rate + RATE_STEP),
  '0': () => rateKey(1),
  arrowleft: () => ready() && jump(video.currentTime - 5),
  arrowright: () => ready() && jump(video.currentTime + 5),
  arrowup: () => setVolume(video.volume + 0.05),
  arrowdown: () => setVolume(video.volume - 0.05),
};
/** 觀看模式下不叫出控制列的快捷鍵(D-0029) */
const QUIET = new Set([',', '.', '<', '>', '-', '=', '+', '0']);
document.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  const quiet = !tutoring() && !e.ctrlKey && !e.metaKey && !e.altKey && QUIET.has(key);
  if (!quiet) wake();
  if (e.ctrlKey || e.metaKey || e.altKey || e.target === $('clip-title')) return;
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
for (const el of [seek, volume]) el.addEventListener('change', () => el.blur());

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

// 沒有操作時收起控制列(D-0029):觀看模式視窗與全螢幕都收,教學模式只在全螢幕收
const IDLE_MS = 2500;
let idleTimer = 0;
function canHide(): boolean {
  if (document.querySelector('#bar:hover, #side:hover, #steps:hover')) return false;
  if (tutoring()) return document.fullscreenElement !== null;
  return loaded && !video.ended && !lassoActive();
}
function wake() {
  const root = document.documentElement;
  root.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => {
    if (canHide()) root.classList.add('idle');
  }, IDLE_MS);
}
for (const ev of ['mousemove', 'pointerdown'] as const) document.addEventListener(ev, wake);
document.addEventListener('fullscreenchange', wake);
video.addEventListener('play', wake);
video.addEventListener('ended', wake);
video.addEventListener('pause', () => {
  if (quietPause) quietPause = false;
  else wake();
});

// 進度條上方顯示滑鼠位置的時間;拇指寬 16px,可點的範圍左右各內縮 8px
const seekTip = $('seek-tip');
$('seek-wrap').addEventListener('pointermove', (e) => {
  if (seek.disabled || !Number.isFinite(video.duration)) return;
  const r = seek.getBoundingClientRect();
  const k = Math.min(1, Math.max(0, (e.clientX - r.left - 8) / (r.width - 16)));
  seekTip.textContent = clock(k * video.duration);
  seekTip.style.left = `${Math.min(r.width - 24, Math.max(24, e.clientX - r.left))}px`;
  seekTip.hidden = false;
});
$('seek-wrap').addEventListener('pointerleave', () => (seekTip.hidden = true));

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
for (const ev of ['pointerenter', 'focusin'] as const) {
  document.addEventListener(ev, (e) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null;
    if (el) alignTip(el);
  }, true);
}
// 讀回上次的設定;沒有或不合法就用預設值
const savedMult = Number(recall(MULT_KEY));
setMult([1, 2, 4, 8].includes(savedMult) ? savedMult : 1, false);
const savedRate = Number(recall(RATE_KEY));
setRate(savedRate >= RATE_MIN && savedRate <= RATE_MAX ? savedRate : 1, false);
setRepeat(recall(REPEAT_KEY) === true, false);
const audio = recall(AUDIO_KEY) as { volume?: unknown; muted?: unknown } | null;
if (typeof audio?.volume === 'number' && audio.volume >= 0 && audio.volume <= 1) video.volume = audio.volume;
if (typeof audio?.muted === 'boolean') video.muted = audio.muted;
syncVolume();
// 開著時,裝置記過的音量會蓋過上面的全域值
initDeviceAudio({ video, button: $<HTMLButtonElement>('device-audio'), say });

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
