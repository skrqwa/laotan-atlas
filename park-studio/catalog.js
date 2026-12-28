// 页面共用同一份目录和复制口径。资源相对本模块寻址，兼容 Pages 子目录。
const file = path => new URL(path, import.meta.url).href;
const repoUrl = name => name ? 'https://github.com/' + name : '';
const count = n => n.toLocaleString('zh-CN');
export { count };
export const kinds = {
  all: '全部', image: '图片风格', motion: '动效', camera: '运镜', transition: '转场',
  video: '视频模板', cases: '视频案例', sites: '设计网站', libraries: '动效库',
  tools: '视频工具', assets: '素材', methods: '教程'
};

// 仅归并来源里的同义分类。先按原字段分区，再统一给筛选器显示的中文。
const categoryNames = new Map([
  ['数据', '数据动画'], ['数据与指标', '数据动画'], ['文字与字卡', '文字排版'],
  ['转场与剪辑', '转场'], ['虚拟镜头', '运镜与空间'],
  ['MG 动画风格', '动态图形风格'], ['音乐 MV', '音乐短片'],
  ['3D黏土毛毡与纸雕', '三维黏土毛毡与纸雕'], ['3D 与交互', '三维与交互']
]);
export function categoryName(value, kind) {
  if (kind === 'camera' && value === '动效与运镜') return '运镜与空间';
  return categoryNames.get(value) || value;
}
const styleKinds = new Map([['虚拟镜头', 'camera'], ['转场与剪辑', 'transition']]);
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
    cat: categoryName(x.cat || x.use || x.group), fit: x.fit || x.how, url: x.url || repoUrl(x.repo),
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
    id: 'card-' + x.name, kind: ['camera', 'transition'].includes(x.category) ? x.category : 'motion',
    cat: categoryName(source.categories[x.category]?.zh || x.category),
    name: x.zh, en: x.name, sum: x.summary, fit: (x.use || x.intention)?.replace('素材库/', '图库/'),
    repo: 'Vincentwei1021/video-shotcraft', url: source.source_url, lic: 'Apache-2.0',
    preview: variants[0].preview, video: variants[0].video, variants,
    prompt: '围绕「{script}」制作一段「' + x.zh + '」动效。\n' + x.summary +
      '\n时长：' + x.duration + '\n节奏：' + x.energy + '\n适用：' + x.use.replace('素材库/', '图库/')
  };
}

export function promptFor(item, variant = 0) {
  const v = item.variants?.[variant];
  if (!v || item.variants.length === 1) return item.prompt;
  return item.prompt + '\n本次选用 ' + v.key + '：' + v.desc;
}

// 部分原帖以账号作占位标题，墙面改用对应原帖所描述的作品，原始作者仍放在详情中。
const caseNames = {
  '2108716642540691517': '雾中的金门大桥',
  '2108709764817408244': '可交互的相机镜头',
  '2108550549532483865': '拆开涡扇发动机',
  '2107985027254378670': '三维心脏模型',
  '2106447666519384517': '一镜走过未来三十年',
  '2105833401127157886': '果冻骰子',
  '2110391303842488804': '随鼓点变化的品牌字效',
  '2104905279515320796': '产品发布短片',
  '2105231699407986785': '代码编辑工具宣传片'
};

function videoCase(x) {
  const title = x.title || x.en;
  const prefix = title.split('：', 1)[0].toLowerCase();
  const signed = title.includes('：') && [x.author, x.author_name].some(a => a?.toLowerCase() === prefix);
  const name = caseNames[x.id] || (signed ? title.slice(title.indexOf('：') + 1) : title).replace('广告素材库动效实验', '广告画面动效实验');
  // partial 和 brief 含发帖感想、工具名等，保留节选供查阅，不当成提示词。
  const original = x.prompt_kind === 'original' && cleanPrompt(x.prompt);
  return {
    id: x.id, kind: 'cases', cat: categoryName(x.cat), name, originalName: title, en: x.en, sum: x.sum || x.sum_en,
    url: x.post, preview: x.cover, coverHd: x.coverHd, repo: x.via.join('、'), lic: '外链案例（无统一授权）',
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
  const [images, styles, scenes, templates, cases, picks] = await Promise.all(
    ['image-styles', 'motion-styles', 'motions', 'make', 'video-cases', 'picks'].map(read)
  );
  const rank = new Map(picks.priority.map((id, i) => [id, i]));
  // 保留原分类全部内容，简图教学示例靠后，检索命中时仍可直达。
  const order = item => rank.get(item.id) ?? (item.repo === 'gongnyang/awesome-ai-motion' ? 2000 : 1000);
  const sorted = arr => arr.sort((a, b) => order(a) - order(b));
  const image = sorted(images.map(x => local(x, 'image', 'styles')));
  const motion = sorted([...styles.map(x => local(x, styleKinds.get(x.cat) || 'motion', 'motion-styles')), ...scenes.cards.map(x => motionCard(x, scenes))]);
  const video = sorted(templates.map(x => local(x, 'video', 'make-previews')));
  const examples = sorted(cases.map(videoCase));
  const items = [...image, ...motion, ...video, ...examples];
  const byId = new Map(items.map(item => [item.id, item]));
  for (const [id, percent] of Object.entries(picks.focusY)) {
    if (byId.has(id)) byId.get(id).focusY = percent;
  }
  return {items, byId, order: picks.order.map(id => byId.get(id)), firstByKind: picks.firstByKind};
}
