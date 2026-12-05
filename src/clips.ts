// 教學步驟(D-0024、D-0027):在影片上標起訖,一個片段是一步,匯出成教學套件。
// 教學模式下有步驟列、設定欄、全片進度條上的範圍標示、放大的修剪時間軸;修剪就是改片段的起訖。
import type { ClipRange } from './convert';

export interface Clip extends ClipRange {
  file: File;
  /** 起點那一格的縮圖(data URL) */
  thumb: string;
}

interface Player {
  /** 目前的影片與位置;還不能播時是 null */
  current(): { file: File; time: number; angle: ClipRange['angle'] } | null;
  /** 影片可用的長度(影像軌結束);還不能播時是 0 */
  limit(): number;
  /** 這支影片的畫面能不能轉檔 */
  canConvert(): Promise<boolean>;
  /** 開啟片段的影片(需要時)、轉成片段的方向、跳到 t、暫停;完成後呼叫 done */
  show(clip: Clip, t: number, done?: () => void): void;
  /** 跳到 t 並暫停(目前這支影片) */
  seek(t: number): void;
  /** 從 t 移動 n 格後的時間 */
  step(t: number, n: number): number;
  /** 目前一次跳幾格 */
  mult(): number;
  /** 目前畫面的縮圖;等跳轉完成才擷取 */
  thumb(): Promise<string>;
  say(text: string, ms?: number): void;
}

/** 太短的片段循環起來只是閃爍 */
const MIN_SECONDS = 0.1;
/** 修剪時間軸在片段前後多看的長度:片段長度的一半,至少 1 秒、最多 5 秒 */
const lanePad = (len: number) => Math.min(5, Math.max(1, len / 2));
const MODE_KEY = 'stepreel-watch-mode';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const list = $('clip-list');
const pendingBox = $('clip-pending');
const markBtn = $('clip-mark');
const modeBtn = $('mode');
const title = $<HTMLInputElement>('clip-title');
const exportBtn = $<HTMLButtonElement>('clip-export');
const progress = $<HTMLProgressElement>('clip-progress');
const cancelBtn = $<HTMLButtonElement>('clip-cancel');
const marks = $('marks');
const trimBox = $('trim');
const lane = $('lane');
const laneRange = $('lane-range');
const laneHead = $('lane-head');
const laneStart = $('lane-start');
const laneEnd = $('lane-end');
const loopBox = $<HTMLInputElement>('loop');

let player: Player;
let clips: Clip[] = [];
let selected: Clip | null = null;
let pending: { file: File; time: number; thumb: Promise<string> } | null = null;
/** 新步驟插在第幾個位置;null 是最後 */
let insertAt: number | null = null;
let job: AbortController | null = null;
/** 清單每改一次加一;和匯出時的值相同代表都匯出了 */
let revision = 0;
let exported = 0;
/** 修剪時間軸的範圍;拖拉中固定,不跟著把手跑 */
let view: { from: number; to: number } | null = null;
let dragging: 'start' | 'end' | null = null;

const baseName = (f: File) => f.name.replace(/\.[^.]+$/, '');
export const tutoring = () => document.body.classList.contains('tutor');

function clock(sec: number): string {
  const t = Math.round(sec * 100);
  return `${Math.floor(t / 6000)}:${String(Math.floor(t / 100) % 60).padStart(2, '0')}.${String(t % 100).padStart(2, '0')}`;
}

function button(text: string, label: string, fn: () => void, cls = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  b.title = label;
  b.setAttribute('aria-label', label);
  if (cls) b.className = cls;
  b.addEventListener('click', fn);
  return b;
}

// ---- 模式 ----

export function setMode(on: boolean) {
  document.body.classList.toggle('tutor', on);
  modeBtn.setAttribute('aria-pressed', String(on));
  try {
    localStorage.setItem(MODE_KEY, on ? 'tutor' : 'watch');
  } catch {
    // 不能存就只在這次有效
  }
  render();
}

// ---- 畫面 ----

function render() {
  pendingBox.hidden = !pending;
  if (pending) pendingBox.querySelector('span')!.textContent = `從 ${clock(pending.time)} 開始`;
  markBtn.textContent = pending ? '結束片段' : '開始片段';
  markBtn.classList.toggle('marking', !!pending);
  renderList();
  renderSide();
  renderMarks();
  renderLane();
  exportBtn.hidden = !!job;
  exportBtn.disabled = !clips.length;
  progress.hidden = cancelBtn.hidden = !job;
}

function renderList() {
  // 重畫會丟掉鍵盤焦點:記下是哪一個按鈕,畫完還回去
  const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key;
  const gap = (i: number) => {
    const on = (insertAt ?? clips.length) === i;
    const b = button('+', i === clips.length ? '新步驟加在最後' : `新步驟插在第 ${i + 1} 步之前`, () => {
      insertAt = i === clips.length ? null : i;
      render();
    }, 'gap');
    b.setAttribute('aria-pressed', String(on));
    b.dataset.key = `gap${i}`;
    const li = document.createElement('li');
    li.className = 'gap-item';
    li.append(b);
    return li;
  };
  const items: HTMLLIElement[] = [];
  clips.forEach((c, i) => {
    const n = i + 1;
    items.push(gap(i));
    const li = document.createElement('li');
    li.className = 'card';
    li.classList.toggle('on', c === selected);
    const main = button('', `第 ${n} 步(${c.file.name},${clock(c.start)} – ${clock(c.end)})`, () => select(c));
    main.className = 'card-main';
    main.dataset.key = `card${i}`;
    main.setAttribute('aria-pressed', String(c === selected));
    const img = document.createElement('img');
    img.alt = '';
    if (c.thumb) img.src = c.thumb;
    const num = document.createElement('b');
    num.textContent = String(n);
    const meta = document.createElement('span');
    // 混用多支影片時才標出是哪一支
    const mixed = clips.some((x) => x.file !== c.file);
    meta.textContent = `${(c.end - c.start).toFixed(1)} 秒${mixed ? ` · ${baseName(c.file)}` : ''}`;
    main.append(img, num, meta);
    const tools = document.createElement('span');
    tools.className = 'card-tools';
    tools.append(
      button('‹', `第 ${n} 步往前`, () => move(i, -1)),
      button('›', `第 ${n} 步往後`, () => move(i, 1)),
      button('×', `刪除第 ${n} 步`, () => remove(c), 'danger'),
    );
    (tools.children[0] as HTMLButtonElement).disabled = i === 0;
    (tools.children[1] as HTMLButtonElement).disabled = i === clips.length - 1;
    [...tools.children].forEach((b, k) => ((b as HTMLElement).dataset.key = `tool${i}-${k}`));
    li.append(main, tools);
    items.push(li);
  });
  items.push(gap(clips.length));
  list.replaceChildren(...items);
  if (focusKey) list.querySelector<HTMLElement>(`[data-key="${focusKey}"]`)?.focus();
}

const ANGLE_TEXT: Record<number, string> = { 0: '原本', 90: '右轉 90°', 180: '180°', 270: '左轉 90°' };

function renderSide() {
  $('side-empty').hidden = !!selected;
  $('side-step').hidden = !selected;
  if (!selected) return;
  const c = selected;
  $('side-title').textContent = `第 ${clips.indexOf(c) + 1} 步`;
  $('side-file').textContent = c.file.name;
  $('side-start').textContent = clock(c.start);
  $('side-end').textContent = clock(c.end);
  $('side-len').textContent = `${(c.end - c.start).toFixed(2)} 秒`;
  $('side-angle').textContent = ANGLE_TEXT[c.angle];
}

/** 全片進度條上標出這支影片的步驟與還沒結束的起點 */
function renderMarks() {
  const now = player?.current();
  const len = player?.limit() ?? 0;
  if (!now || !len) return marks.replaceChildren();
  const pct = (t: number) => `${(Math.min(t, len) / len) * 100}%`;
  const bars = clips
    .filter((c) => c.file === now.file)
    .map((c) => {
      const d = document.createElement('div');
      d.className = c === selected ? 'mark on' : 'mark';
      d.style.left = pct(c.start);
      d.style.width = `calc(${pct(c.end)} - ${pct(c.start)})`;
      return d;
    });
  if (pending && pending.file === now.file) {
    const d = document.createElement('div');
    d.className = 'mark pending';
    d.style.left = pct(pending.time);
    bars.push(d);
  }
  marks.replaceChildren(...bars);
}

/** 修剪時間軸:選中步驟的前後一段,兩個把手是起訖 */
function renderLane() {
  const now = player?.current();
  const c = selected;
  trimBox.hidden = !c || !now || now.file !== c.file;
  if (trimBox.hidden || !c || !now) return;
  const len = player.limit();
  if (!dragging || !view) {
    const pad = lanePad(c.end - c.start);
    view = { from: Math.max(0, c.start - pad), to: Math.min(len, c.end + pad) };
  }
  const span = view.to - view.from || 1;
  const pct = (t: number) => `${((Math.min(Math.max(t, view!.from), view!.to) - view!.from) / span) * 100}%`;
  laneStart.style.left = pct(c.start);
  laneEnd.style.left = pct(c.end);
  laneRange.style.left = pct(c.start);
  laneRange.style.width = `calc(${pct(c.end)} - ${pct(c.start)})`;
  laneHead.style.left = pct(now.time);
  $('lane-info').textContent = `${clock(view.from)} – ${clock(view.to)}`;
}

/** 播放位置改變時(timeupdate、seeking)只更新指針,不重畫整個清單 */
export function onTime() {
  if (!tutoring()) return;
  renderLane();
}

/** 換影片、影片長度確定後重畫進度條的標示 */
export function onVideo() {
  render();
}

// ---- 編輯 ----

function changed() {
  revision++;
  render();
}

function select(c: Clip) {
  selected = c;
  view = null;
  render();
  player.show(c, c.start, render);
}

function move(i: number, dir: -1 | 1) {
  const j = i + dir;
  if (j < 0 || j >= clips.length) return;
  [clips[i], clips[j]] = [clips[j], clips[i]];
  changed();
}

function remove(c: Clip) {
  const i = clips.indexOf(c);
  clips = clips.filter((x) => x !== c);
  if (selected === c) selected = null;
  if (insertAt !== null && insertAt > i) insertAt--;
  changed();
}

/** 改選中步驟的一端;檢查長度與範圍 */
function setSide(side: 'start' | 'end', t: number, quiet = false): boolean {
  const c = selected;
  const now = player.current();
  if (!c || !now) return false;
  if (now.file !== c.file) {
    player.say('這一步是另一支影片的,先點步驟');
    return false;
  }
  const limit = player.limit();
  const v = Math.min(Math.max(0, t), limit);
  const next = { start: c.start, end: c.end, [side]: v };
  if (next.end - next.start < MIN_SECONDS) {
    if (!quiet) player.say(side === 'start' ? '起點要在終點之前' : '終點要在起點之後');
    return false;
  }
  c.start = next.start;
  c.end = next.end;
  changed();
  return true;
}

/** 縮圖換成起點那一格;畫面要停在起點才擷取 */
function refreshThumb(c: Clip) {
  void player.thumb().then((s) => {
    const now = player.current();
    if (!s || !now || now.file !== c.file || Math.abs(now.time - c.start) > 0.02) return;
    c.thumb = s;
    renderList();
  });
}

/** 起訖設在目前的位置 */
export function setHere(side: 'start' | 'end') {
  const now = player.current();
  if (!now || !setSide(side, now.time)) return;
  player.seek(selected![side]);
  if (side === 'start') refreshThumb(selected!);
}

/** 第一次按標起點,再按一次標終點 */
export async function mark() {
  if (!tutoring()) setMode(true);
  const now = player.current();
  if (!now) return;
  const from = pending;
  if (!from) {
    pending = { file: now.file, time: now.time, thumb: player.thumb() };
    return render();
  }
  if (now.time - from.time < MIN_SECONDS) return player.say('終點要在起點之後');
  const ok = await player.canConvert();
  if (pending !== from) return; // 等待時換了影片或重新標了起點
  if (!ok) return player.say('這個瀏覽器能播這支影片,但不能轉檔,無法匯出片段', 6000);
  if (!clips.length && !title.value.trim()) title.value = baseName(now.file);
  const thumb = await from.thumb.catch(() => '');
  if (pending !== from) return;
  const c: Clip = { file: now.file, start: from.time, end: now.time, angle: now.angle, thumb };
  const at = insertAt ?? clips.length;
  clips.splice(at, 0, c);
  if (insertAt !== null) insertAt = at + 1;
  pending = null;
  selected = c;
  view = null;
  changed();
}

/** 還沒標終點的起點作廢(取消、換影片);標好的片段留著 */
export function dropPending() {
  pending = null;
  render();
}

/** 換了方向:選中的步驟是這支影片的就跟著改 */
export function onRotate(angle: ClipRange['angle']) {
  const now = player.current();
  if (selected && now && now.file === selected.file && selected.angle !== angle) {
    const c = selected;
    const turn = (angle - c.angle + 360) % 360;
    c.angle = angle;
    // 縮圖直接轉,不必停在起點重新擷取
    void rotateThumb(c.thumb, turn).then((s) => {
      c.thumb = s;
      renderList();
    });
    changed();
  }
}

/** 縮圖順時針轉 turn 度 */
async function rotateThumb(src: string, turn: number): Promise<string> {
  if (!src || !turn) return src;
  const img = new Image();
  img.src = src;
  await img.decode();
  const side = turn % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = side ? img.height : img.width;
  canvas.height = side ? img.width : img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return src;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/** 循環選中的步驟:從裡面播到終點就回起點。回傳要跳去的時間;不用跳是 null。prev 是上一次看到的時間 */
export function loopTarget(prev: number, time: number): number | null {
  const c = selected;
  const now = player.current();
  if (!c || !now || !tutoring() || !loopBox.checked || now.file !== c.file) return null;
  return prev >= c.start - 0.05 && prev < c.end && time >= c.end ? c.start : null;
}

// ---- 把手 ----

function laneTime(clientX: number): number {
  const r = lane.getBoundingClientRect();
  const v = view!;
  return v.from + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * (v.to - v.from);
}

for (const [handle, side] of [
  [laneStart, 'start'],
  [laneEnd, 'end'],
] as const) {
  handle.addEventListener('pointerdown', (e) => {
    if (!selected || !view) return;
    e.preventDefault();
    e.stopPropagation();
    dragging = side;
    handle.setPointerCapture(e.pointerId);
    handle.focus();
  });
  handle.addEventListener('pointermove', (e) => {
    if (dragging !== side || !selected) return;
    const t = laneTime(e.clientX);
    // 拖拉時畫面跟著把手,看得到起訖那一格
    if (setSide(side, t, true)) player.seek(selected[side]);
  });
  const end = () => {
    if (dragging !== side) return;
    dragging = null;
    render();
    if (side === 'start' && selected) refreshThumb(selected);
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.addEventListener('keydown', (e) => {
    if (!selected || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    e.stopPropagation();
    const t = player.step(selected[side], (e.key === 'ArrowLeft' ? -1 : 1) * player.mult());
    if (!setSide(side, t)) return;
    player.seek(selected[side]);
    if (side === 'start') refreshThumb(selected);
    handle.focus();
  });
}

// 點時間軸的空白處:跳到那裡
lane.addEventListener('pointerdown', (e) => {
  if (!view || e.target !== lane && e.target !== laneRange) return;
  player.seek(laneTime(e.clientX));
});

// ---- 匯出 ----

/** 匯出中,或有還沒匯出的片段 */
export const hasUnexported = () => !!job || (clips.length > 0 && revision !== exported);

async function run() {
  if (job || !clips.length) return;
  const todo = clips.map((c) => ({ ...c }));
  const rev = revision;
  const ctl = new AbortController();
  job = ctl;
  progress.value = 0;
  render();
  const total = todo.reduce((s, c) => s + c.end - c.start, 0);
  let before = 0;
  let at = 0;
  try {
    const [{ clipVideo, posterAt }, { exportZip, newId, zipFileName }] = await Promise.all([import('./convert'), import('./package')]);
    const name = title.value.trim() || baseName(todo[0].file);
    const steps: Parameters<typeof exportZip>[0]['steps'] = [];
    for (const c of todo) {
      at++;
      const length = c.end - c.start;
      const r = await clipVideo(c.file, c, ctl.signal, (p) => (progress.value = (before + p * length) / total));
      before += length;
      steps.push({
        id: newId(steps.map((s) => s.id)),
        video: r.video,
        poster: await posterAt(r.video, 0),
        duration: r.duration,
        trim: null,
        scale: 1,
        crop: { x: 0, y: 0, width: r.width, height: r.height },
      });
    }
    at = 0;
    const zip = await exportZip({ title: name, background: '#ffffff', advanceAfterLoops: 0, steps });
    ctl.signal.throwIfAborted();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(zip);
    a.download = zipFileName(name);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    exported = rev;
    player.say(`已匯出 ${steps.length} 步的教學套件`, 4000);
  } catch (e) {
    if (ctl.signal.aborted) player.say('已取消匯出');
    else player.say(`${at ? `第 ${at} 步` : ''}匯出失敗:${e instanceof Error ? e.message : String(e)}`, 10000);
  } finally {
    job = null;
    render();
  }
}

export function initClips(p: Player) {
  player = p;
  markBtn.addEventListener('click', () => void mark());
  modeBtn.addEventListener('click', () => setMode(!tutoring()));
  $('clip-drop').addEventListener('click', dropPending);
  $('set-start').addEventListener('click', () => setHere('start'));
  $('set-end').addEventListener('click', () => setHere('end'));
  $('step-delete').addEventListener('click', () => selected && remove(selected));
  exportBtn.addEventListener('click', () => void run());
  cancelBtn.addEventListener('click', () => job?.abort());
  title.addEventListener('input', () => revision++);
  window.addEventListener('beforeunload', (e) => {
    if (hasUnexported()) e.preventDefault();
  });
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(MODE_KEY);
  } catch {
    // 讀不到就用觀看模式
  }
  setMode(saved === 'tutor');
}
