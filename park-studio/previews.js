import { esc } from './catalog.js';

export function preview(item, detail = false, small = false) {
  const focus = detail || !Number.isFinite(item.focusY) ? '' : ' style="object-position:50% ' + item.focusY + '%"';
  const cover = '<img' + focus + ' alt="' + esc(item.name) + '" loading="' + ((detail || item.pan) ? 'eager' : 'lazy') +
    '" decoding="async" referrerpolicy="no-referrer" src="' + esc(item.preview) + '">';
  if (!item.video) {
    // 外链封面不可用时保留作品名和类型，作者信息只显示在详情里。
    const fallback = item.kind === 'cases' ?
      '<span class="cover-note"><small>原帖案例 · ' + esc(item.cat) + '</small><strong>' +
      esc(item.name) + '</strong></span>' : '';
    return fallback + cover;
  }
  const src = small ? item.video.replace('/static/', '/static/small/') : item.video;
  const attrs = detail ? 'controls poster="' + esc(item.preview) + '" src="' : 'data-src="';
  return (detail ? '' : cover) + '<video muted playsinline loop preload="none" ' +
    attrs + esc(src) + '" aria-label="' + esc(item.name) + '"></video>';
}

document.addEventListener('error', e => {
  if (e.target.matches?.('.media img')) e.target.hidden = true;
}, true);

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const visible = new Set();
const watched = new Set();
const pending = new WeakMap();
let detail = null;

function play(v) {
  if (!v.src && v.dataset.src) v.src = v.dataset.src;
  v.muted = true;
  v.play().then(() => {
    // 合成器拿到视频首帧后再盖住底图，首帧解码期间一直显示真实封面。
    const ready = () => { if (!v.paused) v.classList.add('ready'); };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(ready);
    else ready();
  }).catch(() => { /* 自动播放被禁用时保留静帧。 */ });
}

function release(v) {
  clearTimeout(pending.get(v));
  pending.delete(v);
  v.pause();
  v.classList.remove('ready');
  if (v.hasAttribute('src')) {
    v.removeAttribute('src');
    v.load();
  }
}

function sync(v) {
  if (visible.has(v) && !detail && !document.hidden && !reduced.matches) {
    clearTimeout(pending.get(v));
    pending.delete(v);
    if (v.paused) play(v);
  } else {
    v.pause();
    // 离屏即停，短时回滚可接着播放。真正离开后释放视频解码器。
    if (!visible.has(v) && !pending.has(v) && v.hasAttribute('src')) {
      pending.set(v, setTimeout(() => release(v), 360));
    }
  }
}

function intersectionChanged(entries) {
  for (const {target, intersectionRatio} of entries) {
    if (!watched.has(target)) continue;
    if (intersectionRatio > 0) visible.add(target);
    else visible.delete(target);
    sync(target);
  }
}

// 顶栏下方才是实际能看见的区域。手机换行或窗口缩放时重算遮挡高度。
const topbar = document.querySelector('.topbar');
let observer;
let inset;
function observeViewport() {
  const height = topbar.offsetHeight;
  if (height === inset) return;
  inset = height;
  observer?.disconnect();
  observer = new IntersectionObserver(intersectionChanged, {
    rootMargin: '-' + height + 'px 0px 0px', threshold: [0, .0001]
  });
  for (const v of watched) observer.observe(v);
}
observeViewport();
new ResizeObserver(observeViewport).observe(topbar);

export function watchPreviews() {
  for (const v of watched) {
    if (v.isConnected) continue;
    observer.unobserve(v);
    visible.delete(v);
    watched.delete(v);
    release(v);
  }
  for (const v of document.querySelectorAll('video[data-src]')) {
    if (watched.has(v)) continue;
    watched.add(v);
    observer.observe(v);
  }
}

export function showDetail(dialog) {
  detail?.querySelector('video')?.pause();
  detail = dialog;
  for (const v of visible) sync(v);
  const video = detail?.querySelector('video');
  if (video && !reduced.matches && !document.hidden) play(video);
}

function update() {
  if (document.hidden || reduced.matches) detail?.querySelector('video')?.pause();
  for (const v of visible) sync(v);
}

document.addEventListener('visibilitychange', update);
reduced.addEventListener('change', update);
window.addEventListener('pageshow', update);
