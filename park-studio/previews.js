import { esc } from './catalog.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const asset = path => new URL('./static/' + path, import.meta.url).href;
let sizes;
export const sizesReady = fetch(new URL('./catalog/preview-sizes.json', import.meta.url))
  .then(r => r.json()).then(data => { sizes = data; });
// 两条缩略片的片头各有 6 帧参与循环叠化，起播位置与所选的原片封面对齐。
const posterStarts = new Map([['mg-line-art', (79 - 6) / 24], ['mg-360840', (152 - 6) / 24]]);
const visible = new Set();
const watched = new Set();
let detail = null;
let scrolling = false;
let fast = false;
let idle;

// 先只记录候选地址。格子进入视口后才设置 sizes 和 srcset，避免浏览器抢跑大图。
export function preview(item, detail = false, small = false) {
  const key = decodeURIComponent(item.preview.split(/\/(?:static|assets)\//).pop());
  const [w, h, thumb] = sizes[key] || [];
  const hd = item.coverHd;
  const candidates = [];
  if (thumb) candidates.push(asset(thumb) + ' 384w');
  const width = w || hd?.[1];
  candidates.push(item.preview + (width ? ' ' + width + 'w' : ''));
  if (hd) candidates.push(hd[0] + ' ' + hd[3] + 'w');
  const focus = detail || !Number.isFinite(item.focusY) ? '' : ' style="object-position:50% ' + item.focusY + '%"';
  const dimensions = detail && item.kind === 'image' && w && h ? ` width="${w}" height="${h}"` : '';
  const cover = `<img${dimensions}${focus} alt="${esc(item.name)}" decoding="async" referrerpolicy="no-referrer"
    data-cover="${esc(item.preview)}" data-set="${esc(candidates.join(', '))}"
    data-width="${hd?.[3] || w || ''}" data-height="${hd?.[4] || h || ''}">`;
  if (!item.video) {
    const fallback = item.kind === 'cases' ?
      `<span class="cover-note"><small>原帖案例 · ${esc(item.cat)}</small><strong>${esc(item.name)}</strong></span>` : '';
    return fallback + cover;
  }
  const src = !small ? item.video : item.entry?.recording
    ? asset('small/wall/' + item.id + '.mp4')
    : item.video.replace('/static/', '/static/small/');
  const start = small && posterStarts.has(item.id) ? ` data-start="${posterStarts.get(item.id)}"` : '';
  return cover + `<video${start}${focus} muted playsinline loop preload="none" ${detail ? 'controls src' : 'data-src'}="${esc(src)}" aria-label="${esc(item.name)}"></video>`;
}

function setBounds(media, w, h, video) {
  if (!w || !h) return;
  // 静图保持原像素上限。视频最多放大一成，480 宽原片不会铺满高分屏弹窗。
  const factor = video ? 1.1 : 1;
  media.style.setProperty('--source-w', w * factor + 'px');
  media.style.setProperty('--source-h', h * factor + 'px');
  media.classList.toggle('portrait-video', video && h > w);
}

function loadCover(media) {
  const img = media.querySelector('img');
  if (!img) return;
  const w = Number(img.dataset.width), h = Number(img.dataset.height);
  const video = media.querySelector('video');
  if (!img.srcset) {
    setBounds(media, w, h, !!video);
    img.onload = () => {
      if (!w || img.dataset.fallback) setBounds(media, img.naturalWidth, img.naturalHeight, false);
      img.classList.add('loaded');
      if (video?.controls && !video.readyState) video.poster = img.currentSrc;
    };
    img.onerror = () => {
      // 同一原帖的高清外链不可用时，退回原目录封面。
      if (img.currentSrc !== img.dataset.cover && !img.dataset.fallback) {
        img.dataset.fallback = 'true';
        img.srcset = img.dataset.cover;
      } else img.hidden = true;
    };
  }
  img.sizes = Math.ceil(Math.min(media.clientWidth, (w || Infinity) / devicePixelRatio)) + 'px';
  if (!img.srcset) img.srcset = img.dataset.set;
}

function resize() {
  document.documentElement.style.setProperty('--dpr', devicePixelRatio);
  for (const media of visible) loadCover(media);
  if (detail) loadCover(detail.querySelector('.media'));
}
window.addEventListener('resize', resize);
resize();

function play(v) {
  if (!v.hasAttribute('src')) {
    v.src = v.dataset.src;
    if (v.dataset.start) v.currentTime = Number(v.dataset.start);
  }
  v.muted = true;
  const ready = () => { if (!v.paused) v.classList.add('ready'); };
  // 在 play 前订阅，第一帧交给合成器即可揭开封面。
  const ticket = v.requestVideoFrameCallback?.(ready);
  v.play().then(() => { if (ticket === undefined) ready(); }).catch(() => {
    if (ticket !== undefined) v.cancelVideoFrameCallback(ticket);
  });
}

function release(v) {
  if (!v) return;
  scrollFrame(v, false);
  if (!v.hasAttribute('src')) return;
  v.pause();
  v.classList.remove('ready');
  v.removeAttribute('src');
  v.load();
}

// 一些浏览器会把滚动刷新率锁在视频的 24/30 Hz。
// 慢滚时按解码器实际交付的新帧更新画布，滚动结束再交回原生视频层。
const canvases = new Map();
function scrollFrame(v, active) {
  const old = canvases.get(v);
  if (old && !active) {
    old.remove();
    canvases.delete(v);
    v.style.display = '';
  }
  if (!active || old || !v.requestVideoFrameCallback) return;
  const canvas = document.createElement('canvas');
  canvas.style.objectPosition = v.style.objectPosition;
  const ctx = canvas.getContext('2d', {alpha: false});
  canvases.set(v, canvas);
  function paint() {
    if (canvases.get(v) !== canvas) return;
    if (v.readyState >= 2 && v.videoWidth) {
      if (!canvas.isConnected) {
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        v.after(canvas);
        v.style.display = 'none';
      }
      ctx.drawImage(v, 0, 0);
    }
    v.requestVideoFrameCallback(paint);
  }
  paint();
}

let pendingStart;
function update() {
  cancelAnimationFrame(pendingStart);
  const queue = [];
  const pause = document.hidden || reduced.matches;
  if (pause) detail?.querySelector('video')?.pause();
  const freeze = pause || detail || fast;
  for (const media of visible) {
    const v = media.querySelector('video');
    if (!v) continue;
    scrollFrame(v, scrolling && !freeze);
    if (freeze) v.pause();
    else if (v.paused) queue.push(v);
  }
  // 每次绘制新开至多 8 个解码器，先让前排出画。可见视频随后全部按原帧率播放。
  function startRow() {
    for (const v of queue.splice(0, 8)) if (v.isConnected) play(v);
    if (queue.length) pendingStart = requestAnimationFrame(startRow);
  }
  startRow();
}

function intersectionChanged(entries) {
  for (const {target, intersectionRatio} of entries) {
    if (!watched.has(target)) continue;
    if (intersectionRatio > 0) {
      visible.add(target);
      loadCover(target);
    } else {
      visible.delete(target);
      release(target.querySelector('video'));
    }
  }
  update();
}

// 连续滚动先画封面，不为一掠而过的格子建立解码器。停稳后恢复原帧率。
let lastY = scrollY, lastTime = 0, lastFast = 0;
window.addEventListener('scroll', () => {
  const now = performance.now();
  // 合成器可能把两次滚动事件挤在同一帧。避免把几像素的慢滚误判为快速滚动。
  const speed = Math.abs(scrollY - lastY) / Math.max(12, now - lastTime);
  lastTime = now;
  lastY = scrollY;
  if (speed > .45) lastFast = now;
  const coast = speed > .45 || (fast && now - lastFast < 150);
  if (!scrolling || fast !== coast) {
    scrolling = true;
    fast = coast;
    update();
  }
  clearTimeout(idle);
  idle = setTimeout(() => { scrolling = fast = false; update(); }, 130);
}, {passive: true});

const topbar = document.querySelector('.topbar');
let observer, inset;
function observeViewport() {
  const height = topbar.offsetHeight;
  if (height === inset) return;
  inset = height;
  observer?.disconnect();
  observer = new IntersectionObserver(intersectionChanged, {
    rootMargin: '-' + height + 'px 0px 0px', threshold: [0, .0001]
  });
  for (const media of watched) observer.observe(media);
}
observeViewport();
new ResizeObserver(observeViewport).observe(topbar);

export function watchPreviews() {
  for (const media of watched) {
    if (media.isConnected) continue;
    observer.unobserve(media);
    visible.delete(media);
    watched.delete(media);
    release(media.querySelector('video'));
  }
  for (const media of document.querySelectorAll('main .media')) {
    if (watched.has(media)) continue;
    watched.add(media);
    observer.observe(media);
  }
}

export function showDetail(dialog) {
  detail?.querySelector('video')?.pause();
  detail = dialog;
  update();
  if (!detail) return;
  loadCover(dialog.querySelector('.media'));
  const video = detail.querySelector('video');
  if (video && !reduced.matches && !document.hidden) play(video);
}

document.addEventListener('visibilitychange', update);
reduced.addEventListener('change', update);
window.addEventListener('pageshow', update);
