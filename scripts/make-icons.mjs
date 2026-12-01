// 產生 PWA 圖示(D-0022):藍底、白色播放三角、下方三個步驟點。
// 不用第三方套件:逐點算覆蓋率(4×4 超取樣反鋸齒),自己寫 PNG。
// 執行:node scripts/make-icons.mjs(輸出到 public/icons/,產物進 git)
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const OUT = new URL('../public/icons/', import.meta.url);
const BG = [0x2f, 0x6f, 0xde]; // style.css 的 --accent(淺色)
const FG = [0xff, 0xff, 0xff];

// 內容都在中心半徑 0.4 的圓內,maskable 的安全區域也放得下
const TRI = [
  [0.4, 0.3],
  [0.4, 0.62],
  [0.68, 0.46],
];
const DOTS = [
  [0.38, 0.76, 1],
  [0.5, 0.76, 0.5],
  [0.62, 0.76, 0.5],
];
const DOT_R = 0.045;

function inTri(x, y) {
  const [[ax, ay], [bx, by], [cx, cy]] = TRI;
  const s = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
  const d1 = s(x, y, ax, ay, bx, by);
  const d2 = s(x, y, bx, by, cx, cy);
  const d3 = s(x, y, cx, cy, ax, ay);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

/** 圓角矩形(整張);radius 0 是滿版方形 */
function inRoundRect(x, y, r) {
  if (r === 0) return true;
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/** 一個取樣點的顏色:[r, g, b, a],0 ~ 1 */
function sample(x, y, corner) {
  if (!inRoundRect(x, y, corner)) return [0, 0, 0, 0];
  let fg = inTri(x, y) ? 1 : 0;
  for (const [dx, dy, a] of DOTS) if ((x - dx) ** 2 + (y - dy) ** 2 <= DOT_R * DOT_R) fg = a;
  return [...BG.map((b, i) => (b * (1 - fg) + FG[i] * fg) / 255), 1];
}

function render(size, corner) {
  const N = 4;
  const px = Buffer.alloc(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const acc = [0, 0, 0, 0];
      for (let sj = 0; sj < N; sj++) {
        for (let si = 0; si < N; si++) {
          const c = sample((i + (si + 0.5) / N) / size, (j + (sj + 0.5) / N) / size, corner);
          // 預乘 alpha 累加,邊緣才不會發黑
          for (let k = 0; k < 3; k++) acc[k] += c[k] * c[3];
          acc[3] += c[3];
        }
      }
      const o = (j * size + i) * 4;
      const a = acc[3] / (N * N);
      for (let k = 0; k < 3; k++) px[o + k] = a ? Math.round((acc[k] / acc[3]) * 255) : 0;
      px[o + 3] = Math.round(a * 255);
    }
  }
  return png(size, px);
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 每通道 8 位元
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let j = 0; j < size; j++) rgba.copy(raw, j * (size * 4 + 1) + 1, j * size * 4, (j + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
const files = {
  'icon-192.png': render(192, 0.22),
  'icon-512.png': render(512, 0.22),
  'maskable-512.png': render(512, 0),
};
for (const [name, buf] of Object.entries(files)) {
  writeFileSync(new URL(name, OUT), buf);
  console.log(name, buf.length, 'bytes');
}
