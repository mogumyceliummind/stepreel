// 逐格與截圖(D-0023)

const COMMON_FPS = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120];

/** 取最接近的常見格率;差超過 0.5% 就用原本的值 */
export function snapFps(x: number): number {
  const best = COMMON_FPS.reduce((a, b) => (Math.abs(x - b) / b < Math.abs(x - a) / a ? b : a));
  return Math.abs(x - best) / best < 0.005 ? best : Math.round(x * 100) / 100;
}

/** 移動 n 格後的時間。落在目標格的中間,格率有小誤差也不會跳到隔壁格 */
export function stepTime(current: number, fps: number, n: number, duration: number): number {
  const last = Math.max(0, Math.ceil(duration * fps - 1e-3) - 1);
  const next = Math.min(last, Math.max(0, Math.floor(current * fps + 1e-6) + n));
  return Math.min((next + 0.5) / fps, Math.max(0, duration - 0.001));
}

export interface Point {
  x: number;
  y: number;
}

/** 包住範圍的整數方框 */
export function regionBox(points: Point[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.floor(Math.min(...xs));
  const y = Math.floor(Math.min(...ys));
  return { x, y, w: Math.ceil(Math.max(...xs)) - x, h: Math.ceil(Math.max(...ys)) - y };
}

/** 旋轉後的畫面尺寸 */
export function frameSize({ videoWidth: w, videoHeight: h }: HTMLVideoElement, angle: number) {
  return angle % 180 ? { w: h, h: w } : { w, h };
}

/**
 * 目前這一格的 PNG:影片原尺寸,方向和畫面上看到的一樣。
 * 有 region(旋轉後的像素座標)時只取那一塊,外面透明
 */
export function framePng(video: HTMLVideoElement, angle: number, region?: Point[]): Promise<Blob> {
  const { videoWidth: w, videoHeight: h } = video;
  const full = frameSize(video, angle);
  const box = region ? regionBox(region) : { x: 0, y: 0, ...full };
  const canvas = new OffscreenCanvas(box.w, box.h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('無法建立 2D canvas');
  ctx.translate(-box.x, -box.y);
  if (region) {
    ctx.beginPath();
    region.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.clip();
  }
  ctx.translate(full.w / 2, full.h / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.drawImage(video, -w / 2, -h / 2, w, h);
  return canvas.convertToBlob({ type: 'image/png' });
}

/** 檔名用的時間:12.345 秒 → 00m12s345 */
export function stamp(sec: number): string {
  const ms = Math.round(sec * 1000);
  const p = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0');
  const h = Math.floor(ms / 3600000);
  return `${h ? p(h) + 'h' : ''}${p((ms / 60000) % 60)}m${p((ms / 1000) % 60)}s${p(ms % 1000, 3)}`;
}
