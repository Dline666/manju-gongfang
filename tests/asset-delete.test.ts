// 删除资产要把它在四处的引用一起收干净，撤销又必须只还原该还原的部分。
// store 在模块加载时就直接读 localStorage，Node 里没有，先垫一个再动态导入。
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeShot } from '../src/domain/types';

const memory = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => memory.clear(),
  key: (index: number) => [...memory.keys()][index] ?? null,
  get length() { return memory.size; },
} as Storage;

const { addEpisode, createSeries, deleteAsset, getStudio, restoreAssetDeletion, updateEpisode } = await import('../src/store/studio');

function seed() {
  const series = createSeries('删除测试');
  const episode = addEpisode(series.id)!;
  const base = { id: 'a-base', kind: 'character' as const, name: '阿青', description: '少年', lock: '少年' };
  const form = { id: 'a-form', kind: 'character' as const, name: '阿青 · 战损', description: '衣甲破损', lock: '衣甲破损', imageId: 'img-form' };
  const bystander = { id: 'a-other', kind: 'character' as const, name: '老剑师', description: '白发老者', lock: '白发老者', referenceAssetId: 'a-form' };
  const initial = makeShot(1);
  const shot = {
    ...initial,
    duration: 10,
    assetIds: ['a-base', 'a-form'],
    references: [{ assetId: 'a-form', role: 'reference_image' as const }],
    dialogues: [{ id: 'd1', speakerId: 'a-form', speaker: '', text: '我来。' }],
  };
  const other = { ...makeShot(2), duration: 10, assetIds: ['a-base'], references: [], dialogues: [] };
  updateEpisode(series.id, episode.id, current => ({ ...current, assets: [base, form, bystander], shots: [shot, other] }));
  return { seriesId: series.id, episodeId: episode.id };
}

function episodeNow(seriesId: string, episodeId: string) {
  const episode = getStudio().series.find(item => item.id === seriesId)!.episodes.find(item => item.id === episodeId)!;
  return { assets: episode.assets, shots: episode.shots };
}

test('删除形态：资产、镜头挂载、附件、说话人、别人的参考图一起收干净', () => {
  const ids = seed();
  const record = deleteAsset(ids.seriesId, ids.episodeId, 'a-form');
  assert.ok(record, '应该返回还原凭据');
  assert.equal(record!.imageId, 'img-form');
  const now = episodeNow(ids.seriesId, ids.episodeId);
  assert.deepEqual(now.assets.map(asset => asset.id), ['a-base', 'a-other'], '资产本身被移除');
  assert.deepEqual(now.shots[0].assetIds, ['a-base'], '镜头的挂载里不再有它');
  assert.deepEqual(now.shots[0].references, [], '附件顺序里不再有它');
  assert.equal(now.shots[0].dialogues.length, 1, '台词不能连带删掉');
  assert.equal(now.shots[0].dialogues[0].speakerId, '', '说话人置空，台词保留');
  assert.equal(now.assets[1].referenceAssetId, undefined, '指向它的参考图要回落，否则生成时才报来源已删除');
  assert.equal(record!.shots.length, 1, '只记录被改动的镜头');
  assert.deepEqual(record!.referrers, ['a-other']);
});

test('删除后相关镜头被标为待更新，没引用它的镜头不动', () => {
  const ids = seed();
  updateEpisode(ids.seriesId, ids.episodeId, current => ({
    ...current,
    shots: current.shots.map(shot => shot.number === 1 ? { ...shot, video: { url: 'blob:x', name: 'v.mp4', duration: 10 } } : shot),
  }));
  deleteAsset(ids.seriesId, ids.episodeId, 'a-form');
  const now = episodeNow(ids.seriesId, ids.episodeId);
  assert.equal(now.shots[0].stale, true, '引用被删资产的镜头要重做');
  assert.equal(now.shots[1].stale, undefined, '没引用它的镜头不该被牵连');
});

test('撤销：资产放回原位，四处的引用逐字还原', () => {
  const ids = seed();
  const before = JSON.stringify(episodeNow(ids.seriesId, ids.episodeId));
  const record = deleteAsset(ids.seriesId, ids.episodeId, 'a-form')!;
  restoreAssetDeletion(record);
  assert.equal(JSON.stringify(episodeNow(ids.seriesId, ids.episodeId).assets), JSON.stringify(JSON.parse(before).assets), '资产与顺序都要回去');
  const now = episodeNow(ids.seriesId, ids.episodeId);
  assert.deepEqual(now.shots[0].assetIds, ['a-base', 'a-form']);
  assert.deepEqual(now.shots[0].references, [{ assetId: 'a-form', role: 'reference_image' }]);
  assert.equal(now.shots[0].dialogues[0].speakerId, 'a-form', '说话人要还原');
  assert.equal(now.assets.find(asset => asset.id === 'a-other')!.referenceAssetId, 'a-form');
});

test('撤销不会回滚这期间的其他改动', () => {
  const ids = seed();
  const record = deleteAsset(ids.seriesId, ids.episodeId, 'a-form')!;
  // 删完之后用户又改了另一镜的画面描述
  updateEpisode(ids.seriesId, ids.episodeId, current => ({
    ...current, shots: current.shots.map(shot => shot.number === 2 ? { ...shot, visual: '后来改的画面' } : shot),
  }));
  restoreAssetDeletion(record);
  const now = episodeNow(ids.seriesId, ids.episodeId);
  assert.equal(now.shots[1].visual, '后来改的画面', '整集回滚会把这段改动抹掉，那是更难发现的事故');
  assert.ok(now.assets.some(asset => asset.id === 'a-form'), '资产还是要回来');
});

test('撤两次不会出现两份资产', () => {
  const ids = seed();
  const record = deleteAsset(ids.seriesId, ids.episodeId, 'a-form')!;
  restoreAssetDeletion(record);
  restoreAssetDeletion(record);
  const ids2 = episodeNow(ids.seriesId, ids.episodeId).assets.map(asset => asset.id);
  assert.equal(ids2.filter(id => id === 'a-form').length, 1);
});