import { sourceSize } from './previews.js';

// 在实际剩余高度里比较整面墙的行列组合。接近原画幅、末行空格少的方案优先。
export function fitGrid(grid, items) {
  const n = items.length;
  if (!n || !grid.classList.contains('fit')) return;
  const narrow = innerWidth <= 780;
  const gap = narrow ? 6 : Math.min(20, Math.round(innerWidth / 115));
  const label = narrow ? 26 : Math.min(42, Math.round(24 + innerWidth / 165));
  const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
  const above = grid.getBoundingClientRect().top - grid.parentElement.getBoundingClientRect().top;
  const width = grid.clientWidth;
  const height = Math.floor(innerHeight - inset - above - (narrow ? 10 : 20));
  let best = Infinity, columns = 1;
  for (let c = 1; c <= n; c++) {
    const rows = Math.ceil(n / c);
    const w = (width + gap) / c - gap;
    const h = (height + gap) / rows - gap - label;
    if (w < 61 || h < 32) continue;
    const ratio = w / h;
    const score = Math.abs(Math.log(ratio / 1.42)) + 2.4 * (rows * c - n) / n +
      2.5 * Math.max(0, 1.04 - ratio);
    if (score < best) { best = score; columns = c; }
  }
  // 横持的小屏高度不足时，优先保证可读的触摸尺寸。
  if (!Number.isFinite(best)) columns = Math.max(1, Math.floor((width + gap) / 94));
  const rows = Math.ceil(n / columns);
  const available = Math.max(32, (height + gap) / rows - gap - label);
  const widths = Array(columns).fill((width + gap) / columns - gap);
  const heights = Array(rows).fill(available);
  // 横向复用同一列宽，末排从左边排起。宽、高两端都按源像素限制放大倍率。
  const scale = 1.1 / devicePixelRatio;
  for (let i = 0; i < n; i++) {
    const [w, h] = sourceSize(items[i]);
    const col = i % columns, row = Math.floor(i / columns);
    if (w) widths[col] = Math.min(widths[col], w * scale);
    if (h) heights[row] = Math.min(heights[row], h * scale);
  }
  const maxHeight = Math.max(...widths) / 1.17;
  const tracks = values => values.map(v => Math.floor(v) + 'px').join(' ');
  grid.style.setProperty('--fit-cols', tracks(widths));
  grid.style.setProperty('--fit-rows', tracks(heights.map(h => Math.min(h, maxHeight) + label)));
  grid.style.setProperty('--fit-height', Math.max(0, height) + 'px');
  grid.style.setProperty('--fit-label', label + 'px');
  grid.style.setProperty('--fit-gap', gap + 'px');
}
