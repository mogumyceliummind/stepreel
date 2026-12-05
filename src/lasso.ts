// 套索:在畫面上拖曳圈選一塊,存圖與複製就只取這一塊(D-0023)
import type { Point } from './frames';

const root = document.getElementById('lasso') as HTMLDivElement;
const svg = root.querySelector('svg') as SVGSVGElement;
const lines = svg.querySelectorAll('path');
const bar = document.getElementById('lasso-bar') as HTMLDivElement;
/** 控制列的套索鈕,圈選中顯示成按下 */
const toggle = document.getElementById('lasso-on');

/** 座標是旋轉後畫面的原尺寸像素 */
let points: Point[] = [];
let drawing = false;
let closed = false;

export const lassoActive = () => !root.hidden;
/** 圈好的範圍;還沒圈好是 undefined */
export const lassoRegion = () => (closed ? points : undefined);

/** w、h 是旋轉後的畫面尺寸;viewBox 的縮放方式和影片的 object-fit: contain 相同,所以會對齊 */
export function startLasso(w: number, h: number) {
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  root.hidden = false;
  toggle?.setAttribute('aria-pressed', 'true');
}

export function endLasso() {
  root.hidden = true;
  toggle?.setAttribute('aria-pressed', 'false');
  clear();
}

function clear() {
  points = [];
  drawing = closed = false;
  bar.hidden = true;
  draw();
}

function draw() {
  const d = points.length ? `M${points.map((p) => `${p.x} ${p.y}`).join('L')}${closed ? 'Z' : ''}` : '';
  lines.forEach((l) => l.setAttribute('d', d));
  svg.classList.toggle('closed', closed);
}

function add(e: PointerEvent) {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
  const { width, height } = svg.viewBox.baseVal;
  points.push({ x: Math.min(width, Math.max(0, p.x)), y: Math.min(height, Math.max(0, p.y)) });
  draw();
}

function area(ps: Point[]): number {
  const sum = ps.reduce((s, p, i) => {
    const q = ps[(i + 1) % ps.length];
    return s + p.x * q.y - q.x * p.y;
  }, 0);
  return Math.abs(sum) / 2;
}

/** 按鈕放在範圍的右下角,不超出畫面 */
function placeBar() {
  if (bar.hidden) return;
  const area = root.getBoundingClientRect();
  const sel = lines[0].getBoundingClientRect();
  const fit = (v: number, max: number) => Math.max(4, Math.min(max - 4, v));
  bar.style.left = `${fit(sel.right - area.left - bar.offsetWidth, area.width - bar.offsetWidth)}px`;
  bar.style.top = `${fit(sel.bottom - area.top + 8, area.height - bar.offsetHeight)}px`;
}

svg.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  svg.setPointerCapture(e.pointerId);
  clear();
  drawing = true;
  add(e);
});
svg.addEventListener('pointermove', (e) => drawing && add(e));
svg.addEventListener('pointerup', (e) => {
  if (!drawing) return;
  add(e);
  drawing = false;
  // 只點一下、拖成一條線、或圈得太小(畫面上不到 4×4 px):當成取消這次的範圍
  if (area(points) * svg.getScreenCTM()!.a ** 2 < 16) return clear();
  closed = true;
  draw();
  bar.hidden = false;
  placeBar();
  bar.querySelector('button')?.focus({ preventScroll: true });
});
svg.addEventListener('pointercancel', clear);
new ResizeObserver(placeBar).observe(root);
