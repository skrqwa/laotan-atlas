import { loadCatalog, kinds, count, esc, isOpen, fill, promptFor } from './catalog.js';
import { preview, watchPreviews } from './previews.js';
import { prepareSearch, search } from './search.js';
import { openDetail, copyText } from './detail.js';

const $ = id => document.getElementById(id);
const PAGE_SIZE = 72;
const params = new URLSearchParams(location.search);
const state = {
  kind: Object.hasOwn(kinds, params.get('kind')) ? params.get('kind') : (params.get('q') || params.get('filter') ? 'all' : 'featured'),
  q: (params.get('q') || '').trim(),
  filter: [...$('filterMode').options].find(x => x.value === params.get('filter'))?.value || 'all',
  topic: '', cat: '', page: 0
};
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
  const media = preview(item, false, state.density !== 'large');
  if (state.density === 'thumb') {
    return `<article class="card">
      <button class="media" data-view="${esc(id)}" aria-label="查看${esc(name)}详情">
        ${media}<span class="hover-title">${esc(name)}</span>
      </button>
    </article>`;
  }
  const action = item.prompt
    ? `<button type="button" class="copy" data-copy="${esc(id)}">${copyIcon}复制提示词</button>`
    : `<a class="copy" href="${esc(item.url)}" target="_blank" rel="noopener">看原帖 ↗</a>`;
  const type = ['all', 'featured'].includes(state.kind) ? kinds[item.kind] : item.cat;
  return `<article class="card">
    <button class="media" data-view="${esc(id)}" aria-label="查看${esc(name)}详情">${media}</button>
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
  $('heading').hidden = Boolean(group);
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
  const results = search(db.groups[state.kind], state, db.words);
  const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  state.page = Math.min(pages - 1, state.page);
  const first = state.page * PAGE_SIZE;
  const current = results.slice(first, first + PAGE_SIZE);
  onPage = new Map(current.map(item => [item.id, item]));
  $('statTxt').textContent = (state.q ? '“' + state.q + '” 的搜索结果　' : '') + '共 ' + count(results.length) + ' 条';
  $('statTxt').hidden = !state.q && !state.cat && state.filter === 'all';
  $('grid').innerHTML = current.length ? current.map(card).join('') :
    '<div class="empty">没找到相符的素材。<button class="copy" id="reset">清空筛选，浏览全部</button></div>';
  $('pager').innerHTML = pages === 1 ? '' : `
    <button data-page="-1" ${!state.page ? 'disabled' : ''}>上一页</button>
    <span>第 ${state.page + 1} / ${pages} 页</span>
    <button data-page="1" ${state.page + 1 >= pages ? 'disabled' : ''}>下一页</button>`;
  watchPreviews();
}

function render({guide = true, position = ''} = {}) {
  if (guide) renderGuide();
  renderControls();
  renderGrid();
  const url = new URL(location.href);
  for (const key of ['kind', 'q', 'filter']) {
    if (state[key] && !(key === 'filter' && state.filter === 'all')) url.searchParams.set(key, state[key]);
    else url.searchParams.delete(key);
  }
  if (position) url.hash = '';
  history.replaceState(null, '', url);
  if (position === 'top') scrollTo(0, 0);
  if (position === 'results') $('results').scrollIntoView({behavior: 'instant'});
}

function runQuery(value) {
  state.q = value.trim();
  state.kind = state.q ? 'all' : 'featured';
  state.cat = '';
  state.page = 0;
  state.filter = 'all';
  render({position: 'top'});
}

function listen() {
  let timer;
  const input = $('searchIn');
  input.addEventListener('input', event => {
    clearTimeout(timer);
    if (!event.isComposing) timer = setTimeout(() => runQuery(input.value), 160);
  });
  $('catalogForm').onsubmit = e => {
    e.preventDefault();
    clearTimeout(timer);
    runQuery(input.value);
    input.blur();
  };
  $('wordList').onclick = e => {
    const link = e.target.closest('a');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    clearTimeout(timer);
    input.value = link.textContent;
    runQuery(input.value);
  };
  $('kindSeg').onclick = e => {
    const button = e.target.closest('[data-kind]');
    if (!button) return;
    clearTimeout(timer);
    state.kind = button.dataset.kind;
    state.cat = '';
    state.page = 0;
    const reset = state.kind === 'featured';
    if (reset) {
      state.q = input.value = '';
      state.filter = 'all';
    }
    render({guide: reset, position: reset ? 'top' : ''});
  };
  $('category').onchange = e => {
    state.cat = e.target.value;
    state.page = 0;
    render({guide: false});
  };
  $('filterMode').onchange = e => {
    state.filter = e.target.value;
    state.page = 0;
    render({guide: false});
  };
  $('density').onclick = e => {
    const value = e.target.closest('[data-density]')?.dataset.density;
    if (!value || value === state.density) return;
    setLayout(value);
    try { localStorage.setItem(densityKey, value); } catch { /* 禁用存储时本页继续生效。 */ }
    renderGrid();
  };
  $('pager').onclick = e => {
    if (!e.target.dataset.page) return;
    state.page += Number(e.target.dataset.page);
    render({guide: false, position: 'results'});
    $('grid').querySelector('button')?.focus({preventScroll: true});
  };
  document.querySelector('main').addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    const {view, copy, phrase} = button.dataset;
    if (view) openDetail(onPage.get(view) || db.byId.get(view), state, button);
    if (copy) {
      const item = onPage.get(copy);
      copyText(button, fill(promptFor(item, item.initialVariant), state.topic));
    }
    if (phrase) copyText(button, phrase);
    if (button.id === 'reset') {
      input.value = state.q = state.cat = '';
      state.kind = state.filter = 'all';
      render({position: 'top'});
    }
  });
}

try {
  db = await loadCatalog();
  for (const item of db.groups.all) item.open = isOpen(item);
  prepareSearch(db.groups.all);
  $('overview').textContent = count(db.groups.all.length) + ' 条素材 · ' + count(db.prompts) + ' 条可复制提示词';
  $('kindSeg').innerHTML = Object.entries(kinds).map(([key, label]) =>
    `<button data-kind="${key}">${label} <span>${count(db.groups[key].length)}</span></button>`
  ).join('');
  $('wordList').innerHTML = Object.keys(db.words).map(word =>
    `<a href="?q=${encodeURIComponent(word)}">${esc(word)}</a>`
  ).join('');
  $('searchIn').value = state.q;
  let preferred;
  try { preferred = localStorage.getItem(densityKey); } catch { /* 使用默认的缩略图墙。 */ }
  setLayout(preferred);
  listen();
  render();
  const item = onPage.get(params.get('item')) || db.byId.get(params.get('item'));
  if (item) openDetail(item, state, $('searchIn'));
} catch (err) {
  $('grid').textContent = '无法打开素材目录，请使用本地 HTTP 服务。' + err.message;
}
