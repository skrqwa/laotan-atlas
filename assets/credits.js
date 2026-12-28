import { esc, kinds, count, loadCatalog } from '../park-studio/catalog.js';

const link = (url, label) => url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>` : esc(label);
const repo = name => link('https://github.com/' + name, name);

function resource(entry) {
  const links = (entry.links || []).map(x => link(x.url, x.label));
  if (entry.sample) links.push(link('./?item=' + encodeURIComponent(entry.sample), entry.sampleNote || '样片与署名'));
  return `<article id="${esc(entry.id)}">
    <strong>${esc(entry.name)}</strong>
    <div>${[link(entry.url, entry.source), ...links].join('　')}</div>
    ${entry.via ? '<small>' + esc(entry.via.join('、')) + '</small>' : ''}
  </article>`;
}

function credit(item) {
  const links = [];
  if (item.kind === 'cases') {
    links.push(link(item.url, '原帖'), link(item.preview, '原封面'), ...item.repo.split('、').map(repo));
    if (item.coverHd) links.push(link(item.coverHd[0], '大图封面'));
  } else {
    links.push(link(item.url, item.repo || '来源'));
    if (item.page && item.page !== item.url) links.push(link(item.page, '模板页'));
    if (item.style_md) links.push(link(item.style_md, '原始规范'));
    if (item.download) links.push(link(item.download, '原模板文件'));
    for (const [label, url] of item.refs || []) links.push(link(url, label));
  }
  const by = [item.by, item.author].filter(Boolean);
  return `<article>
    <strong>${esc(item.originalName || item.name)}</strong>
    ${by.length ? '<div>' + esc([...new Set(by)].join(' · ')) + '</div>' : ''}
    <div>${links.join('　')}</div>
    <small>${esc(item.lic || '未注明许可')}</small>
  </article>`;
}

async function display() {
  const [data, {items}] = await Promise.all([
    fetch(new URL('./collection.json', import.meta.url)).then(r => r.json()), loadCatalog()
  ]);
  document.querySelector('#names').innerHTML = data.sources.map(s =>
    `<div><strong>${esc(s.name)}</strong><span>${esc(s.note)}</span></div>`).join('');
  document.querySelector('#resources').innerHTML = data.items.map(resource).join('');
  document.querySelector('#reading').innerHTML = data.methods.map(resource).join('');
  document.querySelector('#archive').innerHTML = data.sourceNotes.map(n =>
    `<article><strong>${esc(n.name)}</strong><div>${esc(n.core)}</div><small>${esc(n.note)}</small></article>`).join('');
  // 只在首次展开时建立逐条链接，避免首屏生成数千个节点。
  for (const key of ['image', 'motion', 'camera', 'transition', 'video', 'cases']) {
    const group = items.filter(item => item.kind === key);
    const details = document.createElement('details');
    details.innerHTML = `<summary>${kinds[key]}　<small>${count(group.length)} 条</small></summary>`;
    details.addEventListener('toggle', () => {
      if (!details.open || details.querySelector('.sources')) return;
      const list = document.createElement('div');
      list.className = 'sources';
      list.innerHTML = group.map(credit).join('');
      details.append(list);
    });
    document.querySelector('#catalogLinks').append(details);
  }
  const id = location.hash.slice(1);
  document.getElementById(id)?.scrollIntoView({behavior: 'instant'});
}

display().catch(() => { document.querySelector('#creditError').hidden = false; });
