import { loadCatalog } from '../park-studio/catalog.js';

const destinations = {
  '逛灵感': 'sites', '网页交互': 'sites', '配色字体': 'sites', '画风': 'sites',
  '动效与运镜': 'motion', '做视频的工具': 'tools', '声音和素材': 'tools', '方法': 'methods'
};

function resource(entry, originals) {
  const sample = originals.get(entry.sample);
  const dir = entry.recording ? 'wall' : 'cards';
  const base = new URL(`./${dir}/${entry.id}`, import.meta.url).href;
  const note = sample ? entry.sampleNote || (entry.via ? '项目样片' : '方法示例 · 站内样片') :
    entry.recording ? '网页实录' : entry.pan ? '已有截图 · 缓慢上移' : '内容静帧';
  return {
    id: entry.id, name: entry.name, cat: entry.group, kind: destinations[entry.group],
    entry, sample, note, pan: entry.pan, sum: entry.line, use: [entry.keywords, entry.summary, entry.usage].join(' '),
    video: sample?.video || (entry.recording ? base + '.mp4' : ''),
    preview: sample?.preview || base + '.webp', prompt: ''
  };
}

const unique = rows => [...new Map(rows.map(x => [x.id, x])).values()];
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
  const items = data.items.map(e => resource(e, db.byId));
  const notes = data.methods.map(e => resource(e, db.byId));
  const groups = db.groups;
  const section = key => items.filter(e => e.kind === key);
  // 原 50 份藏品计入总数，18 篇额外手记可单独浏览，也能全站检索。
  const all = unique([...groups.all, ...items]);
  const featured = new Set(groups.featured.map(e => e.id));
  const extra = groups.video.filter(e => !featured.has(e.id)).slice(0, 16);
  const web = section('sites').filter(e => e.video && !e.sample).slice(0, 16);
  groups.featured = interleave([...groups.featured, ...extra], web).sort(movingFirst);
  groups.sites = section('sites').sort(movingFirst);
  groups.tools = section('tools').sort(movingFirst);
  groups.methods = [...notes, ...section('methods')];
  // 该项目与单条教程有时共用同一段官方样片，错开放到不同屏。
  groups.motion = [...groups.motion.slice(0, 80), ...section('motion'), ...groups.motion.slice(80)].sort(movingFirst);
  groups.all = unique([...groups.featured, ...all]).sort(movingFirst);
  const searchable = unique([...groups.all, ...notes]);
  return {groups, words: db.words, searchable, prompts: db.prompts, notes: notes.length,
    byId: new Map(searchable.map(x => [x.id, x]))};
}
