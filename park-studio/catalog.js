// 首页与素材库共用同一份目录和复制口径。资源相对本模块寻址，兼容 Pages 子目录。
const file = path => new URL(path, import.meta.url).href;
const repoUrl = name => name ? 'https://github.com/' + name : '';
const count = n => n.toLocaleString('zh-CN');
export { count };
export const kinds = { featured: '精选', image: '图片风格', motion: '动效与运镜', video: '视频模板', cases: '视频案例', all: '全部' };
export const placeholder = '【换成你的内容】';
export const slot = /\{(?:script|topic)\}/gi;
export const fill = (text, topic) => text.replace(slot, () => topic.trim() || placeholder);
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
export const isOpen = item => /MIT|Apache|CC0|CC BY/i.test(item.lic);

function cleanPrompt(text) {
  return (text || '').replace(/^[\s\u200b]*(?:full prompt\s*[:：])?/i, '')
    .replace(/\s*full prompt\s*[:：]\s*$/i, '').trim();
}

function local(x, kind, dir) {
  const base = file('static/' + dir + '/' + encodeURIComponent(x.id));
  // 上游用 FE-013 这类内部编号指代风格，AI 认不出，换成风格名
  const prompt = cleanPrompt(x.prompt).replace(/^风格\s*[:：]\s*[A-Z]{1,4}-?\d+/, () => '风格：' + x.name);
  return {
    ...x, kind, preview: base + '.webp', video: kind === 'image' ? '' : base + '.mp4',
    cat: x.cat || x.use || x.group, fit: x.fit || x.how, url: x.url || repoUrl(x.repo),
    prompt: x.style_md && prompt ? prompt + '\n\n原始规范：' + x.style_md : prompt
  };
}

function motionCard(x, source) {
  const variants = x.styles.map(s => ({
    key: s.key, desc: s.description || x.summary,
    video: file('static/motion/' + encodeURIComponent(s.file)),
    preview: file('static/motion/poster/' + encodeURIComponent(s.poster || x.name) + '.jpg')
  }));
  return {
    id: 'card-' + x.name, kind: 'motion', cat: source.categories[x.category]?.zh || x.category,
    name: x.zh, en: x.name, sum: x.summary, fit: x.use || x.intention,
    repo: 'Vincentwei1021/video-shotcraft', url: source.source_url, lic: 'Apache-2.0',
    preview: variants[0].preview, video: variants[0].video, variants,
    prompt: '围绕「{script}」制作一段「' + x.zh + '」动效。\n' + x.summary +
      '\n时长：' + x.duration + '\n节奏：' + x.energy + '\n适用：' + x.use
  };
}

export function promptFor(item, variant = 0) {
  const v = item.variants?.[variant];
  if (!v || item.variants.length === 1) return item.prompt;
  return item.prompt + '\n本次选用 ' + v.key + '：' + v.desc;
}

function videoCase(x) {
  // partial 和 brief 含发帖感想、工具名等，保留节选供查阅，不当成提示词。
  const original = x.prompt_kind === 'original' && cleanPrompt(x.prompt);
  return {
    id: x.id, kind: 'cases', cat: x.cat, name: x.title || x.en, en: x.en, sum: x.sum || x.sum_en,
    url: x.post, preview: x.cover, repo: x.via.join('、'), lic: '外链案例（无统一授权）',
    author: x.author, by: [x.author_name || x.author, x.model, x.secs && x.secs + 's'].filter(Boolean).join(' · '),
    excerpt: original ? '' : x.prompt,
    prompt: original ? original.replace('{Paper/Link/Screenshot, Optional}', '可附论文、链接或截图')
      .replace('{Zero-basis public / Some basis, Optional}', '可选零基础或有一定基础的观众') : ''
  };
}

async function read(name) {
  const response = await fetch(file('catalog/' + name + '.json'));
  if (!response.ok) throw new Error('无法读取目录 ' + name);
  return response.json();
}

export async function loadCatalog() {
  const [images, styles, scenes, templates, cases, picks, words] = await Promise.all(
    ['image-styles', 'motion-styles', 'motions', 'make', 'video-cases', 'picks', 'vague-words'].map(read)
  );
  const rank = new Map(picks.priority.map((id, i) => [id, i]));
  // 保留原分类全部内容，简图教学示例靠后，检索命中时仍可直达。
  const order = item => rank.get(item.id) ?? (item.repo === 'gongnyang/awesome-ai-motion' ? 2000 : 1000);
  const sorted = arr => arr.sort((a, b) => order(a) - order(b));
  const image = sorted(images.map(x => local(x, 'image', 'styles')));
  const motion = sorted([...styles.map(x => local(x, 'motion', 'motion-styles')), ...scenes.cards.map(x => motionCard(x, scenes))]);
  const video = sorted(templates.map(x => local(x, 'video', 'make-previews')));
  const examples = sorted(cases.map(videoCase));
  const items = [...image, ...motion, ...video, ...examples];
  const byId = new Map(items.map(item => [item.id, item]));
  for (const [id, percent] of Object.entries(picks.focusY)) {
    if (byId.has(id)) byId.get(id).focusY = percent;
  }
  const featured = picks.featured.map(id => byId.get(id));
  const all = [...new Set([...featured, ...items])];
  return {
    groups: {featured, image, motion, video, cases: examples, all}, byId, words,
    strip: picks.strip.map(id => byId.get(id)), prompts: all.filter(item => item.prompt).length
  };
}
