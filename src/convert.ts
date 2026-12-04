// 瀏覽器內轉檔(D-0008 第 5 點、D-0010)。M1 實測頁與錄製頁共用。

import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_MEDIUM,
  WebMOutputFormat,
  canEncodeVideo,
  type InputVideoTrack,
  type Quality,
  type VideoCodec,
} from 'mediabunny';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { muxAnimatedWebp, type WebpFrame } from './webp-anim';

export interface VideoInfo {
  width: number;
  height: number;
  /** 秒 */
  duration: number;
  frames: number;
  codec: string | null;
}

export interface Result {
  label: string;
  blob?: Blob;
  ms?: number;
  width?: number;
  height?: number;
  /** 動圖實際寫入的格數(相同畫面合併後) */
  frames?: number;
  error?: string;
}

export type QualityName = 'medium' | 'high';
export const QUALITY: Record<QualityName, Quality> = { medium: QUALITY_MEDIUM, high: QUALITY_HIGH };

export const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

export async function openVideo(blob: Blob): Promise<{ input: Input; track: InputVideoTrack; start: number; end: number }> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('檔案裡沒有影像軌');
  const start = await track.getFirstTimestamp();
  const end = await track.computeDuration();
  return { input, track, start, end };
}

export async function probe(blob: Blob): Promise<VideoInfo> {
  const { input, track, start, end } = await openVideo(blob);
  try {
    let frames = 0;
    const sink = new CanvasSink(track, { width: 16, height: 16, fit: 'fill' });
    for await (const _ of sink.canvases()) frames++;
    return { width: track.displayWidth, height: track.displayHeight, duration: end - start, frames, codec: track.codec };
  } finally {
    input.dispose();
  }
}

/**
 * 重新編碼成 MP4 / WebM,保留原本每一格的時間(螢幕錄影的格率不固定)。
 * `minDuration`(秒):最後一格延長到至少這個長度。螢幕分享在畫面不動時不送新格,
 * MediaRecorder 的 WebM 也不記最後一格的長度,畫面幾乎不動的一段會只剩零秒。
 */
export async function encodeVideo(
  blob: Blob,
  label: string,
  codec: VideoCodec,
  container: 'mp4' | 'webm',
  qualityName: QualityName,
  minDuration = 0,
): Promise<Result> {
  const t0 = performance.now();
  const { input, track, start } = await openVideo(blob);
  try {
    const width = even(track.displayWidth);
    const height = even(track.displayHeight);
    const quality = QUALITY[qualityName];
    if (!(await canEncodeVideo(codec, { width, height, quality }))) {
      return { label, error: `這個瀏覽器不能編碼 ${codec}(${width}×${height})` };
    }
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('無法建立 2D canvas');

    const target = new BufferTarget();
    const output = new Output({
      format: container === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
      target,
    });
    const source = new CanvasSource(canvas, { codec, quality });
    output.addVideoTrack(source);
    await output.start();

    const sink = new CanvasSink(track, { width, height, fit: 'fill', poolSize: 2 });
    let lastEnd = -1;
    for await (const frame of sink.canvases()) {
      ctx.drawImage(frame.canvas, 0, 0);
      const ts = frame.timestamp - start;
      await source.add(ts, frame.duration);
      lastEnd = ts + Math.max(frame.duration, 1 / 120);
    }
    if (lastEnd < 0) throw new Error('影片裡沒有畫面');
    // canvas 上還是最後一格:補一格到 minDuration
    if (minDuration > lastEnd + 0.01) await source.add(lastEnd, minDuration - lastEnd);
    await output.finalize();
    if (!target.buffer) throw new Error('編碼沒有產生輸出');
    return {
      label,
      blob: new Blob([target.buffer], { type: container === 'mp4' ? 'video/mp4' : 'video/webm' }),
      ms: performance.now() - t0,
      width,
      height,
    };
  } catch (e) {
    return { label, error: e instanceof Error ? e.message : String(e) };
  } finally {
    input.dispose();
  }
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SampledFrame {
  image: ImageData;
  /** 和畫面現況不同的範圍;第一格是整個畫面;沒有變動時是 null */
  dirty: Rect | null;
  /** partial 模式:每個像素是否要寫(1 = 變了);第一格或非 partial 時是 null */
  mask: Uint8Array | null;
  /**
   * 有損編碼後把解回來的畫面(dirty 範圍內,RGBA)寫回參照畫面:參照要是看的人實際看到的,
   * 有損的誤差超過容差時下一格才會重寫,不會一直留著(D-0016 第 5 點)
   */
  settle?: (rgba: Uint8ClampedArray) => void;
}

/**
 * 判斷像素「變了」的容差(每個色版的差,0~255)。來源是有損的 H.264,解碼與縮放後
 * 同一張畫面也會差幾個色階;完全比對會讓每一格都算整張變了(單檔 WebP 20 MB 的原因)。
 */
export const DIFF_TOLERANCE = 10;

/**
 * 區塊判斷(D-0016 第 5 點):H.264 的雜訊會零星超過容差、散布整個畫面,無損編碼要逐點記下,
 * 真實錄影每格 250 ~ 750 KB。改成以區塊為單位:區塊內超過容差的點夠多,或有一點變化很大
 * (游標、文字),才算這塊變了;零星雜訊點不寫。
 */
export const DIFF_BLOCK = { size: 16, minCount: 8, strong: 48 };

export interface DiffOptions {
  tolerance?: number;
  partial?: boolean;
  block?: { size: number; minCount: number; strong: number } | null;
}

/**
 * 每次 tick 時讀 ctx 的畫面,和「看的人目前看到的畫面」比對後回傳(動圖共用;單檔匯出也用,src/single.ts)。
 * partial:輸出端只寫變了的像素(WebP 透明混合),參照畫面只更新那些像素;
 * 否則輸出端每格寫整張(GIF),有變動時參照畫面整張換掉。
 */
export async function* diffFrames(
  ctx: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  ticks: AsyncIterable<unknown>,
  { tolerance = DIFF_TOLERANCE, partial = false, block = DIFF_BLOCK }: DiffOptions = {},
): AsyncGenerator<SampledFrame & { width: number; height: number }> {
  let ref: Uint8ClampedArray | null = null;
  const B = block?.size ?? 1;
  const bw = Math.ceil(width / B);
  const bh = Math.ceil(height / B);
  for await (const _ of ticks) {
    const image = ctx.getImageData(0, 0, width, height);
    const cur = image.data;
    if (!ref) {
      ref = new Uint8ClampedArray(cur);
      const r0 = ref;
      yield { image, dirty: { x: 0, y: 0, width, height }, mask: null, width, height, settle: (rgba) => r0.set(rgba) };
      continue;
    }
    // 每個像素的差(三色版最大值),以及每個區塊超過容差的點數、最大差
    const diff = new Uint8Array(width * height);
    const count = new Uint16Array(bw * bh);
    const peak = new Uint8Array(bw * bh);
    for (let y = 0, i = 0; y < height; y++) {
      const brow = ((y / B) | 0) * bw;
      for (let x = 0; x < width; x++, i++) {
        const o = i * 4;
        const d = Math.max(Math.abs(cur[o] - ref[o]), Math.abs(cur[o + 1] - ref[o + 1]), Math.abs(cur[o + 2] - ref[o + 2]));
        if (d > tolerance) {
          diff[i] = d;
          const k = brow + ((x / B) | 0);
          count[k]++;
          if (d > peak[k]) peak[k] = d;
        }
      }
    }
    const mask = new Uint8Array(width * height);
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let by = 0; by < bh; by++) {
      for (let bx = 0; bx < bw; bx++) {
        const k = by * bw + bx;
        if (!count[k]) continue;
        if (block && count[k] < block.minCount && peak[k] < block.strong) continue;
        const x1 = Math.min(width, (bx + 1) * B);
        const y1 = Math.min(height, (by + 1) * B);
        for (let y = by * B; y < y1; y++) {
          for (let x = bx * B; x < x1; x++) {
            // 整塊重寫:只寫超過容差的點,新舊像素混在一起,深色底會出現斑點
            const i = y * width + x;
            mask[i] = 1;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
    if (maxX < 0) {
      yield { image, dirty: null, mask: null, width, height };
      continue;
    }
    if (partial) {
      for (let i = 0; i < mask.length; i++) {
        if (mask[i]) {
          const o = i * 4;
          ref[o] = cur[o];
          ref[o + 1] = cur[o + 1];
          ref[o + 2] = cur[o + 2];
        }
      }
    } else ref.set(cur);
    // WebP 規定位置是偶數:往外取
    const x = minX - (minX % 2);
    const y = minY - (minY % 2);
    const dirty = { x, y, width: maxX + 1 - x, height: maxY + 1 - y };
    const r1 = ref;
    const settle = (rgba: Uint8ClampedArray) => {
      for (let yy = 0; yy < dirty.height; yy++) {
        for (let xx = 0; xx < dirty.width; xx++) {
          const i = (dirty.y + yy) * width + dirty.x + xx;
          if (partial && !mask[i]) continue;
          const o = i * 4;
          const q = (yy * dirty.width + xx) * 4;
          r1[o] = rgba[q];
          r1[o + 1] = rgba[q + 1];
          r1[o + 2] = rgba[q + 2];
        }
      }
    };
    yield { image, dirty, mask: partial ? mask : null, width, height, settle };
  }
}

/** 以固定格率取樣(動圖不支援不固定格率),縮放後逐格回傳。 */
async function* sampleFrames(blob: Blob, fps: number, scale: number, partial = false): AsyncGenerator<SampledFrame & { width: number; height: number }> {
  const { input, track, start, end } = await openVideo(blob);
  try {
    const width = even(track.displayWidth * scale);
    const height = even(track.displayHeight * scale);
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!ctx) throw new Error('無法建立 2D canvas');
    const times: number[] = [];
    for (let t = start; t < end; t += 1 / fps) times.push(t);

    const sink = new CanvasSink(track, { width, height, fit: 'fill', poolSize: 2 });
    async function* draw() {
      for await (const frame of sink.canvasesAtTimestamps(times)) {
        if (frame) ctx!.drawImage(frame.canvas, 0, 0);
        else {
          ctx!.fillStyle = '#fff';
          ctx!.fillRect(0, 0, width, height);
        }
        yield;
      }
    }
    yield* diffFrames(ctx, width, height, draw(), { partial });
  } finally {
    input.dispose();
  }
}

/**
 * 第 from 格到第 to 格(不含)的長度,以 unit 毫秒為單位。
 * 從累計時間換算而不是每格各自進位:GIF 只能記到 10 毫秒,15 fps 每格 66.7 毫秒
 * 各自進位成 70 毫秒,45 秒的錄影會慢將近 1 秒。
 */
function spanMs(from: number, to: number, step: number, unit: number): number {
  return Math.max(unit, (Math.round((to * step) / unit) - Math.round((from * step) / unit)) * unit);
}

/** 動態 WebP:每格只編碼變動的範圍(沒變的像素透明、疊在上一格上),相同的格合併成較長的一格。 */
export function encodeWebp(blob: Blob, label: string, fps: number, scale: number, quality: number): Promise<Result> {
  // 透明疊加只在無損時用:有損的誤差落在容差內不會被重寫,顏色會一直偏(D-0016 第 5 點)
  return encodeWebpFrames(sampleFrames(blob, fps, scale, quality >= 1), label, fps, quality);
}

/** 動態 WebP,畫面來源由呼叫端提供(固定格率)。`background` 是 0xRRGGBBAA */
export async function encodeWebpFrames(
  source: AsyncIterable<SampledFrame & { width: number; height: number }>,
  label: string,
  fps: number,
  quality: number,
  background = 0xffffffff,
): Promise<Result> {
  const t0 = performance.now();
  try {
    const step = 1000 / fps;
    const frames: WebpFrame[] = [];
    /** 每個輸出格從第幾個取樣格開始 */
    const starts: number[] = [];
    let sampled = 0;
    let size = { width: 0, height: 0 };
    for await (const f of source) {
      size = { width: f.width, height: f.height };
      const index = sampled++;
      if (!f.dirty && frames.length > 0) continue;
      const r = f.dirty ?? { x: 0, y: 0, width: f.width, height: f.height };
      const part = new OffscreenCanvas(r.width, r.height);
      // 有 mask 時沒變的像素寫成透明,和上一格混合;透明區域幾乎不佔空間
      const partCtx = part.getContext('2d', { alpha: !!f.mask });
      if (!partCtx) throw new Error('無法建立 2D canvas');
      const piece = new ImageData(r.width, r.height);
      const src = f.image.data;
      const dst = piece.data;
      for (let y = 0; y < r.height; y++) {
        for (let x = 0; x < r.width; x++) {
          const i = (r.y + y) * f.width + r.x + x;
          const o = (y * r.width + x) * 4;
          if (f.mask && !f.mask[i]) continue; // 透明(全 0)
          dst[o] = src[i * 4];
          dst[o + 1] = src[i * 4 + 1];
          dst[o + 2] = src[i * 4 + 2];
          dst[o + 3] = 255;
        }
      }
      partCtx.putImageData(piece, 0, 0);
      const out = await part.convertToBlob({ type: 'image/webp', quality });
      if (out.type !== 'image/webp') return { label, error: '這個瀏覽器不能編碼 WebP' };
      if (quality < 1 && f.settle) {
        // 解回來寫進參照畫面,有損的誤差才不會累積
        const bmp = await createImageBitmap(out);
        const back = new OffscreenCanvas(r.width, r.height).getContext('2d', { willReadFrequently: true });
        if (!back) throw new Error('無法建立 2D canvas');
        back.drawImage(bmp, 0, 0);
        bmp.close();
        f.settle(back.getImageData(0, 0, r.width, r.height).data);
      }
      frames.push({ image: new Uint8Array(await out.arrayBuffer()), ...r, duration: 0, blend: !!f.mask });
      starts.push(index);
    }
    if (frames.length === 0) throw new Error('沒有任何畫面');
    frames.forEach((fr, i) => (fr.duration = spanMs(starts[i], starts[i + 1] ?? sampled, step, 1)));
    const bytes = muxAnimatedWebp(size.width, size.height, frames, background);
    return {
      label,
      blob: new Blob([bytes], { type: 'image/webp' }),
      ms: performance.now() - t0,
      ...size,
      frames: frames.length,
    };
  } catch (e) {
    return { label, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * GIF:每格 256 色。gifenc 不支援只寫部分範圍,所以每格都是整個畫面;
 * 相同的格合併成較長的一格。
 */
export function encodeGif(blob: Blob, label: string, fps: number, scale: number): Promise<Result> {
  return encodeGifFrames(sampleFrames(blob, fps, scale), label, fps);
}

/** GIF,畫面來源由呼叫端提供(固定格率)。 */
export async function encodeGifFrames(
  source: AsyncIterable<SampledFrame & { width: number; height: number }>,
  label: string,
  fps: number,
): Promise<Result> {
  const t0 = performance.now();
  try {
    const step = 1000 / fps;
    const gif = GIFEncoder();
    let size = { width: 0, height: 0 };
    let pending: { index: Uint8Array; palette: number[][]; start: number } | null = null;
    let sampled = 0;
    let written = 0;
    /** 寫出暫存的格,長度到第 end 個取樣格為止 */
    const flush = (end: number) => {
      if (!pending) return;
      const delay = spanMs(pending.start, end, step, 10);
      gif.writeFrame(pending.index, size.width, size.height, { palette: pending.palette, delay });
      written++;
    };

    for await (const f of source) {
      size = { width: f.width, height: f.height };
      const index = sampled++;
      if (!f.dirty && pending) continue;
      flush(index);
      const palette = quantize(f.image.data, 256, { format: 'rgb565' });
      pending = { index: applyPalette(f.image.data, palette, 'rgb565'), palette, start: index };
    }
    flush(sampled);
    if (written === 0) throw new Error('沒有任何畫面');
    gif.finish();
    return {
      label,
      blob: new Blob([gif.bytes()], { type: 'image/gif' }),
      ms: performance.now() - t0,
      ...size,
      frames: written,
    };
  } catch (e) {
    return { label, error: e instanceof Error ? e.message : String(e) };
  }
}

// ---- 錄製頁用(D-0011、D-0013) ----

/** 這個瀏覽器能不能用「高」畫質編碼這個尺寸的 H.264(D-0011 第 4 點) */
export async function canEncodeH264(width: number, height: number): Promise<boolean> {
  return canEncodeVideo('avc', { width: even(width), height: even(height), quality: QUALITY_HIGH });
}

/** 錄好的一段轉成套件用的 MP4 H.264,回傳影片與長度(秒)。`wallSeconds`:實際錄了多久 */
export async function toPackageVideo(recording: Blob, wallSeconds = 0): Promise<{ video: Blob; duration: number }> {
  const r = await encodeVideo(recording, '套件影片', 'avc', 'mp4', 'high', wallSeconds);
  if (!r.blob) throw new Error(r.error ?? '轉檔沒有輸出');
  return { video: r.blob, duration: await videoDuration(r.blob) };
}

export async function videoDuration(blob: Blob): Promise<number> {
  const { input, start, end } = await openVideo(blob);
  input.dispose();
  return end - start;
}

/** 第 `t` 秒(從影片開頭算)那一格的 JPEG,給海報用(docs/SCHEMA.md §2) */
export async function posterAt(video: Blob, t: number): Promise<Blob> {
  const { input, track, start } = await openVideo(video);
  try {
    const sink = new CanvasSink(track, { poolSize: 1 });
    const frame = (await sink.getCanvas(start + t)) ?? (await sink.getCanvas(start));
    if (!frame) throw new Error('影片裡沒有畫面');
    const c = frame.canvas;
    const blob =
      c instanceof OffscreenCanvas
        ? await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })
        : await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
    if (!blob) throw new Error('無法產生海報圖');
    return blob;
  } finally {
    input.dispose();
  }
}

// ---- 影片播放器用(D-0023) ----

/** 片段的長邊上限(像素)與格率上限 */
const CLIP_MAX_SIDE = 1920;
const CLIP_MAX_FPS = 60;
/** 起訖落在一格中間時,把那一格補完整;螢幕錄影一格可能很長,最多只補這麼多秒 */
const FRAME_SLACK = 0.05;

export interface ClipRange {
  /** 秒,和 <video> 的 currentTime 相同 */
  start: number;
  end: number;
  /** 順時針 */
  angle: 0 | 90 | 180 | 270;
}

/** 影片的一段轉成套件用的 MP4 H.264(沒有聲音)。只解碼這一段,長影片不會整支放進記憶體。 */
export async function clipVideo(
  file: Blob,
  { start, end, angle }: ClipRange,
  signal: AbortSignal,
  onProgress: (ratio: number) => void,
): Promise<{ video: Blob; duration: number; width: number; height: number }> {
  const { input, track } = await openVideo(file);
  let output: Output | null = null;
  try {
    const [w, h] = angle % 180 ? [track.displayHeight, track.displayWidth] : [track.displayWidth, track.displayHeight];
    const k = Math.min(1, CLIP_MAX_SIDE / Math.max(w, h));
    const width = even(Math.round(w * k));
    const height = even(Math.round(h * k));
    if (!(await canEncodeH264(width, height))) throw new Error(`這個瀏覽器不能編碼 H.264(${width}×${height})`);
    const ctx = new OffscreenCanvas(width, height).getContext('2d', { alpha: false });
    if (!ctx) throw new Error('無法建立 2D canvas');

    const target = new BufferTarget();
    output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const source = new CanvasSource(ctx.canvas, { codec: 'avc', quality: QUALITY_HIGH });
    output.addVideoTrack(source);
    await output.start();

    // sink 的 rotation 會取代檔案裡記的方向,所以要加上去
    const rotation = (((await track.getRotation()) + angle) % 360) as ClipRange['angle'];
    const sink = new CanvasSink(track, { width, height, fit: 'fill', rotation, poolSize: 2 });
    let origin: number | null = null;
    let last = 0;
    let covered = 0;
    let until = 0;
    for await (const frame of sink.canvases(start, end)) {
      signal.throwIfAborted();
      origin ??= Math.max(frame.timestamp, start - FRAME_SLACK);
      const ts = Math.max(0, frame.timestamp - origin);
      until = Math.min(frame.timestamp + Math.max(frame.duration, 1 / 120), end + FRAME_SLACK) - origin;
      // 高格率的影片跳過多的格;時間戳可能只記到毫秒,留一點誤差
      if (covered && ts - last < 1 / CLIP_MAX_FPS - 0.0015) continue;
      ctx.drawImage(frame.canvas, 0, 0);
      await source.add(ts, until - ts);
      last = ts;
      covered = until;
      onProgress(Math.min(1, until / (end - start)));
    }
    if (origin === null) throw new Error('這一段沒有畫面');
    // 最後一格被跳過時,前一格延長到結尾
    if (until > covered + 0.001) await source.add(covered, until - covered);
    signal.throwIfAborted();
    await output.finalize();
    if (!target.buffer) throw new Error('編碼沒有產生輸出');
    const video = new Blob([target.buffer], { type: 'video/mp4' });
    return { video, duration: await videoDuration(video), width, height };
  } catch (e) {
    if (output && output.state !== 'finalized') await output.cancel();
    throw e;
  } finally {
    input.dispose();
  }
}
