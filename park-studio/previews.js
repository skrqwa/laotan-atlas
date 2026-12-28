import { esc } from './catalog.js';

export function preview(item, detail = false) {
  const focus = detail || !Number.isFinite(item.focusY) ? '' : ' style="object-position:50% ' + item.focusY + '%"';
  const cover = '<img' + focus + ' alt="' + esc(item.name) + '" loading="' + (detail ? 'eager' : 'lazy') +
    '" decoding="async" referrerpolicy="no-referrer" src="' + esc(item.preview) + '">';
  if (!item.video) {
    // 封面尚未到达或外站不可用时，直接展示该条目的文字扉页。
    const fallback = item.kind === 'cases' ?
      '<span class="cover-note"><small>原帖案例 · ' + esc(item.cat) + '</small><strong>' +
      esc(item.name) + '</strong><small>' + esc(item.by) + '</small></span>' : '';
    return fallback + cover;
  }
  const attrs = detail ? 'controls poster="' + esc(item.preview) + '" src="' : 'data-src="';
  return (detail ? '' : cover) + '<video muted playsinline loop preload="none" ' +
    attrs + esc(item.video) + '" aria-label="' + esc(item.name) + '"></video>';
}

document.addEventListener('error', e => {
  if (e.target.matches?.('.media img')) e.target.hidden = true;
}, true);

// 同一时刻只给可见面积最大的六个视频分配播放名额，弹窗打开时只播放样片。
const limit = 6;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const visible = new Map();
const playing = new Set();
let detail = null;
let hovered = null;
let queued = false;
let fast = false;
let settle;
let lastY = scrollY;
let lastTime = performance.now();

// 快速掠过时只启动一段新预览，其他卡保留封面。慢滚或停下后恢复正常配额。
window.addEventListener('scroll', () => {
  const now = performance.now();
  const distance = Math.abs(scrollY - lastY);
  if (distance > Math.max(20, (now - lastTime) * 1.45)) {
    if (!fast) {
      fast = true;
      schedule();
    }
    clearTimeout(settle);
    settle = setTimeout(() => { fast = false; schedule(); }, 130);
  }
  lastY = scrollY;
  lastTime = now;
}, {passive: true});

function play(v) {
  if (!v.src && v.dataset.src) v.src = v.dataset.src;
  v.muted = true;
  v.play().then(() => {
    // 首帧送往合成器后才遮住封面，避免视频刚挂载时闪黑。
    const ready = () => { if (!v.paused) v.classList.add('ready'); };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(ready);
    else ready();
  }).catch(() => { /* 用户禁止自动播放或滚动中断时保留静帧。 */ });
}

function sync() {
  queued = false;
  const active = !document.hidden && !reduced.matches;
  const picks = active && !detail ? [...visible.keys()].sort((a, b) =>
    (b === hovered) - (a === hovered) || visible.get(b) - visible.get(a) ||
    Number(playing.has(b)) - Number(playing.has(a))
  ).slice(0, fast ? 1 : limit) : [];
  for (const v of playing) {
    if (!picks.includes(v)) {
      v.pause();
      playing.delete(v);
    }
  }
  for (const v of picks) {
    if (!playing.has(v)) {
      playing.add(v);
      play(v);
    }
  }
}

function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(sync);
}

const observer = new IntersectionObserver(entries => {
  for (const {target, intersectionRatio} of entries) {
    if (target.isConnected && intersectionRatio > 0) visible.set(target, intersectionRatio);
    else visible.delete(target);
  }
  schedule();
}, { threshold: [0, .01, .25, .5, .75, .98] });

export function watchPreviews() {
  observer.disconnect();
  visible.clear();
  hovered = null;
  sync();
  for (const v of document.querySelectorAll('video[data-src]')) {
    observer.observe(v);
    v.onpointerenter = () => { hovered = v; schedule(); };
    v.onpointerleave = () => { hovered = null; schedule(); };
  }
}

export function showDetail(dialog) {
  detail?.querySelector('video')?.pause();
  detail = dialog;
  sync();
  const video = detail?.querySelector('video');
  if (video && !reduced.matches && !document.hidden) play(video);
}

function update() {
  if (document.hidden || reduced.matches) detail?.querySelector('video')?.pause();
  sync();
}

document.addEventListener('visibilitychange', update);
reduced.addEventListener('change', update);
window.addEventListener('pageshow', sync);
