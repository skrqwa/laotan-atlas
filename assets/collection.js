import { esc } from '../park-studio/catalog.js';
import { preview, watchPreviews } from '../park-studio/previews.js';
import { openFolio } from '../park-studio/detail.js';

function material(entry, byId) {
  const name = entry.name;
  if (entry.sample) {
    const sample = byId.get(entry.sample);
    return { ...sample, sample, name, note: entry.sampleNote || (entry.via ? '项目样片' : '方法示例 · 素材库样片') };
  }
  if (entry.recording) {
    const base = './assets/wall/' + entry.id;
    return {name, preview: base + '.webp', video: base + '.mp4', note: '网页实录'};
  }
  return {name, preview: './assets/cards/' + entry.id + '.webp', pan: entry.pan, note: entry.pan ? '已有截图 · 缓慢上移' : '内容静帧'};
}

export async function showCollection(byId) {
  const response = await fetch(new URL('./collection.json', import.meta.url));
  if (!response.ok) throw new Error('无法读取精选藏品');
  const {groups, items, methods} = await response.json();
  const entries = [...items, ...methods];
  const media = new Map(entries.map(e => [e.id, material(e, byId)]));
  const grid = document.getElementById('folioGrid');
  const nav = document.getElementById('purpose');
  const search = document.getElementById('searchInput');
  const empty = document.getElementById('emptyCollection');
  let group = groups[0];
  document.getElementById('collectionCount').textContent = items.length + ' 份藏品 · ' + methods.length + ' 篇方法手记';
  nav.innerHTML = groups.map(g => `<button type="button">${esc(g)}</button>`).join('');

  function render() {
    const q = search.value.trim().toLowerCase();
    for (const btn of nav.children) btn.setAttribute('aria-pressed', btn.textContent === group);
    const shown = entries.filter(e => (group === groups[0] || e.group === group) &&
      [e.name, e.line, e.group, e.keywords].join(' ').toLowerCase().includes(q));
    empty.hidden = shown.length > 0;
    grid.innerHTML = shown.map(e => {
      const asset = media.get(e.id);
      return `<button class="${e.via ? 'folio-card' : 'method-card'}" data-entry="${esc(e.id)}">
        <span class="media${asset.pan ? ' pan' : ''}">${preview(asset, false, Boolean(asset.sample))}</span>
        <strong>${esc(e.name)}</strong><span class="line">${esc(e.line)}</span>
      </button>`;
    }).join('');
    watchPreviews();
  }

  nav.onclick = e => {
    const chosen = e.target.closest('button');
    if (!chosen) return;
    group = chosen.textContent;
    chosen.scrollIntoView({block: 'nearest', inline: 'nearest'});
    render();
  };
  empty.querySelector('button').onclick = () => {
    group = groups[0];
    search.value = '';
    render();
    search.focus();
  };
  search.oninput = render;
  grid.onclick = e => {
    const card = e.target.closest('[data-entry]');
    if (!card) return;
    const id = card.dataset.entry;
    openFolio(entries.find(x => x.id === id), media.get(id), card);
  };
  render();
}
