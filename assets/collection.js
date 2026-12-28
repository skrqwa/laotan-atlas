import { categoryName, kinds, loadCatalog } from '../park-studio/catalog.js';

function resource(entry, originals, kind = entry.kind) {
  const sample = originals.get(entry.sample);
  const dir = entry.recording ? 'wall' : 'cards';
  const base = new URL(`./${dir}/${entry.id}`, import.meta.url).href;
  const note = sample ? entry.sampleNote || (entry.via ? '项目样片' : '方法示例 · 站内样片') :
    entry.recording ? '网页实录' : entry.pan ? '已有截图 · 缓慢上移' : '内容静帧';
  return {
    id: entry.id, name: entry.name, cat: categoryName(entry.group, kind), kind,
    entry, sample, note, pan: entry.pan, sum: entry.line, use: [entry.keywords, entry.summary, entry.usage].join(' '),
    video: sample?.video || (entry.recording ? base + '.mp4' : ''),
    preview: sample?.preview || base + '.webp', prompt: ''
  };
}

const movingFirst = (a, b) => Number(!!b.video) - Number(!!a.video);

// 网站分散到每行，避免原本两套目录在同一页上仍各排一段。
function interleave(images, sites) {
  const result = [];
  let next = 0;
  for (const item of images) {
    result.push(item);
    if (next < sites.length && result.length % 4 === 1) result.push(sites[next++]);
  }
  return result.concat(sites.slice(next));
}

export async function loadWall() {
  const [db, data] = await Promise.all([
    loadCatalog(), fetch(new URL('./collection.json', import.meta.url)).then(r => r.json())
  ]);
  const entries = [
    ...data.items.map(entry => resource(entry, db.byId)),
    ...data.methods.map(entry => resource(entry, db.byId, 'methods'))
  ];
  const groups = Object.fromEntries(Object.keys(kinds).map(key => [key, []]));
  const byId = new Map();
  // 每个 ID 只进入一个实体分类。全部只改变浏览次序，复用同一份记录。
  for (const item of [...db.items, ...entries]) {
    if (byId.has(item.id) || !groups[item.kind] || item.kind === 'all') {
      throw new Error('条目重复或分类无效：' + item.id);
    }
    byId.set(item.id, item);
    groups[item.kind].push(item);
  }
  // 图片先展示原图，三个站点资料接在图片之后。
  for (const [key, group] of Object.entries(groups)) {
    if (key !== 'image') group.sort(movingFirst);
  }
  // 只调整运镜和转场各自的队列，不影响总览、搜索和其他分类。
  for (const [key, ids] of Object.entries(db.firstByKind)) {
    const rank = new Map(ids.map((id, i) => [id, i]));
    groups[key].sort((a, b) => (rank.get(a.id) ?? ids.length) - (rank.get(b.id) ?? ids.length));
  }
  const opening = db.order.sort(movingFirst);
  const extra = groups.video.filter(e => !opening.includes(e)).slice(0, 16);
  const websites = entries.filter(e => e.entry.recording && ['sites', 'libraries', 'image'].includes(e.kind)).slice(0, 16);
  const first = interleave([...opening, ...extra], websites);
  groups.all = [...new Set([...first, ...byId.values()])].sort(movingFirst);
  return {groups, byId, prompts: groups.all.filter(item => item.prompt).length};
}
