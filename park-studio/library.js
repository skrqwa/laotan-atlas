import { loadWall } from "../assets/collection.js";
import { kinds, categoryName, count, esc, isOpen, fill, promptFor } from './catalog.js';
import { preview, watchPreviews, sizesReady } from './previews.js';
import { prepareSearch, search } from './search.js';
import { fitGrid } from './layout.js';
import { openDetail, openFolio, copyText } from './detail.js';

const $ = id => document.getElementById(id);
const BATCH_SIZE = 96;
const state = {topic: ''};
const input = $('searchIn');
let debounce, editing = false;
let db;
const onPage = new Map();
const copyIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V3H3v13h2"/></svg>';

const adjustable = new Set(['motion', 'camera', 'transition', 'video', 'cases', 'sites', 'libraries']);
const densityKey = () => 'laotan_atlas_density_' + state.kind;
const layouts = [...$('density').querySelectorAll('button')];

// 每个可切换的分类单独记忆，避免一处选了大图，其他标签也跟着放大。
function restoreLayout() {
  const fixed = !adjustable.has(state.kind);
  $('density').hidden = fixed;
  let value;
  if (!fixed) {
    try { value = localStorage.getItem(densityKey()); } catch { /* 禁用存储时使用缩略图。 */ }
  }
  state.manual = layouts.some(b => b.dataset.density === value) ? value : '';
}

function setLayout(value) {
  const selected = layouts.find(x => x.dataset.density === value);
  state.density = value;
  $('grid').className = 'grid ' + state.density;
  for (const b of layouts) b.setAttribute('aria-pressed', b === selected);
}

// 案例画面直达原帖。独立的详情入口仍可查看署名、许可和原帖提示词。
function caseCard(item) {
  const id = esc(item.id), name = esc(item.name);
  const link = '<a class="media" data-view="' + id + '" data-case="' + id + '" href="' + esc(item.url) +
    '" target="_blank" rel="noopener noreferrer" aria-label="打开原帖 ' + name + '">';
  if (state.density === 'thumb') {
    return `<article class="card case-card">
      ${link}<span class="hover-title">${name} ↗</span></a>
      <button class="case-info" data-view="${id}" aria-label="查看${name}详情">
        <span>详情</span><svg width="17" height="17" viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="9" cy="9" r="7.6" fill="#201913" fill-opacity=".65" stroke="currentColor"/>
          <path d="M9 8.3v4.3M9 5.3v.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        </svg>
      </button>
    </article>`;
  }
  if (state.density === 'fit') {
    return `<article class="card"><div class="tile">${link}</a>
      <button class="tile-name" data-view="${id}" title="${name}">${name}</button>
    </div></article>`;
  }
  return `<article class="card">${link}</a>
    <div class="card-body">
      <button class="name" title="${name}" data-view="${id}">${name}</button>
      <div class="bottom"><small>${esc(item.cat)}</small>
        ${item.prompt ? `<button class="copy" data-copy="${id}">${copyIcon}复制提示词</button>` :
          `<a class="copy" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">看原帖 ↗</a>`}
      </div>
    </div>
  </article>`;
}

function card(item) {
  if (item.kind === 'cases') return caseCard(item);
  const {id, name} = item;
  if (state.density === 'fit') {
    return `<article class="card">
      <button type="button" class="tile" data-view="${esc(id)}" title="${esc(name)}" aria-label="查看${esc(name)}详情">
        <span class="media${item.pan ? ' pan' : ''}"></span>
        <span class="tile-name">${esc(name)}</span>
      </button>
    </article>`;
  }
  if (state.density === 'thumb') {
    return `<article class="card">
      <button class="media${item.pan ? ' pan' : ''}" data-view="${esc(id)}" aria-label="查看${esc(name)}详情">
        <span class="hover-title">${esc(name)}</span>
      </button>
    </article>`;
  }
  const action = item.entry ? `<button class="copy" data-view="${esc(id)}">看手记 ↗</button>` : item.prompt
    ? `<button type="button" class="copy" data-copy="${esc(id)}">${copyIcon}复制提示词</button>`
    : `<a class="copy" href="${esc(item.url)}" target="_blank" rel="noopener">看原帖 ↗</a>`;
  const type = item.entry ? item.sum : item.cat;
  return `<article class="card">
    <button class="media${item.pan ? ' pan' : ''}" data-view="${esc(id)}" aria-label="查看${esc(name)}详情"></button>
    <div class="card-body">
      <button class="name" title="${esc(name)}" data-view="${esc(id)}">${esc(name)}</button>
      <div class="bottom"><small>${esc(type)}</small>${action}</div>
    </div>
  </article>`;
}

function renderControls() {
  for (const button of $('kindSeg').children) {
    button.setAttribute('aria-pressed', button.dataset.kind === state.kind);
  }
  // 由深链接进入后面的分类时，只横向移动标签栏，保留页面的阅读位置。
  const tabs = $('kindSeg');
  const active = tabs.querySelector('[aria-pressed=true]').getBoundingClientRect();
  const bounds = tabs.getBoundingClientRect();
  if (active.right > bounds.right) tabs.scrollLeft += active.right - bounds.right + 8;
  else if (active.left < bounds.left) tabs.scrollLeft -= bounds.left - active.left + 8;
  const category = $('category');
  const cats = new Map();
  if (state.kind !== 'all') {
    for (const item of db.groups[state.kind]) cats.set(item.cat, (cats.get(item.cat) || 0) + 1);
  }
  category.hidden = cats.size < 2;
  if (!cats.has(state.cat)) state.cat = '';
  category.replaceChildren(new Option('所有分类', ''), ...[...cats].map(([name, n]) => new Option(name + ' · ' + n, name)));
  category.value = state.cat;
  $('filterMode').value = state.filter;
}

const grid = $('grid');
const more = $('more');
let matches = [];
const continuation = new IntersectionObserver(entries => {
  if (entries.some(e => e.isIntersecting) && onPage.size < matches.length) appendBatch();
}, {rootMargin: '0px 0px 180px'});

function mount(media) {
  const item = onPage.get(media.closest('[data-view]').dataset.view);
  media.insertAdjacentHTML('afterbegin', preview(item, false, state.density === 'thumb'));
}

// 每次只追加一批。交叉观察器只注册新增格子，既有条目不重排、不重播。
function appendBatch(reset = false, restoreCount = 0) {
  continuation.disconnect();
  const start = onPage.size;
  const batch = matches.slice(start, Math.max(start + BATCH_SIZE, restoreCount));
  for (const item of batch) onPage.set(item.id, item);
  grid.insertAdjacentHTML('beforeend', batch.map(card).join(''));
  if (!matches.length) grid.innerHTML =
    '<div class="empty">没找到相符的素材。<button class="copy" id="reset">清空筛选，浏览全部</button></div>';
  const fresh = [];
  for (let i = start; i < grid.children.length; i++) fresh.push(grid.children[i]);
  fitGrid(grid, matches);
  watchPreviews(fresh, mount, reset);
  more.hidden = onPage.size >= matches.length;
  if (!more.hidden) continuation.observe(more);
}

function renderGrid(restoreCount) {
  // 浏览首屏不用全文索引，首次搜索或按许可筛选时再建。
  if ((state.q || state.filter === 'open_lic') && !db.indexed) {
    for (const item of db.groups.all) item.open = isOpen(item);
    prepareSearch(db.groups.all);
    db.indexed = true;
  }
  matches = search(db.groups[state.kind], state);
  const auto = matches.length > 0 && matches.length < 40;
  setLayout(state.manual || (auto ? 'fit' : 'thumb'));
  $('statTxt').textContent = (state.q ? '“' + state.q + '” 的搜索结果　' : '') + '共 ' + count(matches.length) + ' 条';
  $('statTxt').hidden = !state.q && !state.cat && state.filter === 'all';
  onPage.clear();
  grid.replaceChildren();
  appendBatch(true, restoreCount);
}

function updateTopButton() {
  $('backTop').hidden = scrollY < innerHeight * .8;
}

function restore() {
  const url = new URL(location.href);
  const params = url.searchParams;
  if (params.get('kind') === 'featured') {
    params.set('kind', 'all');
    history.replaceState(history.state, '', url);
  }
  state.q = (params.get('q') || '').trim();
  state.kind = Object.hasOwn(kinds, params.get('kind')) ? params.get('kind') : 'all';
  state.filter = [...$('filterMode').options].find(o => o.value === params.get('filter'))?.value || 'all';
  state.cat = categoryName(params.get('cat') || '', state.kind);
  input.value = state.q;
}

function focusWall() {
  $('results').scrollIntoView({behavior: 'instant', block: 'start'});
}

function render(restoreCount) {
  restoreLayout();
  renderControls();
  renderGrid(restoreCount);
  updateTopButton();
}

// 连续输入算一次检索。保存切换前的滚动位置，返回时恢复原来看到的格子。
function navigate(changes, replace = false) {
  clearTimeout(debounce);
  if (!replace) history.replaceState({y: scrollY, loaded: onPage.size}, '', location.href);
  Object.assign(state, {cat: ''}, changes);
  if (input.value.trim() !== state.q) input.value = state.q;
  const url = new URL(location.href);
  url.hash = '';
  url.search = '';
  if (!state.q || state.kind !== 'all') url.searchParams.set('kind', state.kind);
  if (state.q) url.searchParams.set('q', state.q);
  if (state.filter !== 'all') url.searchParams.set('filter', state.filter);
  if (state.cat) url.searchParams.set('cat', state.cat);
  history[replace || url.href === location.href ? 'replaceState' : 'pushState']({}, '', url);
  render();
  focusWall();
  editing = false;
}

function query(q, replace) {
  navigate({q, kind: 'all', filter: 'all'}, replace);
}

function inspect(item, trigger) {
  if (item.entry) openFolio(item.entry, item, trigger, state);
  else openDetail(item, state, trigger);
}

function listen() {
  history.scrollRestoration = 'manual';
  window.addEventListener('popstate', e => {
    clearTimeout(debounce);
    editing = false;
    if ($('modalBox').open) $('modalBox').close();
    restore();
    render(e.state?.loaded);
    if (Number.isFinite(e.state?.y)) scrollTo(0, e.state.y);
    else if (location.search || location.hash) focusWall();
    else scrollTo(0, 0);
  });
  input.addEventListener('input', e => {
    clearTimeout(debounce);
    if (!e.isComposing) debounce = setTimeout(() => {
      query(input.value.trim(), editing);
      editing = true;
    }, 220);
  });
  input.addEventListener('blur', () => { editing = false; });
  $('catalogForm').onsubmit = e => {
    e.preventDefault();
    query(input.value.trim(), editing);
    input.blur();
  };
  document.querySelector('.hero-ledger').onclick = e => {
    const a = e.target.closest('a');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const params = new URL(a.href).searchParams;
    navigate({kind: params.get('kind'), filter: params.get('filter') || 'all', q: ''});
  };
  $('kindSeg').onclick = e => {
    const button = e.target.closest('[data-kind]');
    if (button) navigate({kind: button.dataset.kind, q: '', filter: 'all'});
  };
  $('category').onchange = e => navigate({cat: e.target.value});
  $('filterMode').onchange = e => navigate({filter: e.target.value, cat: state.cat});
  $('density').onclick = e => {
    const value = e.target.closest('[data-density]')?.dataset.density;
    if (!value || value === state.manual || $('density').hidden) return;
    state.manual = value;
    try { localStorage.setItem(densityKey(), value); } catch { /* 禁用存储时只保留本次选择。 */ }
    // 在默认缩略图上明确点选，也要把选择带入该分类的下一次筛选。
    if (value !== state.density) renderGrid();
  };
  window.addEventListener('resize', () => fitGrid(grid, matches));
  window.addEventListener('scroll', updateTopButton, {passive: true});
  $('backTop').onclick = () => {
    scrollTo({top: 0, behavior: 'instant'});
    $('kindSeg').querySelector('[aria-pressed=true]').focus({preventScroll: true});
  };
  document.querySelector('main').addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    const {view, copy} = button.dataset;
    if (view) inspect(onPage.get(view) || db.byId.get(view), button);
    if (copy) {
      const item = onPage.get(copy);
      copyText(button, fill(promptFor(item, item.initialVariant), state.topic));
    }
    if (button.id === 'reset') query('');
  });
}

try {
  [db] = await Promise.all([loadWall(), sizesReady]);
  const {groups, prompts} = db;
  const totals = {Total: groups.all.length, Image: groups.image.length, Motion: groups.motion.length + groups.camera.length + groups.transition.length, Prompts: prompts};
  for (const [key, value] of Object.entries(totals)) $('stock' + key).textContent = count(value);
  $('kindSeg').innerHTML = Object.entries(kinds).map(([key, label]) =>
    `<button data-kind="${key}">${label}<span>${count(groups[key].length)}</span></button>`
  ).join('');
  restore();
  listen();
  render();
  const id = new URLSearchParams(location.search).get('item');
  const item = onPage.get(id) || db.byId.get(id);
  if (location.search || location.hash) focusWall();
  if (item) inspect(item, input);
} catch (err) {
  $('grid').textContent = '无法读取藏图录，请通过本地 HTTP 服务打开。' + err.message;
  console.error(err);
}
