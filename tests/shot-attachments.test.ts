// 垫图这条链路最容易静默坏掉：请求里一张图没发，界面照旧显示有资产，谁也不会报错。
// 所以这里把「顺序」和「缺图」两点用测试钉住。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shotAttachments, MAX_ATTACHMENTS, attachmentLine } from '../src/lib/shotAttachments';
import type { Asset, Shot } from '../src/domain/types';

function asset(id: string, kind: Asset['kind'], name: string, imageId?: string): Asset {
  return { id, kind, name, description: `${name}描述`, lock: `${name}固定短语`, ...(imageId ? { imageId } : {}) } as Asset;
}
function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    id: 's1', number: 1, duration: 9, visual: '画面', camera: '推', start: 'a', action: 'b', end: 'c',
    dialogues: [], assetIds: [], references: [], audioMode: 'original', ...overrides,
  } as Shot;
}

test('顺序固定：主体 → 其余角色 → 场景 → 道具，同组按挂载顺序', () => {
  const list = [asset('p1', 'prop', '青铜剑', 'img-p'), asset('s1', 'scene', '山门', 'img-s'), asset('c1', 'character', '阿青', 'img-c'), asset('c2', 'character', '老剑师', 'img-k')];
  // 挂载顺序故意打乱：结果必须按类型重排，而不是照着 assetIds 顺序发。
  const plan = shotAttachments(list, shot({ assetIds: ['p1', 's1', 'c1', 'c2'], subjects: ['c2'] }));
  assert.deepEqual(plan.attached.map(item => item.name), ['老剑师', '阿青', '山门', '青铜剑']);
  assert.deepEqual(plan.attached.map(item => item.order), [1, 2, 3, 4], '图N 要从 1 连续');
  assert.deepEqual(plan.attached.map(item => item.role), ['reference_image', 'reference_image', 'reference_image', 'reference_image']);
  assert.equal(plan.attached[0].subject, true, '被标为主体的那张要标出来');
});

test('没写 subjects 时，排序后的第一张就是主体', () => {
  const list = [asset('s1', 'scene', '山门', 'img-s'), asset('c1', 'character', '阿青', 'img-c')];
  const plan = shotAttachments(list, shot({ assetIds: ['s1', 'c1'] }));
  assert.deepEqual(plan.attached.map(item => item.name), ['阿青', '山门']);
  assert.equal(plan.attached[0].subject, true);
});

test('没有图的资产单列出来，不占图号，也不阻止其余附件发送', () => {
  const list = [asset('c1', 'character', '阿青', 'img-c'), asset('c2', 'character', '老剑师')];
  const plan = shotAttachments(list, shot({ assetIds: ['c1', 'c2'] }));
  assert.deepEqual(plan.attached.map(item => item.name), ['阿青']);
  assert.deepEqual(plan.missing.map(item => item.name), ['老剑师']);
  assert.equal(plan.attached[0].order, 1);
});

test('音色资产不出图，既不算附件也不算缺图', () => {
  const list = [asset('v1', 'voice', '男声'), asset('c1', 'character', '阿青', 'img-c')];
  const plan = shotAttachments(list, shot({ assetIds: ['v1', 'c1'] }));
  assert.deepEqual(plan.attached.map(item => item.name), ['阿青']);
  assert.deepEqual(plan.missing, []);
});

test('超过后端上限只发前九张，剩下的要点名报出来', () => {
  const list = Array.from({ length: MAX_ATTACHMENTS + 2 }, (_, index) => asset(`c${index}`, 'character', `角色${index}`, `img-${index}`));
  const plan = shotAttachments(list, shot({ assetIds: list.map(item => item.id) }));
  assert.equal(plan.attached.length, MAX_ATTACHMENTS);
  assert.deepEqual(plan.dropped, ['角色9', '角色10']);
});

test('重复挂载只算一次（assetIds 与 references 可能重叠）', () => {
  const list = [asset('c1', 'character', '阿青', 'img-c')];
  const plan = shotAttachments(list, shot({ assetIds: ['c1'], references: [{ assetId: 'c1', role: 'reference_image' }] as never }));
  assert.equal(plan.attached.length, 1);
});

test('附件行文与图号一致，主体多一句「以这张为准」', () => {
  const list = [asset('c1', 'character', '阿青', 'img-c'), asset('s1', 'scene', '山门', 'img-s')];
  const plan = shotAttachments(list, shot({ assetIds: ['c1', 's1'], subjects: ['c1'] }));
  assert.equal(attachmentLine(plan.attached[0]), '图1：参考图 · 阿青（本镜主体，脸型 / 发型 / 服装以此为准）');
  assert.equal(attachmentLine(plan.attached[1]), '图2：参考图 · 山门');
});