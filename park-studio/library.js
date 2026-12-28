import { loadWall } from "../assets/collection.js";
import { kinds, count, esc, isOpen, fill, promptFor } from './catalog.js';
import { preview, watchPreviews, sizesReady } from './previews.js';
import { prepareSearch, search } from './search.js';
import { openDetail, openFolio, copyText } from './detail.js';

const $ = id => document.getElementById(id);
const PAGE_SIZE = 80;
const state = {topic: ''};
const input = $('searchIn');
let debounce, editing = false;
let db;
let onPage = new Map();
const copyIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V3H3v13h2"/></svg>';

const densityKey = 'laotan_atlas_density';
const layouts = [...$('density').querySelectorAll('button')];

function setLayout(value) {
  const selected = layouts.find(x => x.dataset.density === value) || layouts[0];
  state.density = selected.dataset.density;
  $('grid').className = 'grid ' + state.density;
  for (const b of layouts) b.setAttribute('aria-pressed', b === selected);
}

function card(item) {
  const {id, name} = item;
  const media = preview(item, false, state.density === 'thumb');
  if (state.density === 'thumb') {
    return `<article class="card">
      <button class="media${item.pan ? ' pan' : ''}" data-view="${esc(id)}" aria-label="查看${esc(name)}详情">
        ${media}<span class="hover-title">${esc(name)}</span>
      </button>
    </article>`;
  }
  const action = item.entry ? `<button class="copy" data-view="${esc(id)}">看手记 ↗</button>` : item.prompt
    ? `<button type="button" class="copy" data-copy="${esc(id)}">${copyIcon}复制提示词</button>`
    : `<a class="copy" href="${esc(item.url)}" target="_blank" rel="noopener">看原帖 ↗</a>`;
  const type = item.entry ? item.sum : ['all', 'featured'].includes(state.kind) ? kinds[item.kind] : item.cat;
  return `<article class="card">
    <button class="media${item.pan ? ' pan' : ''}" data-view="${esc(id)}" aria-label="查看${esc(name)}详情">${media}</button>
    <div class="card-body">
      <button class="name" title="${esc(name)}" data-view="${esc(id)}">${esc(name)}</button>
      <div class="bottom"><small>${esc(type)}</small>${action}</div>
    </div>
  </article>`;
}

function guideCard({id, label, phrase}) {
  const item = db.byId.get(id);
  return `<article class="card example">
    <button class="media" data-view="${esc(id)}" aria-label="${esc(label)}，查看${esc(item.name)}详情">${preview(item)}</button>
    <div class="card-body">
      <div class="example-head">
        <button class="name" data-view="${esc(id)}">${esc(label)}</button>
        <button class="copy" data-phrase="${esc(phrase)}" title="复制这句话">${copyIcon}复制</button>
      </div>
      <p><span>跟 AI 可以这么说：</span>${esc(phrase)}</p>
    </div>
  </article>`;
}

function renderGuide() {
  const group = Object.hasOwn(db.words, state.q) && db.words[state.q];
  $('guide').hidden = !group;
  $('guide').innerHTML = group ? `<div class="guide-head">
    <h1 id="guideTitle">你说的<em>「${esc(state.q)}」</em>，可能是这几种</h1>
    <a href="#results">查看搜索结果 ↓</a>
  </div><div class="examples">${group.map(guideCard).join('')}</div>` : '';
  for (const a of $('wordList').children) {
    if (a.textContent === state.q) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  }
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
  category.hidden = ['featured', 'all'].includes(state.kind);
  if (!category.hidden) {
    const cats = new Map();
    for (const it of db.groups[state.kind]) cats.set(it.cat, (cats.get(it.cat) || 0) + 1);
    category.replaceChildren(new Option('所有分类', ''), ...[...cats].map(([name, n]) => new Option(name + ' · ' + n, name)));
    category.value = state.cat;
  }
  $('filterMode').value = state.filter;
}

function renderGrid() {
  // 浏览首屏不用全文索引，首次搜索或按许可筛选时再建。
  if ((state.q || state.filter === 'open_lic') && !db.indexed) {
    for (const item of db.searchable) item.open = isOpen(item);
    prepareSearch(db.searchable);
    db.indexed = true;
  }
  const scope = state.kind === 'all' && state.q ? db.searchable : db.groups[state.kind];
  const results = search(scope, state, db.words);
  const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  state.page = Math.min(pages - 1, state.page);
  const first = state.page * PAGE_SIZE;
  const current = results.slice(first, first + PAGE_SIZE);
  onPage = new Map(current.map(item => [item.id, item]));
  $('statTxt').textContent = (state.q ? '“' + state.q + '” 的搜索结果　' : '') + '共 ' + count(results.length) + ' 条';
  $('statTxt').hidden = !state.q && !state.cat && state.filter === 'all';
  if (state.kind === 'methods' && !state.q && state.filter === 'all' && !state.cat) {
    $('statTxt').hidden = false;
    $('statTxt').textContent = db.notes + ' 篇手记 · ' + (results.length - db.notes) + ' 份方法藏品';
  }
  $('grid').innerHTML = current.length ? current.map(card).join('') :
    '<div class="empty">没找到相符的素材。<button class="copy" id="reset">清空筛选，浏览全部</button></div>';
  $('pager').innerHTML = pages === 1 ? '' : `
    <button data-page="-1" ${!state.page ? 'disabled' : ''}>上一页</button>
    <span>第 ${state.page + 1} / ${pages} 页</span>
    <button data-page="1" ${state.page + 1 >= pages ? 'disabled' : ''}>下一页</button>`;
  watchPreviews();
}


function restore() {
  const params = new URLSearchParams(location.search);
  state.q = (params.get('q') || '').trim();
  state.kind = Object.hasOwn(kinds, params.get('kind')) ? params.get('kind') :
    state.q || params.get('filter') ? 'all' : 'featured';
  state.filter = [...$('filterMode').options].find(o => o.value === params.get('filter'))?.value || 'all';
  state.cat = params.get('cat') || '';
  state.page = Math.max(0, (parseInt(params.get('page'), 10) || 1) - 1);
  input.value = state.q;
}

function focusWall() {
  const anchor = state.q && !$('guide').hidden ? $('words') : $('results');
  anchor.scrollIntoView({behavior: 'instant', block: 'start'});
}

function render() {
  renderGuide();
  renderControls();
  renderGrid();
}

// 连续输入算一次检索。保存切换前的滚动位置，返回时恢复原来看到的格子。
function navigate(changes, replace = false) {
  clearTimeout(debounce);
  if (!replace) history.replaceState({y: scrollY}, '', location.href);
  Object.assign(state, {cat: '', page: 0}, changes);
  if (input.value.trim() !== state.q) input.value = state.q;
  const url = new URL(location.href);
  url.hash = '';
  url.search = '';
  if (!state.q || state.kind !== 'all') url.searchParams.set('kind', state.kind);
  if (state.q) url.searchParams.set('q', state.q);
  if (state.filter !== 'all') url.searchParams.set('filter', state.filter);
  if (state.cat) url.searchParams.set('cat', state.cat);
  if (state.page) url.searchParams.set('page', state.page + 1);
  history[replace || url.href === location.href ? 'replaceState' : 'pushState']({}, '', url);
  render();
  focusWall();
  editing = false;
}

function query(q, replace) {
  navigate({q, kind: q ? 'all' : 'featured', filter: 'all'}, replace);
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
    render();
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
  $('wordList').onclick = e => {
    const a = e.target.closest('a');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    query(a.textContent);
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
    if (!value || value === state.density) return;
    setLayout(value);
    try { localStorage.setItem(densityKey, value); } catch { /* 禁用存储时只保留本次选择。 */ }
    renderGrid();
  };
  $('pager').onclick = e => {
    if (!e.target.dataset.page) return;
    navigate({page: state.page + Number(e.target.dataset.page), cat: state.cat});
    $('grid').querySelector('button')?.focus({preventScroll: true});
  };
  document.querySelector('main').addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    const {view, copy, phrase} = button.dataset;
    if (view) inspect(onPage.get(view) || db.byId.get(view), button);
    if (copy) {
      const item = onPage.get(copy);
      copyText(button, fill(promptFor(item, item.initialVariant), state.topic));
    }
    if (phrase) copyText(button, phrase);
    if (button.id === 'reset') query('');
  });
}

try {
  [db] = await Promise.all([loadWall(), sizesReady]);
  const {groups, prompts, words} = db;
  const totals = {Total: groups.all.length, Image: groups.image.length, Motion: groups.motion.length, Prompts: prompts};
  for (const [key, value] of Object.entries(totals)) $('stock' + key).textContent = count(value);
  $('kindSeg').innerHTML = Object.entries(kinds).map(([key, label]) =>
    `<button data-kind="${key}">${label}<span>${count(groups[key].length)}</span></button>`
  ).join('');
  $('wordList').innerHTML = Object.keys(words).map(word =>
    `<a href="?q=${encodeURIComponent(word)}">${esc(word)}</a>`
  ).join('');
  let preferred;
  try { preferred = localStorage.getItem(densityKey); } catch { /* 默认使用缩略图。 */ }
  setLayout(preferred);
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
