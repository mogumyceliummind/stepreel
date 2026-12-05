// 片段清單:在影片上標起訖,匯出成教學套件(D-0023)。一個片段是一步,順序就是加入的順序。
import type { ClipRange } from './convert';

export interface Clip extends ClipRange {
  file: File;
}

interface Player {
  /** 目前的影片與位置;還不能播時是 null */
  current(): { file: File; time: number; angle: ClipRange['angle'] } | null;
  /** 這支影片的畫面能不能轉檔 */
  canConvert(): Promise<boolean>;
  preview(clip: Clip): void;
  say(text: string, ms?: number): void;
}

/** 太短的片段循環起來只是閃爍 */
const MIN_SECONDS = 0.1;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const panel = $('clips');
const list = $('clip-list');
const pendingBox = $('clip-pending');
const markBtn = $('clip-mark');
const title = $<HTMLInputElement>('clip-title');
const exportBtn = $<HTMLButtonElement>('clip-export');
const progress = $<HTMLProgressElement>('clip-progress');
const cancelBtn = $<HTMLButtonElement>('clip-cancel');

let player: Player;
let clips: Clip[] = [];
let selected: Clip | null = null;
let pending: { file: File; time: number } | null = null;
let job: AbortController | null = null;
/** 清單每改一次加一;和匯出時的值相同代表都匯出了 */
let revision = 0;
let exported = 0;

const baseName = (f: File) => f.name.replace(/\.[^.]+$/, '');

function clock(sec: number): string {
  const t = Math.round(sec * 10);
  return `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}.${t % 10}`;
}

function button(text: string, label: string, fn: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  b.title = label;
  b.setAttribute('aria-label', label);
  b.addEventListener('click', fn);
  return b;
}

function render() {
  panel.hidden = !clips.length && !pending;
  pendingBox.hidden = !pending;
  if (pending) pendingBox.querySelector('span')!.textContent = `從 ${clock(pending.time)} 開始`;
  markBtn.textContent = pending ? '結束片段' : '開始片段';
  markBtn.classList.toggle('marking', !!pending);
  // 重畫會丟掉鍵盤焦點:還給同一個位置的片段。用滑鼠點的沒有焦點,空白鍵仍是播放/暫停
  const focused = [...list.children].findIndex((li) => li.contains(document.activeElement));
  list.replaceChildren(
    ...clips.map((c, i) => {
      const n = i + 1;
      const li = document.createElement('li');
      const main = button(`${n}  ${clock(c.start)} – ${clock(c.end)}`, `試播片段 ${n}(${c.file.name})`, () => {
        selected = c;
        render();
        player.preview(c);
      });
      main.setAttribute('aria-pressed', String(c === selected));
      li.append(main);
      if (c === selected) {
        li.append(
          button('改起點', `片段 ${n} 的起點改成目前的位置`, () => edit(c, 'start')),
          button('改終點', `片段 ${n} 的終點改成目前的位置`, () => edit(c, 'end')),
        );
      }
      li.append(button('×', `刪除片段 ${n}`, () => {
        clips = clips.filter((x) => x !== c);
        if (selected === c) selected = null;
        changed();
      }));
      return li;
    }),
  );
  if (focused >= 0) list.children[Math.min(focused, clips.length - 1)]?.querySelector('button')?.focus();
  exportBtn.hidden = !!job;
  exportBtn.disabled = !clips.length;
  progress.hidden = cancelBtn.hidden = !job;
}

function changed() {
  revision++;
  render();
}

function edit(c: Clip, side: 'start' | 'end') {
  const now = player.current();
  if (!now) return;
  if (now.file !== c.file) return player.say('這個片段是另一支影片的,先點片段試播');
  const next = { ...c, [side]: now.time };
  if (next.end - next.start < MIN_SECONDS) return player.say('終點要在起點之後');
  Object.assign(c, next);
  changed();
}

/** 第一次按標起點,再按一次標終點 */
export async function mark() {
  const now = player.current();
  if (!now) return;
  const from = pending;
  if (!from) {
    pending = { file: now.file, time: now.time };
    return render();
  }
  if (now.time - from.time < MIN_SECONDS) return player.say('終點要在起點之後');
  const ok = await player.canConvert();
  if (pending !== from) return; // 等待時換了影片或重新標了起點
  if (!ok) return player.say('這個瀏覽器能播這支影片,但不能轉檔,無法匯出片段', 6000);
  if (!clips.length && !title.value.trim()) title.value = baseName(now.file);
  clips.push({ file: now.file, start: from.time, end: now.time, angle: now.angle });
  pending = null;
  changed();
}

/** 還沒標終點的起點作廢(取消、換影片);標好的片段留著 */
export function dropPending() {
  pending = null;
  render();
}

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
    else player.say(`${at ? `片段 ${at} ` : ''}匯出失敗:${e instanceof Error ? e.message : String(e)}`, 10000);
  } finally {
    job = null;
    render();
  }
}

export function initClips(p: Player) {
  player = p;
  markBtn.addEventListener('click', () => void mark());
  $('clip-drop').addEventListener('click', dropPending);
  exportBtn.addEventListener('click', () => void run());
  cancelBtn.addEventListener('click', () => job?.abort());
  title.addEventListener('input', () => revision++);
  window.addEventListener('beforeunload', (e) => {
    if (hasUnexported()) e.preventDefault();
  });
  render();
}
