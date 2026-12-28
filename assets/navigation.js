// 在首屏绘制前应用两页共用的主题。导航相对站点子目录跳转。
(() => {
  const header = document.currentScript.parentElement;
  const key = 'laotan_atlas_theme_v2';
  const root = document.documentElement;
  header.innerHTML = `
    <div class="topbar-inner">
      <a class="brand" href="./">
        <span class="seal" aria-hidden="true">坛</span>
        <span><span class="brand-name">老坛藏图录</span>
          <span class="brand-en">Oriental Minimalism · Visual Atlas</span>
        </span>
      </a>
      <form class="search-pill" role="search" id="catalogForm" action="./">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <circle cx="11" cy="11" r="7.5"/><path d="m17 17 4 4"/>
        </svg>
        <input id="searchIn" type="search" name="q" aria-label="全站搜索" placeholder="搜画风、运镜、网站或工具，试试「高级感」" autocomplete="off" enterkeyhint="search">
        <span class="search-kbd">/</span>
      </form>
      <nav class="site-nav" aria-label="创作工具">
        <a href="https://skrqwa.github.io/video-style-kit-community/" target="_blank" rel="noopener noreferrer">动效工作台<span aria-hidden="true"> ↗</span></a>
      </nav>
      <button id="themeToggle" type="button" title="切换栀白宣纸 / 墨韵奔月">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>
        </svg>
        <span id="themeLabel"></span>
      </button>
    </div>`;

  function apply(theme) {
    root.dataset.theme = theme === 'ink' ? 'ink' : 'xuan';
    const label = root.dataset.theme === 'ink' ? '栀白宣纸' : '墨韵奔月';
    document.getElementById('themeLabel').textContent = label;
    document.getElementById('themeToggle').setAttribute('aria-label', '切换到' + label);
  }
  function restore() {
    try { apply(localStorage.getItem(key)); } catch { apply('xuan'); }
  }
  restore();
  document.getElementById('themeToggle').onclick = () => {
    apply(root.dataset.theme === 'xuan' ? 'ink' : 'xuan');
    try { localStorage.setItem(key, root.dataset.theme); } catch { /* 禁用本地存储时仍能切换。 */ }
  };
  window.addEventListener('storage', restore);
  window.addEventListener('pageshow', restore);
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.target.matches('input, textarea, [contenteditable]')) return;
    e.preventDefault();
    document.getElementById('searchIn').focus();
  });
})();
