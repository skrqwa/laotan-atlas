import { esc } from './catalog.js';
import { enterCase, leaveCase, updateCases } from './case-previews.js';

// 素材本身就是会动的画面，默认都播。系统关了动画效果的人，多给一个暂停按钮，选择会记住。
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let still = false;
try { still = localStorage.getItem('laotan_atlas_still') === '1'; } catch { /* 禁用存储时照常播放。 */ }
const stopped = () => reduced.matches && still;
const stillButton = document.createElement('button');
stillButton.type = 'button';
stillButton.id = 'stillToggle';
document.getElementById('density')?.before(stillButton);
function labelStill() {
  stillButton.hidden = !reduced.matches;
  stillButton.textContent = still ? '播放动态' : '暂停动态';
}
labelStill();
stillButton.addEventListener('click', () => {
  still = !still;
  try { localStorage.setItem('laotan_atlas_still', still ? '1' : '0'); } catch { /* 只在这次浏览里生效。 */ }
  labelStill();
  update();
});
const asset = path => new URL('./static/' + path, import.meta.url).href;
let sizes;
export const sizesReady = fetch(new URL('./catalog/preview-sizes.json', import.meta.url))
  .then(r => r.json()).then(data => { sizes = data; });
// 两条缩略片的片头各有 6 帧参与循环叠化，起播位置与所选的原片封面对齐。
const posterStarts = new Map([['mg-line-art', (79 - 6) / 24], ['mg-360840', (152 - 6) / 24]]);
const visible = new Set();
const watched = new Map();
let detail = null;
let scrolling = false;
let fast = false;
let idle;

// 先只记录候选地址。格子进入视口后才设置 sizes 和 srcset，避免浏览器抢跑大图。
function fileDimensions(item) {
  const key = decodeURIComponent(item.preview.split(/\/(?:static|assets)\//).pop());
  return sizes[key] || [];
}

export function sourceSize(item) {
  return item.coverHd?.slice(3, 5) || fileDimensions(item);
}

export function preview(item, detail = false, small = false) {
  const [w, h, thumb] = fileDimensions(item);
  const isCase = item.kind === 'cases';
  const hd = isCase && !detail ? null : item.coverHd;
  const base = isCase ? asset('covers/cases/' + item.id + '.webp') : item.preview;
  const candidates = [];
  if (thumb) candidates.push(asset(thumb) + ' 384w');
  const width = w || hd?.[1];
  candidates.push(base + (width ? ' ' + width + 'w' : ''));
  if (hd) candidates.push(hd[0] + ' ' + hd[3] + 'w');
  const focus = detail || !Number.isFinite(item.focusY) ? '' : ' style="object-position:50% ' + item.focusY + '%"';
  const dimensions = detail && item.kind === 'image' && w && h ? ` width="${w}" height="${h}"` : '';
  const cover = `<img${dimensions}${focus} alt="${esc(item.name)}" decoding="async" referrerpolicy="no-referrer"
    data-cover="${esc(base)}" data-set="${esc(candidates.join(', '))}"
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
  const factor = video || media.closest('.fit') ? 1.1 : 1;
  if (video?.controls) {
    const content = media.closest('.detail-content');
    content.style.setProperty('--movie-w', w * factor + 'px');
    content.style.setProperty('--movie-ratio', w / h);
    media.classList.add('movie');
  }
  media.style.setProperty('--source-w', w * factor + 'px');
  media.style.setProperty('--source-h', h * factor + 'px');
  media.classList.toggle('portrait-video', video && h > w);
}

function loadCover(media, width = media.clientWidth) {
  const img = media.querySelector('img');
  if (!img) return;
  const w = Number(img.dataset.width), h = Number(img.dataset.height);
  const video = media.querySelector('video');
  if (!img.srcset) {
    setBounds(media, w, h, video);
    if (video?.controls) {
      video.onloadedmetadata = () => setBounds(media, video.videoWidth, video.videoHeight, video);
      if (video.videoWidth) video.onloadedmetadata();
    }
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
  img.sizes = Math.ceil(Math.min(width, (w || Infinity) / devicePixelRatio)) + 'px';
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
  const pause = document.hidden || stopped();
  if (pause) detail?.querySelector('video')?.pause();
  const freeze = pause || detail || fast;
  // 高分屏一屏可见上百路解码器。慢滚时隔列保留动态，其他画面停在当前帧。
  // 按固定序号分散选取，进出一行时不会把整屏的播放位置洗牌。
  const limit = scrolling ? (devicePixelRatio > 1 ? 40 : 72) : Infinity;
  updateCases(freeze, scrolling, inset, scrollFrame);
  const cells = [...visible];
  if (!freeze && cells.length > limit) {
    cells.sort((a, b) => watched.get(a) % 5 - watched.get(b) % 5);
  }
  let playing = 0;
  for (const media of cells) {
    if (media.dataset.case) continue;
    const v = media.querySelector('video');
    if (!v) continue;
    const hold = freeze || ++playing > limit;
    scrollFrame(v, scrolling && !hold);
    if (hold) v.pause();
    else if (v.paused) queue.push(v);
  }
  // 每次绘制新开至多 8 个解码器，先让前排出画。可见视频随后全部按原帧率播放。
  function startRow() {
    for (const v of queue.splice(0, 8)) if (v.isConnected) play(v);
    if (queue.length) pendingStart = requestAnimationFrame(startRow);
  }
  startRow();
}

// 长墙只保留轻量的格子和标题。离开视口时丢弃解码器、图片和画布，回看时按需重建。
let mount;
function removeMedia(media) {
  if (!visible.delete(media)) return;
  if (media.dataset.case) leaveCase(media);
  else release(media.querySelector('video'));
  for (const child of media.querySelectorAll('img, video, .cover-note')) child.remove();
}

function intersectionChanged(entries) {
  for (const {target, intersectionRatio, boundingClientRect} of entries) {
    if (!watched.has(target)) continue;
    if (intersectionRatio > 0) {
      if (!visible.has(target)) {
        mount(target);
        if (target.dataset.case) enterCase(target, target.dataset.case);
      }
      visible.add(target);
      // 直接使用观察器已有的尺寸，避免每插入一个预览就重算一次整面墙。
      loadCover(target, boundingClientRect.width);
    } else {
      removeMedia(target);
    }
  }
  update();
}

// 连续滚动先画封面，不为一掠而过的格子建立解码器。停稳后恢复原帧率。
let lastY = scrollY, lastTime = 0, lastFast = 0;
window.addEventListener('scroll', () => {
  const now = performance.now();
  // 合成器可能把两次滚动事件挤在同一帧。避免把几像素的慢滚误判为快速滚动。
  // 高分屏按实际移动的物理像素判断快速滚动。
  const speed = Math.abs(scrollY - lastY) * devicePixelRatio / Math.max(12, now - lastTime);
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
  for (const media of watched.keys()) observer.observe(media);
}
observeViewport();
new ResizeObserver(observeViewport).observe(topbar);

export function watchPreviews(cards, renderMedia, reset) {
  if (reset) {
    observer.disconnect();
    for (const media of visible) removeMedia(media);
    watched.clear();
  }
  mount = renderMedia;
  for (const card of cards) {
    const media = card.querySelector('.media');
    if (!media) continue;
    watched.set(media, watched.size);
    observer.observe(media);
  }
  update();
}

export function showDetail(dialog) {
  detail?.querySelector('video')?.pause();
  detail = dialog;
  update();
  if (!detail) return;
  loadCover(dialog.querySelector('.media'));
  const video = detail.querySelector('video');
  if (video && !stopped() && !document.hidden) play(video);
}

document.addEventListener('visibilitychange', update);
reduced.addEventListener('change', () => { labelStill(); update(); });
window.addEventListener('pageshow', update);
