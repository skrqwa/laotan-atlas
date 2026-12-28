import { kinds, esc, fill, slot, placeholder, promptFor } from './catalog.js';
import { preview, showDetail } from './previews.js';

const box = document.getElementById('modalBox');
const pending = new WeakMap();
let opener;

function resetFeedback(button) {
  const old = pending.get(button);
  if (!old) return;
  clearTimeout(old.timer);
  button.innerHTML = old.html;
  button.classList.remove('copied');
  pending.delete(button);
}

async function writeClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch { /* 权限受限的浏览器可以尝试原生选区复制。 */ }
  }
  const last = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.className = 'copy-buffer';
  (box.open ? box : document.body).append(field);
  field.select();
  try { return document.execCommand('copy'); }
  catch { return false; }
  finally { field.remove(); last?.focus({preventScroll: true}); }
}

export async function copyText(button, text) {
  if (!text?.trim()) return;
  resetFeedback(button);
  const feedback = {html: button.innerHTML};
  pending.set(button, feedback);
  const ok = await writeClipboard(text);
  if (pending.get(button) !== feedback || !button.isConnected) return;
  button.classList.toggle('copied', ok);
  button.setAttribute('aria-live', 'polite');
  button.textContent = ok ? '已复制' : '复制失败';
  feedback.timer = setTimeout(() => resetFeedback(button), 2400);
}

function link(url, text) {
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;
}

function sources(item) {
  const parts = item.kind === 'cases'
    ? item.repo.split('、').map(repo => link('https://github.com/' + repo, repo))
    : [link(item.url, item.repo || item.by || '来源')];
  if (item.page && item.page !== item.url) parts.push(link(item.page, '模板页'));
  if (item.style_md) parts.push(link(item.style_md, '原始规范'));
  if (item.by && item.by !== item.repo) parts.push(esc(item.by.replace(' (' + item.url + ')', '')));
  return `<div class="sources">${parts.join('　')}<br>许可 · ${esc(item.lic || '未注明许可')}</div>`;
}

function topicField(state) {
  return `<label for="topicIn">你要做的内容</label>
    <input type="text" id="topicIn" value="${esc(state.topic)}" autocomplete="off" placeholder="比如，一家开在山里的咖啡店">`;
}

function bindTopic(state, updatePrompt) {
  const input = box.querySelector('#topicIn');
  if (!input) return;
  input.onfocus = () => {
    // 主题变短时，避免提示词少了一行导致弹窗和复制按钮跟着跳动。
    const content = box.querySelector('.detail-content');
    content.style.setProperty('--reading-height', content.clientHeight + 'px');
  };
  input.oninput = () => { state.topic = input.value; updatePrompt(); };
}

function present(id, init) {
  box.querySelector('#closeModal').onclick = () => box.close();
  box.showModal();
  init();
  showDetail(box);
  const url = new URL(location.href);
  url.searchParams.set('item', id);
  history.replaceState(history.state, '', url);
}

export function openDetail(item, state, trigger) {
  opener = trigger;
  const multi = item.variants?.length > 1;
  const isCase = item.kind === 'cases';
  const hasSlot = item.prompt.search(slot) >= 0;
  const label = isCase ? '原帖提示词' : '提示词';
  let variant = 0;
  box.innerHTML = `<div class="detail${item.kind === 'image' ? ' image-detail' : ''}">
    <header class="detail-head">
      <div>
        <small>${kinds[item.kind]}　/　${esc(item.cat)}</small>
        <h2 id="modalTitle">${esc(item.name)}</h2>
      </div>
      <button id="closeModal" autofocus aria-label="关闭详情" title="关闭（Esc）">×</button>
    </header>
    <div class="detail-content">
      <div class="visual">
        <div class="media">${preview(item, true)}</div>
        ${multi ? `<div class="variants">${item.variants.map((v, i) =>
          `<button data-variant="${i}">${esc(v.key)}</button>`).join('')}</div><p id="variantDesc"></p>` : ''}
        <p class="summary">${esc(item.sum)}</p>
        ${item.fit ? `<p class="fit">${esc(item.fit.replace(slot, '你要做的内容'))}</p>` : ''}
        ${sources(item)}
      </div>
      <div class="writing">
        ${item.prompt ? `
          ${hasSlot ? topicField(state) : ''}
          <h3>${label}</h3>
          <div class="prompt" id="promptText" tabindex="0" aria-label="${label}"></div>` :
          `<h3>关于这条案例</h3>
          <p>目录没有收录完整提示词，可以去原帖查看作者的说明。</p>
          ${item.excerpt ? `<details><summary>原帖节选</summary><p>${esc(item.excerpt)}</p></details>` : ''}`}
      </div>
    </div>
    <div class="detail-actions">
      ${item.prompt ? `${link(item.url, isCase ? '看原帖' : '查看来源')}
        <button id="modalCopy" class="primary" aria-live="polite">复制提示词</button>` :
        `<a class="primary" href="${esc(item.url)}" target="_blank" rel="noopener">看原帖</a>`}
    </div>
  </div>`;

  const copy = box.querySelector('#modalCopy');
  const output = box.querySelector('#promptText');
  const buttons = box.querySelectorAll('[data-variant]');
  function updatePrompt() {
    if (!copy) return;
    resetFeedback(copy);
    const raw = promptFor(item, variant);
    const marked = '<mark>' + esc(state.topic.trim() || placeholder) + '</mark>';
    output.innerHTML = raw.split(slot).map(esc).join(marked);
    const value = fill(raw, state.topic);
    copy.onclick = () => copyText(copy, value);
    const mark = output.querySelector('mark');
    if (mark) output.scrollTop = Math.max(0, mark.offsetTop - output.clientHeight / 3);
  }
  function select(i) {
    variant = i;
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', j === i));
    const current = item.variants[i];
    box.querySelector('#variantDesc').textContent = current.desc;
    const video = box.querySelector('video');
    if (video.getAttribute('src') !== current.video) {
      video.pause();
      video.parentElement.innerHTML = preview({...item, ...current}, true);
      showDetail(box);
    }
    updatePrompt();
  }
  buttons.forEach((b, i) => b.onclick = () => select(i));
  bindTopic(state, updatePrompt);
  present(item.id, () => {
    if (multi) select(item.initialVariant || 0);
    else updatePrompt();
  });
}

box.addEventListener('click', e => {
  if (e.target === box) box.close();
});
box.addEventListener('close', () => {
  showDetail(null);
  box.replaceChildren();
  opener?.focus({preventScroll: true});
  const url = new URL(location.href);
  url.searchParams.delete('item');
  history.replaceState(history.state, '', url);
});


// 藏品和素材共用同一个原生弹窗。完整手记、来源和指令只在打开时创建。
export function openFolio(entry, media, trigger, state) {
  opener = trigger;
  const links = entry.links || [];
  const direct = entry.url || links[0]?.url || './?item=' + encodeURIComponent(entry.sample);
  const sample = media.sample;
  const samplePage = sample?.page && sample.page !== sample.url ? '　' + link(sample.page, '模板页') : '';
  const info = sample ? `<br>样片　${link(sample.url, sample.name)}${samplePage} · ${esc(sample.repo)} · ${esc(sample.lic)}` : '';
  const origin = entry.via ? '　' + esc(entry.via.join('、')) : '';
  const more = links.filter(x => x.url !== direct).map(x => link(x.url, x.label)).join('　');
  const notice = entry.via && !sample ? '<br>原站内容归各权利人所有，使用前请查阅来源许可。' : '';
  box.innerHTML = `<div class="detail${media.kind === 'image' ? ' image-detail' : ''}">
    <header class="detail-head">
      <div><small>${kinds[media.kind]}　/　${esc(media.cat)}</small>
      <h2 id="modalTitle">${esc(entry.name)}</h2></div>
      <button id="closeModal" autofocus aria-label="关闭详情" title="关闭（Esc）">×</button>
    </header>
    <div class="detail-content">
      <div class="visual">
        <div class="media${entry.id === 'pexels-pixabay-videos' ? ' source-crop' : ''}">${preview(media, true)}</div>
        <p class="summary">${esc(entry.summary)}</p>
        <div class="sources">${esc(media.note)}<br>来源　${entry.url ? link(entry.url, entry.source) : esc(entry.source)}${origin}
          ${info}${notice}${more ? '<br>' + more : ''}<br><a href="./credits.html#${entry.via ? entry.id : 'methods'}">致谢与许可 ↗</a></div>
      </div>
      <div class="writing reading">
        <h3>手记</h3>
        ${entry.usage ? '<p>' + esc(entry.usage) + '</p>' : ''}
        ${entry.why ? '<p>' + esc(entry.why) + '</p>' : ''}
        ${entry.steps ? '<ul>' + entry.steps.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' : ''}
        ${entry.prompt.includes(placeholder) ? topicField(state) : ''}
        <h3>可复制指令</h3>
        <div id="promptText" class="prompt" tabindex="0">${esc(entry.prompt)}</div>
      </div>
    </div>
    <div class="detail-actions">
      ${link(direct, entry.url ? '直达' : links[0]?.label || '查看样片')}
      <button id="modalCopy" class="primary" aria-live="polite">复制指令</button>
    </div>
  </div>`;
  const copy = box.querySelector('#modalCopy');
  const output = box.querySelector('#promptText');
  function updateInstruction() {
    resetFeedback(copy);
    const topic = state.topic.trim() || placeholder;
    output.innerHTML = entry.prompt.split(placeholder).map(esc).join('<mark>' + esc(topic) + '</mark>');
    copy.onclick = () => copyText(copy, output.textContent);
  }
  bindTopic(state, updateInstruction);
  present(entry.id, updateInstruction);
}
