// 單一 MP4 與動圖匯出(D-0008、D-0009 第 4、5 點、D-0016):
// 依 trim 把每一步接起來,等比縮放置中、四周補底色,可選在角落燒步驟編號徽章。

import { BufferTarget, CanvasSink, CanvasSource, Mp4OutputFormat, Output, canEncodeVideo } from 'mediabunny';
import { QUALITY, diffFrames, encodeGifFrames, encodeWebpFrames, even, openVideo, type Result } from './convert';
import { projectSize, type Project, type Step } from './package';

export type SingleFormat = 'mp4' | 'webp' | 'gif';

export interface SingleOptions {
  format: SingleFormat;
  /** 角落燒步驟編號徽章(D-0009 第 4 點) */
  badge: boolean;
  /** 動圖的格率(D-0011:不超過 30) */
  fps: number;
  /** 動圖相對於 manifest size 的比例(1 或 0.5) */
  animScale: number;
  /** 進度:第幾步(從 0 起)、共幾步 */
  onProgress?: (step: number, total: number) => void;
}

/** 動圖格率上限(D-0011;GIF 另有 50 fps 的限制,見 CONVENTIONS) */
export const ANIM_MAX_FPS = 30;

/**
 * 單檔動態 WebP 的畫質。無損在真實錄影(內容一直在變的介面)每格 250 ~ 750 KB,14 秒 121 MB;
 * 有損 0.85 加「解回來寫進參照畫面」,顏色不會累積偏差,同一段 8.9 MB。0.7 反而較大:
 * 誤差超過容差的地方下一格又要重寫(D-0016 第 5 點)。
 */
const WEBP_QUALITY = 0.85;

const stepRange = (s: Step) => ({ start: s.trim?.start ?? 0, end: s.trim?.end ?? s.duration });

/** 等比縮進 out,置中 */
function contain(sw: number, sh: number, ow: number, oh: number) {
  const k = Math.min(ow / sw, oh / sh);
  const w = sw * k;
  const h = sh * k;
  return { x: (ow - w) / 2, y: (oh - h) / 2, w, h };
}

/** 左上角的編號徽章:只有數字,大小跟著輸出尺寸 */
export function drawBadge(ctx: OffscreenCanvasRenderingContext2D, n: number, ow: number, oh: number) {
  const d = Math.max(20, Math.round(Math.min(ow, oh) * 0.08));
  const margin = Math.round(d * 0.35);
  const text = String(n);
  ctx.save();
  ctx.font = `bold ${Math.round(d * 0.58)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const w = Math.max(d, ctx.measureText(text).width + d * 0.5);
  const r = d / 2;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.beginPath();
  ctx.roundRect(margin, margin, w, d, r);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, margin + w / 2, margin + r + d * 0.03);
  ctx.restore();
}

function paint(
  ctx: OffscreenCanvasRenderingContext2D,
  frame: CanvasImageSource & { width: number; height: number },
  bg: string,
  n: number | null,
  ow: number,
  oh: number,
) {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, ow, oh);
  const r = contain(frame.width, frame.height, ow, oh);
  ctx.drawImage(frame, r.x, r.y, r.w, r.h);
  if (n !== null) drawBadge(ctx, n, ow, oh);
}

function newCtx(w: number, h: number, readBack = false) {
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { alpha: false, willReadFrequently: readBack });
  if (!ctx) throw new Error('無法建立 2D canvas');
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/** 單一 MP4 的輸出倍率:各步錄製倍率的最大值;這個瀏覽器編不了就降 1×(同 D-0011 第 4 點) */
async function mp4Size(p: Project): Promise<{ width: number; height: number; note?: string }> {
  const size = projectSize(p);
  const scale = Math.max(...p.steps.map((s) => s.scale));
  const opts = { quality: QUALITY.high };
  if (scale > 1) {
    const w = even(size.width * scale);
    const h = even(size.height * scale);
    if (await canEncodeVideo('avc', { width: w, height: h, ...opts })) return { width: w, height: h };
  }
  const w = even(size.width);
  const h = even(size.height);
  if (!(await canEncodeVideo('avc', { width: w, height: h, ...opts }))) throw new Error(`這個瀏覽器不能編碼 H.264(${w}×${h})`);
  return { width: w, height: h, note: scale > 1 ? '2× 超過這個瀏覽器的編碼上限,改用 1×。' : undefined };
}

async function exportMp4(p: Project, o: SingleOptions): Promise<Result & { note?: string }> {
  const t0 = performance.now();
  const { width, height, note } = await mp4Size(p);
  const ctx = newCtx(width, height);
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new CanvasSource(ctx.canvas, { codec: 'avc', quality: QUALITY.high });
  output.addVideoTrack(source);
  await output.start();
  try {
    await writeMp4Steps(p, o, ctx, source, width, height);
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  if (!target.buffer) throw new Error('編碼沒有產生輸出');
  return {
    label: 'MP4',
    blob: new Blob([target.buffer], { type: 'video/mp4' }),
    ms: performance.now() - t0,
    width,
    height,
    note,
  };
}

async function writeMp4Steps(
  p: Project,
  o: SingleOptions,
  ctx: OffscreenCanvasRenderingContext2D,
  source: CanvasSource,
  width: number,
  height: number,
) {
  let offset = 0;
  for (const [i, s] of p.steps.entries()) {
    o.onProgress?.(i, p.steps.length);
    const { start: ts, end: te } = stepRange(s);
    const len = te - ts;
    const { input, track, start } = await openVideo(s.video);
    try {
      const sink = new CanvasSink(track, { poolSize: 2 });
      let cursor = 0; // 這一步已寫到第幾秒(相對於修剪起點)
      for await (const f of sink.canvases(start + ts, start + te)) {
        const a = Math.max(cursor, f.timestamp - start - ts);
        const b = Math.min(len, f.timestamp - start - ts + f.duration);
        if (b - a < 1e-4) continue;
        if (a > cursor + 1e-4) {
          // 修剪起點落在兩格之間:補上起點當下顯示的那一格,不讓上一步的畫面留著
          const first = await sink.getCanvas(start + ts);
          if (first) {
            paint(ctx, first.canvas, p.background, o.badge ? i + 1 : null, width, height);
            await source.add(offset + cursor, a - cursor);
          }
        }
        paint(ctx, f.canvas, p.background, o.badge ? i + 1 : null, width, height);
        await source.add(offset + a, b - a);
        cursor = b;
      }
      // 最後一格延長到修剪終點(畫面不動時不送新格,見 CONVENTIONS「畫面不動的一段」)
      if (cursor === 0 && len > 0) {
        const f = await sink.getCanvas(start + ts);
        if (!f) throw new Error(`第 ${i + 1} 步沒有畫面`);
        paint(ctx, f.canvas, p.background, o.badge ? i + 1 : null, width, height);
      }
      if (len - cursor > 1e-3) await source.add(offset + cursor, len - cursor);
    } finally {
      input.dispose();
    }
    offset += len;
  }
}

/** 動圖:每步依修剪起訖、固定格率取樣,畫到同一張畫布 */
async function exportAnimated(p: Project, o: SingleOptions): Promise<Result> {
  const fps = Math.min(ANIM_MAX_FPS, Math.max(1, o.fps));
  const size = projectSize(p);
  const width = even(size.width * o.animScale);
  const height = even(size.height * o.animScale);
  const ctx = newCtx(width, height, true);

  async function* draw() {
    // 全片用同一條時間格線,步驟之間不累積進位誤差
    let done = 0; // 已輸出的格數
    let offset = 0; // 已輸出的秒數
    for (const [i, s] of p.steps.entries()) {
      o.onProgress?.(i, p.steps.length);
      const { start: ts, end: te } = stepRange(s);
      offset += te - ts;
      const count = Math.round(offset * fps) - done;
      if (count <= 0) continue;
      const { input, track, start } = await openVideo(s.video);
      try {
        const times = Array.from({ length: count }, (_, k) => start + Math.min(ts + k / fps, te - 1e-3));
        const sink = new CanvasSink(track, { poolSize: 2 });
        let last: OffscreenCanvas | HTMLCanvasElement | null = null;
        for await (const f of sink.canvasesAtTimestamps(times)) {
          if (f) last = f.canvas;
          if (last) paint(ctx, last, p.background, o.badge ? i + 1 : null, width, height);
          else {
            ctx.fillStyle = p.background;
            ctx.fillRect(0, 0, width, height);
          }
          yield;
        }
      } finally {
        input.dispose();
      }
      done += count;
    }
  }

  const gif = o.format === 'gif';
  const frames = diffFrames(ctx, width, height, draw(), { partial: !gif });
  if (gif) return encodeGifFrames(frames, 'GIF', fps);
  const bg = parseInt(p.background.slice(1), 16);
  return encodeWebpFrames(frames, '動態 WebP', fps, WEBP_QUALITY, ((bg << 8) | 0xff) >>> 0);
}

export async function exportSingle(p: Project, o: SingleOptions): Promise<Result & { note?: string }> {
  if (p.steps.length === 0) throw new Error('還沒有任何步驟');
  const r = o.format === 'mp4' ? await exportMp4(p, o) : await exportAnimated(p, o);
  if (r.error) throw new Error(r.error);
  return r;
}

export const SINGLE_EXT: Record<SingleFormat, string> = { mp4: 'mp4', webp: 'webp', gif: 'gif' };
