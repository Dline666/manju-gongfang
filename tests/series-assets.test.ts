import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeEpisode, makeSeries } from '../src/domain/series';
import { makeShot, type Asset } from '../src/domain/types';
import { collectSeriesAssets, groupSeriesAssets } from '../src/features/projects/seriesAssets';

const asset = (id: string, name: string, fields: Partial<Asset> = {}): Asset => ({ id, name, kind: 'character', description: '', lock: '', ...fields });

test('按类型、ID 和全名汇总，独立导入碰撞的 ID 和同名异 ID 不合并', () => {
  const first = { ...makeEpisode(1), assets: [asset('c1', '阿青'), asset('c2', '阿青'), asset('c1', '阿青', { kind: 'prop' })] };
  const second = { ...makeEpisode(2), assets: [asset('c1', ' 阿青 '), asset('c3', '阿青'), asset('c1', '老剑师')] };
  const rows = collectSeriesAssets({ ...makeSeries('山门'), episodes: [second, first] });
  assert.deepEqual(rows.map(row => [row.kind, row.name, row.versions.map(version => version.episodeNumber)]), [
    ['character', '阿青', [1, 2]], ['character', '阿青', [1]], ['prop', '阿青', [1]],
    ['character', '阿青', [2]], ['character', '老剑师', [2]],
  ]);
  assert.equal(new Set(rows.map(row => row.key)).size, rows.length);
});

test('镜号留在各集，计入直接使用、首尾帧和说话人，同一镜头不重复', () => {
  const first = { ...makeEpisode(1), assets: [asset('c1', '阿青'), asset('c2', '老剑师')], shots: [
    { ...makeShot(4), dialogues: [{ id: 'line', speakerId: 'c1', text: '走吧' }] },
    { ...makeShot(2), assetIds: ['c1'], references: [{ assetId: 'c1', role: 'first_frame' as const }] },
  ] };
  const second = { ...makeEpisode(2), assets: [asset('c1', '阿青')], shots: [
    { ...makeShot(2), references: [{ assetId: 'c1', role: 'last_frame' as const }] },
  ] };
  const [qing, master] = collectSeriesAssets({ ...makeSeries('山门'), episodes: [second, first] });
  assert.deepEqual(qing.versions.map(version => [version.episodeId, version.shotNumbers]), [[first.id, [2, 4]], [second.id, [2]]]);
  assert.deepEqual(master.versions[0].shotNumbers, []);
});

test('封面选最早有图的一集，图片版本按 ID 去重且不回填其他集', () => {
  const episodes = [undefined, 'image-a', 'image-a', 'image-b'].map((imageId, index) => ({
    ...makeEpisode(index + 1), assets: [asset('c1', '阿青', { imageId, description: `描述${index + 1}` }), asset('c2', '老剑师')],
  })).reverse();
  const series = { ...makeSeries('山门'), episodes };
  const original = structuredClone(series);
  const [qing, master] = collectSeriesAssets(series);
  assert.equal(qing.cover.episodeNumber, 2);
  assert.equal(qing.imageVersionCount, 2);
  assert.deepEqual(qing.versions.map(version => [version.asset.imageId, version.asset.description]), [
    [undefined, '描述1'], ['image-a', '描述2'], ['image-a', '描述3'], ['image-b', '描述4'],
  ]);
  assert.equal(master.cover.episodeNumber, 1);
  assert.equal(master.imageVersionCount, 0);
  assert.deepEqual(series, original);
});

test('图库将跨集基础形态与变体放进同一角色，同时保留各个资产版本', () => {
  const first = { ...makeEpisode(1), assets: [asset('battle', '阿青·战损'), asset('night', '阿青・夜行'), asset('p1', '阿青', { kind: 'prop' }), asset('alone', '老剑师 · 夜行')],
    shots: [{ ...makeShot(1), assetIds: ['battle'] }] };
  const second = { ...makeEpisode(2), assets: [asset('base', '阿青'), asset('c2', '阿青 / 战损', { imageId: 'img' }), asset('c3', '阿青 · 战损')],
    shots: [{ ...makeShot(2), assetIds: ['c3'] }] };
  const assets = collectSeriesAssets({ ...makeSeries('山门'), episodes: [second, first] });
  const original = structuredClone(assets);
  const cards = groupSeriesAssets(assets);
  assert.deepEqual(cards.map(({ kind, name, forms }) => [kind, name, forms.map(form => form.label)]), [
    ['character', '阿青', ['基础形态', '战损', '夜行']], ['prop', '阿青', ['阿青']], ['character', '老剑师', ['夜行']],
  ]);
  const battle = cards[0].forms[1];
  assert.equal(battle.cover.asset.id, 'c2');
  assert.deepEqual(battle.versions.map(item => [item.episodeNumber, item.asset.id, item.shotNumbers]), [[1, 'battle', [1]], [2, 'c2', []], [2, 'c3', [2]]]);
  assert.deepEqual(assets, original);
});
