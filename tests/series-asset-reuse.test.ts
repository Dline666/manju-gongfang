import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeEpisode, makeSeries } from '../src/domain/series';
import { makeShot, type Asset } from '../src/domain/types';
import { NEW_ASSET, planManualAssetImport, planStoryboardAssetImport, seriesAssetCandidates } from '../src/domain/seriesAssetReuse';
import { dropPlaceholderCharacters } from '../src/store/studio';
import { episodeSchema } from '../src/store/schema';
import { shotAttachments } from '../src/lib/shotAttachments';
import { speechLines } from '../src/features/episode/generation';

const asset = (id: string, name: string, patch: Partial<Asset> = {}): Asset => ({ id, name, kind: 'character', description: '', lock: '', ...patch });
const voice = asset('v1', '阿青音色', { kind: 'voice', voiceId: 'provider-qing', speed: 1.2 });
const qing = asset('c1', '阿青', { imageId: 'qing-green', lock: '青衣', voiceAssetId: voice.id });
const scene = asset('s1', '山门', { kind: 'scene', imageId: 'gate', sceneLayoutId: 'layout' });
const source = { ...makeEpisode(1), assets: [qing, voice, scene] };
const empty = makeEpisode(2);
const fixture = { ...makeSeries('山门'), episodes: [source, empty], sceneLayouts: [{ id: 'layout', name: '山门', text: '门内有石阶' }] };
const shot = { ...makeShot(1), assetIds: ['json-qing', 'json-gate'], subjects: ['json-qing'], sceneAssetId: 'json-gate',
  references: [{ assetId: 'json-qing', role: 'reference_image' as const }], dialogues: [{ id: 'd', speaker: '阿青', speakerId: 'json-qing', text: '走。' }] };
const input = { assets: [asset('json-qing', '阿青', { lock: '模型新描述' }), asset('json-gate', '山门', { kind: 'scene' })], shots: [shot], filledAssets: [] };

test('跨集按类型和全名匹配，换了 JSON ID 仍复用图、音色、布局和镜头引用', () => {
  const plan = planStoryboardAssetImport(fixture, empty, input, new Map());
  assert.deepEqual(plan.matches.map(match => match.status), ['reuse', 'reuse']);
  assert.equal(plan.assets[0].lock, '青衣');
  assert.equal(plan.assets[1].sceneLayoutId, 'layout');
  assert.equal(plan.assets[0].seriesSource?.episodeId, source.id);
  assert.deepEqual(plan.shots[0], shot);
  assert.deepEqual(shotAttachments(plan.assets, plan.shots[0]).attached.map(item => item.imageId), ['qing-green', 'gate']);
  assert.deepEqual(speechLines({ ...empty, assets: plan.assets }, plan.shots[0]), [{ text: '走。', voiceId: 'provider-qing', speed: 1.2 }]);
  assert.equal(planStoryboardAssetImport({ ...fixture, episodes: [empty] }, empty, input, new Map()).matches[0].status, 'new');
});

test('手选版本及其本集编辑可持久化，换图和重导入都不会覆盖；保留项 ID 冲突会重映射', () => {
  const extra = asset('extra', '师父');
  const libraryEpisode = { ...source, assets: [...source.assets, extra] };
  const series = { ...fixture, episodes: [libraryEpisode, empty] };
  const candidates = seriesAssetCandidates(series, empty.id);
  const picked = candidates.filter(item => item.asset === qing || item.asset === extra);
  const manual = planManualAssetImport(series, empty, picked);
  assert.equal(manual.added, 2);
  const loaded = dropPlaceholderCharacters(episodeSchema.parse({ ...empty, assets: manual.assets }));
  assert.equal(loaded.assets.length, 3, '无图无描述的手选人物也要在刷新后保留');
  const local = { ...loaded, assets: loaded.assets.map(item => item.name === qing.name ? { ...item, lock: '' } : item) };
  assert.equal(planManualAssetImport(series, local, picked).replaced.length, 0, '重复导入不会覆盖本集编辑');
  const localVoice = local.assets.find(item => item.kind === 'voice')!;
  const updated = { ...series, episodes: [{ ...source, assets: [{ ...qing, imageId: 'white' }, voice, scene] }, local] };
  const plan = planStoryboardAssetImport(updated, local, { ...input, assets: [...input.assets, asset(localVoice.id, '飞剑', { kind: 'prop' })] }, new Map());
  assert.equal(plan.matches[0].status, 'local');
  assert.equal(plan.assets[0].imageId, 'qing-green');
  assert.equal(plan.assets[0].lock, '');
  assert.notEqual(plan.assets[0].voiceAssetId, localVoice.id);
  assert.equal(plan.assets.find(item => item.id === plan.assets[0].voiceAssetId)?.voiceId, voice.voiceId);
  assert.ok(plan.assets.some(item => item.name === extra.name));
  assert.equal(plan.removed.length, 0);
});

test('候选同设定合为一个版本，不同造型或音色要确认；不把同名道具当角色', () => {
  const duplicate = { ...makeEpisode(3), assets: [{ ...qing, id: 'another-id', voiceAssetId: 'v3' }, { ...voice, id: 'v3' }] };
  const variant = { ...makeEpisode(4), assets: [{ ...qing, imageId: 'white' }, voice, asset('p', '阿青', { kind: 'prop' }), asset('form', '阿青 · 战损')] };
  const series = { ...fixture, episodes: [variant, duplicate, empty, source] };
  const match = planStoryboardAssetImport(series, empty, input, new Map()).matches[0];
  assert.equal(match.status, 'choose');
  assert.deepEqual(match.candidates.map(item => item.episode.number), [1, 4]);
  assert.equal(planStoryboardAssetImport(series, empty, input, new Map([['json-qing', match.candidates[1].key]])).assets[0].imageId, 'white');
  assert.equal(planStoryboardAssetImport(series, empty, input, new Map([['json-qing', NEW_ASSET]])).assets[0].imageId, undefined);
  assert.equal(planStoryboardAssetImport(series, empty, { ...input, filledAssets: ['json-gate'] }, new Map()).matches[1].status, 'choose');
});

test('批量复用重建本集参考关系；只导入变体时清除缺失来源', () => {
  const form = asset('form', '阿青 · 战损', { imageId: 'battle', referenceAssetId: qing.id });
  const libraryEpisode = { ...source, assets: [...source.assets, form] };
  const series = { ...fixture, episodes: [libraryEpisode, empty] };
  const library = seriesAssetCandidates(series, empty.id);
  const both = planManualAssetImport(series, empty, library.filter(item => item.asset === qing || item.asset === form));
  assert.equal(both.assets.find(item => item.name === form.name)?.referenceAssetId, both.assets.find(item => item.name === qing.name)?.id);
  const single = planManualAssetImport(series, empty, library.filter(item => item.asset === form));
  assert.equal(single.assets[0].referenceAssetId, '');
  assert.deepEqual(single.missingReferences, [form.name]);
});

test('同名台词使用本镜唯一同名资产；仍有歧义时不会随意配音', () => {
  const twin = { ...input.assets[0], id: 'twin' };
  const data = { ...input, assets: [input.assets[0], twin], shots: [shot, { ...shot, number: 2, assetIds: ['json-qing', 'twin'] }] };
  const plan = planStoryboardAssetImport({ ...fixture, episodes: [empty] }, empty, data, new Map());
  assert.equal(plan.shots[0].dialogues[0].speakerId, 'json-qing');
  assert.equal(plan.shots[1].dialogues[0].speakerId, '');
  assert.deepEqual(plan.ambiguousSpeakers, [2]);
  assert.throws(() => speechLines({ ...empty, assets: plan.assets }, plan.shots[1]), /匹配多个角色/);
});
