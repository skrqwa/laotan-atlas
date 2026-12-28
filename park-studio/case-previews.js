// 案例的地址只在首次看到案例时才读取。播放器不参与本地视频的预加载队列。
// 滚动时只放中间 24 路。停下来看的时候逐步加到 72 路，帧率吃紧就退回去。
const BUSY = 24, CALM = 72, STEP = 8;
let limit = BUSY, strain = 0, ramp, hovered;
const visible = new Map();
const active = new Map();
const unavailable = new Set();
let index, pending, frame, frozen = true, moving = false;
let top = 0, paintFrame;
let connected = false, failures = 0, retryAt = 0;

function schedule() {
  if (!frame && visible.size) frame = requestAnimationFrame(reconcile);
}

function release(cell) {
  const stream = active.get(cell);
  if (!stream) return;
  active.delete(cell);
  clearTimeout(stream.timeout);
  const video = stream.video;
  video.onerror = video.onwaiting = video.onplaying = null;
  if (stream.ticket != null) video.cancelVideoFrameCallback(stream.ticket);
  paintFrame(video, false);
  video.pause();
  video.remove();
  video.removeAttribute('src');
  video.load();
}

function start(cell, id) {
  const video = document.createElement('video');
  const stream = {video};
  active.set(cell, stream);
  const current = () => active.get(cell) === stream;
  const fail = () => {
    if (!current()) return;
    unavailable.add(id);
    // X 整体不可达时，避免把整墙的地址依次请求一遍。等下次浏览或网络恢复再试。
    if (++failures >= 4) {
      connected = false;
      retryAt = Date.now() + 60000;
    }
    release(cell);
    schedule();
  };
  const reveal = () => {
    if (!current() || video.paused || video.readyState < 2) return;
    clearTimeout(stream.timeout);
    if (!connected) schedule();
    connected = true;
    failures = retryAt = 0;
    video.classList.add('ready');
    paintFrame(video, moving);
  };
  const wait = () => {
    paintFrame(video, false);
    video.classList.remove('ready');
    clearTimeout(stream.timeout);
    stream.timeout = setTimeout(fail, 15000);
  };
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.disablePictureInPicture = true;
  video.crossOrigin = 'anonymous';
  video.setAttribute('aria-hidden', 'true');
  video.setAttribute('referrerpolicy', 'no-referrer');
  video.dataset.case = id;
  video.dataset.src = index[id];
  video.style.objectPosition = cell.querySelector('img').style.objectPosition;
  video.onerror = fail;
  video.onwaiting = wait;
  video.onplaying = () => {
    if (video.requestVideoFrameCallback) {
      if (stream.ticket != null) video.cancelVideoFrameCallback(stream.ticket);
      stream.ticket = video.requestVideoFrameCallback(reveal);
    } else requestAnimationFrame(reveal);
  };
  wait();
  cell.append(video);
  video.src = index[id];
  video.play().catch(fail);
}

function settle(delay = 250) {
  clearTimeout(ramp);
  if (frozen || moving || navigator.connection?.saveData) return;
  ramp = setTimeout(() => {
    let n = 0, first;
    requestAnimationFrame(function tick(t) {
      first ??= t;
      if (frozen || moving) return;
      if (++n <= 20) return requestAnimationFrame(tick);
      const gap = (t - first) / 20;
      // 新开的都出了画，才继续加。
      const ready = [...active.values()].filter(x => x.video.classList.contains('ready')).length;
      if (gap > 24) {
        // 可能只是正在加载，歇一会儿再试。连着四次都吃力，就停在这一档。
        limit = Math.max(BUSY, limit - STEP);
        schedule();
        if (++strain < 4) settle(1500);
        return;
      }
      if (connected && limit < CALM && ready >= active.size - 4 && active.size >= limit) {
        limit = Math.min(CALM, limit + STEP);
        schedule();
      }
      if (limit < CALM && visible.size > limit) settle();
    });
  }, delay);
}

function reconcile() {
  frame = 0;
  if (frozen || !navigator.onLine || !visible.size) return;
  if (!index) {
    pending ??= fetch(new URL('./catalog/video-case-previews.json', import.meta.url))
      .then(r => r.ok ? r.json() : {})
      .then(data => { index = data; schedule(); })
      .catch(() => { pending = null; });
    return;
  }
  const centerX = innerWidth / 2, centerY = (innerHeight + top) / 2;
  const ranked = [];
  for (const [cell, id] of visible) {
    if (!index[id] || unavailable.has(id)) continue;
    const b = cell.getBoundingClientRect();
    if (!b.width || b.bottom <= top || b.top >= innerHeight) continue;
    const dist = cell === hovered ? -1 : (b.left + b.width / 2 - centerX) ** 2 + (b.top + b.height / 2 - centerY) ** 2;
    ranked.push({cell, id, dist});
  }
  ranked.sort((a, b) => a.dist - b.dist);
  // 先回收再分批起播。慢滚保持中心区域播放，快速掠过时由外层切回封面。
  const best = ranked.slice(0, limit);
  const keep = new Set(best.map(x => x.cell));
  for (const [cell, {video}] of active) {
    if (!keep.has(cell)) release(cell);
    else if (video.classList.contains('ready')) paintFrame(video, moving);
  }
  let started = 0;
  for (const {cell, id} of best) {
    if (active.has(cell)) continue;
    if (Date.now() < retryAt || (!connected && active.size >= 4)) break;
    if (started >= 4) { schedule(); break; }
    start(cell, id);
    started++;
  }
}

export function enterCase(cell, id) {
  visible.set(cell, id);
}

export function leaveCase(cell) {
  visible.delete(cell);
  release(cell);
}

export function updateCases(pause, scrolling, inset, scrollFrame) {
  paintFrame = scrollFrame;
  frozen = !!pause;
  if (scrolling || frozen) {
    limit = BUSY;
    strain = 0;
  }
  moving = scrolling;
  top = inset;
  if (frozen || !navigator.onLine) {
    for (const cell of active.keys()) release(cell);
  } else {
    schedule();
    settle();
  }
}

// 指到哪张，哪张一定在动。
addEventListener('pointerover', e => {
  const cell = e.target.closest?.('a[data-case]');
  if (cell === hovered) return;
  hovered = visible.has(cell) ? cell : null;
  if (hovered && !active.has(hovered)) schedule();
}, {passive: true});

addEventListener('offline', () => {
  for (const cell of active.keys()) release(cell);
});
addEventListener('online', () => {
  failures = retryAt = 0;
  unavailable.clear();
  schedule();
});
