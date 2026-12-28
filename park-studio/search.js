// 每组左侧是观众常说的词，右侧是目录里能找到的具体视觉或动作。只展开完整词，避免误中短字。
export const synonyms = {
  '高级感': ['极简', '留白', '水墨', '黑金', '金属', '玻璃', '网格排版', '瑞士', '孔版', '毛毡', '胶片'],
  '精美': ['工笔', '铜版', '精细', '微缩', '纸雕', '手工', '玻璃窗', '淡彩', '细线', '线描'],
  '大气': ['壮阔', '群山', '山脉', '云海', '远景', '黑金', '黑底金线', '长卷', '史诗', '巨浪', '山水', '山河', '雪山', '敦煌', '神话', '高山', '峡谷', '星系', '宇宙', '星空', '海浪', '航拍', '恢弘'],
  '科技感': ['科幻', '赛博', 'hud', '全息', '粒子', '蓝图', '线框', '电路', '仪表', '终端', '点云', '玻璃'],
  '有质感': ['木刻', '金属', '铬', '粗纸', '立体', '厚涂', '纸纹', '颗粒', '毛线', '针织', '纹理'],
  '温暖': ['温馨', '柔和', '暖光', '暖色', '阳光', '绘本', '水彩', '灯影', '蜡笔', '彩铅'],
  '可爱': ['黏土', '粘土', '萌', '圆滚', '玩偶', '毛毡', '卡通', '动物', '积木', '像素小人'],
  '国风': ['水墨', '宣纸', '中式', '国潮', '工笔', '剪纸', '皮影', '山水', '古风', '岭南', '书法'],
  '推镜头': ['推镜', '推近', '慢推', '急推', '推进细节', '无限推进', '镜头推进', 'zoom in', 'dolly in', 'push-in'],
  '拉镜头': ['拉镜', '拉远', '后拉', '镜头拉出', 'zoom out', 'dolly out', 'pull-back', 'pull back'],
  '环绕': ['环拍', '环绕镜头', '绕拍', '公转', '绕轨', 'orbit', '绕页面', '子弹时间'],
  '转场': ['切镜', '过渡', '擦除', '叠化', '交叉淡化', 'transition', 'wipe', '匹配剪辑'],
  '赛博朋克': ['赛博', 'cyberpunk', '霓虹', '科幻仪表', '全息', '合成波', 'synthwave'],
  '扁平': ['扁平化', 'flat', '平涂', '矢量动画', '包豪斯', '几何色块'],
  '毛玻璃': ['磨砂玻璃', '玻璃拟态', '弥散渐变玻璃', '玻璃节点', '玻璃胶囊', 'glassmorphism', 'frosted glass'],
  '极简': ['简约', '简洁', '留白', '瑞士', '一笔画', '黑白线条', 'minimalist', 'minimalism'],
  '复古': ['怀旧', '旧照片', '旧报', '胶片', '默片', '像素', '旧纸', '半调', '孔版', 'vhs', 'vintage', 'retro'],
  'ppt': ['powerpoint', '幻灯片', '演示文稿', '演示文档', 'slides', 'keynote', '发布会舞台', '动态海报', '多屏商务', '汇报', '空间演示'],
  '运镜': ['镜头运动', '虚拟镜头', '跟拍', '运镜', '视差', '环绕镜头', 'camera moves'],
  '一镜到底': ['长镜头', '连续镜头', 'one shot', 'one take', 'no cuts'],
  '动效': ['动画', 'motion graphics', 'mg 动画', 'animation'],
  '视频模板': ['做视频模板', '视频模版', '模板', '样片'],
  '3d': ['三维', '立体空间', '立体模型', '等轴', '三维建模'],
  '网页': ['网站', 'web page', 'website', 'landing page', '网页设计'],
  '滚动': ['滚屏', '滚动控制', '视差', 'scroll'],
  '排版': ['字体', '文字', '标题', 'typo', '字距', '版式'],
  '电影感': ['电影', '运镜', '宽银幕', '胶片', 'cinematic'],
  '手绘': ['速写', '水彩', '涂鸦', '手账', '线描', '蜡笔'],
  '像素风': ['像素', 'pixel art', '8-bit', '16-bit']
};

const normalize = text => text.normalize('NFKC').toLowerCase().trim();
const expansion = new Map();
for (const [word, group] of Object.entries(synonyms)) {
  expansion.set(normalize(word), group.map(normalize));
}

export function prepareSearch(items) {
  for (const it of items) {
    it.title = normalize([it.name, it.en?.includes('@') ? '' : it.en, it.cat].join(' '));
    it.keywords = normalize([it.sum, it.fit, it.group, it.id, it.use,
      ...(it.variants || []).map(v => v.key + ' ' + v.desc)].join(' '));
  }
}

export function search(items, state, words) {
  const query = normalize(state.q);
  const terms = expansion.get(query) || [];
  const matches = new Set(Object.hasOwn(words, state.q) ? words[state.q].map(x => x.id) : []);
  // 单搜“大气”时只取审美含义，完整的科普题名仍按原文查找。
  const literal = query === '大气' ? s => /大气(?!环流|层|压|污染|科学)/.test(s) : s => s.includes(query);
  const results = [];
  for (const it of items) {
    if (state.cat && it.cat !== state.cat) continue;
    if (state.filter === 'video_only' && !it.video) continue;
    if (state.filter === 'prompt_only' && !it.prompt) continue;
    if (state.filter === 'open_lic' && !it.open) continue;
    let score = 0;
    if (query) {
      // 六张选法已在上方展示，下方先给出更多选择。
      if (matches.has(it.id)) score = .5;
      else if (literal(it.title)) score = 4;
      else if (terms.some(term => it.title.includes(term))) score = 3;
      else if (literal(it.keywords)) score = 2;
      else if (terms.some(term => it.keywords.includes(term))) score = 1;
      else continue;
    }
    let item = it;
    if (query && it.variants?.length > 1) {
      // 例如搜索“拉镜头”，从组合里的后拉样片开始播放，复制时也选择同一个变体。
      const index = it.variants.findIndex(v => [query, ...terms].some(term =>
        normalize(v.key + ' ' + v.desc).includes(term)));
      if (index >= 0) {
        const {video, preview} = it.variants[index];
        item = {...it, initialVariant: index, video, preview};
        const camera = /运镜|镜头/.test(it.cat);
        score = Math.max(score, camera ? 3.5 : 2);
      }
    }
    if (query && it.kind === 'cases') score -= 1.5;
    results.push({ it: item, score });
  }
  return results.sort((a, b) => b.score - a.score).map(row => row.it);
}
