import { loadCatalog, esc, count } from '../park-studio/catalog.js';
import { preview, watchPreviews } from '../park-studio/previews.js';

const reel = document.getElementById('reel');
try {
  const { groups, prompts, strip, words, byId } = await loadCatalog();
  const totals = { Total: groups.all.length, Image: groups.image.length, Motion: groups.motion.length, Prompts: prompts };
  for (const [key, value] of Object.entries(totals)) {
    document.getElementById('stock' + key).textContent = count(value);
  }
  document.getElementById('wordList').innerHTML = Object.keys(words).map(word =>
    `<a href="./park-studio/?q=${encodeURIComponent(word)}">${esc(word)}</a>`
  ).join('');

  // 相同的两段首尾相连。第二段可点击，但不额外占用键盘遍历顺序。
  const row = clone => strip.map(item =>
    `<a class="media" href="./park-studio/?item=${encodeURIComponent(item.id)}" aria-label="${esc(item.name)}" ${clone ? 'tabindex="-1"' : ''}>${preview(item)}</a>`
  ).join('');
  reel.innerHTML = `<div class="reel-track"><div class="reel-strip">${row(false)}</div>
    <div class="reel-strip" aria-hidden="true">${row(true)}</div></div>`;
  watchPreviews();
  import('./collection.js').then(m => m.showCollection(byId)).catch(() => {
    document.getElementById('folioGrid').textContent = '藏品载入失败，请刷新重试。';
  });
} catch {
  reel.textContent = '素材目录未能加载，请通过本地 HTTP 服务打开网站后刷新。';
}
