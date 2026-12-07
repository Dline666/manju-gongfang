// 验证跨集图库：固定深链、浏览与编辑状态分离、图片和镜号随来源集切换。
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

const base = 'http://127.0.0.1:5173/';
const storageKey = 'manju-studio-v1';
const date = '2026-12-01T00:00:00.000Z';
const asset = (id, name, kind, description, imageId) => ({ id, name, kind, description, imageId, lock: '' });
const episode = (id, number, assets, references = []) => ({
  id, number, title: `测试${number}`, name: `第${number}集`, theme: '', style: '', createdAt: date, updatedAt: date,
  revision: 0, skills: [], assets, source: 'import', storyboardReady: true, storyboardJson: '{}',
  shots: [{ id: `${id}-shot`, number: 2, duration: 5, visual: '', camera: '', start: '', action: '', end: '', dialogues: [],
    assetIds: [], references, audioMode: 'original' }],
});
const series = (id, name, episodes, updatedAt = date) => ({ id, name, episodes, updatedAt, createdAt: date, aspect: '9:16', resolution: '720p' });
const first = episode('a1', 1, [asset('c1', '阿青', 'character', '第一集青衣', 'qing-a'), asset('s1', '山门', 'scene', '薄雾'),
  asset('form-a', '阿青 · 战损', 'character', '第一集战损')], [{ assetId: 'c1', role: 'first_frame' }]);
const second = episode('a2', 2, [asset('c1', '阿青', 'character', '第二集白衣', 'qing-b'), asset('v1', '旁白', 'voice', '旁白音色'),
  asset('form-b', '阿青 / 战损', 'character', '第二集战损')], [{ assetId: 'c1', role: 'last_frame' }, { assetId: 'form-b', role: 'reference_image' }]);
const third = episode('a3', 3, [asset('c1', '阿青', 'character', '第三集没有出图')]);
const a = series('a', '雨夜山门', [first, second, third]);
const b = series('b', '断剑归门', [episode('b1', 1, [asset('p1', '断剑', 'prop', '红绳剑柄')])], '2026-12-02T00:00:00.000Z');

async function seed(context, series, activeSeriesId = null, activeEpisodeId = null) {
  await context.addInitScript(({ storageKey, series, activeSeriesId, activeEpisodeId }) => {
    if (localStorage.getItem(storageKey)) return;
    localStorage.setItem(storageKey, JSON.stringify({ version: 2, series, activeSeriesId, activeEpisodeId, settings: { speechModel: '' } }));
  }, { storageKey, series, activeSeriesId, activeEpisodeId });
}

const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await seed(desktop, [a, b], 'a', 'a1');
  const page = await desktop.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}#/library/a/a1`);
  await expect(page.locator('.episode-page')).toBeVisible();
  await page.evaluate(async () => {
    const { putMedia } = await import('/src/store/media.ts');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="96"><rect width="48" height="96" fill="teal"/></svg>';
    await putMedia(new Blob([svg], { type: 'image/svg+xml' }), 'qing-a');
    const key = 'manju-studio-v1';
    // 触发一次真实持久化前，显式保留 fixture 的当前集，供切系列后检查。
    const data = JSON.parse(localStorage.getItem(key));
    if (data.activeEpisodeId !== 'a1') throw new Error('测试存档未指向第一集');
  });

  await page.getByRole('button', { name: '系列资产', exact: true }).click();
  await expect(page).toHaveURL(/#\/assets\/a$/);
  await expect(page.getByLabel('浏览系列')).toHaveValue('a');
  const gallery = page.locator('.series-asset-gallery');
  const qing = gallery.getByRole('button', { name: '查看「阿青」资产' });
  await expect(gallery.locator('.asset-card')).toHaveCount(3);
  await expect(qing).toContainText('2 个形态');
  await expect(qing).toContainText('基础形态 · 第1集');
  await expect(gallery.getByRole('button', { name: /查看「阿青.*战损/ })).toHaveCount(0);
  await expect(qing.getByRole('img')).toHaveCSS('object-fit', 'contain');
  await expect.poll(() => qing.getByRole('img').evaluate(img => img.naturalWidth)).toBe(48);
  await expect(gallery.locator('.asset-card.is-voice img')).toHaveCount(0);
  await gallery.getByRole('button', { name: '道具', exact: true }).click();
  await expect(gallery.getByRole('heading', { name: '没有道具资产' })).toBeVisible();
  await gallery.getByRole('button', { name: '角色', exact: true }).click();
  await expect(gallery.locator('.asset-card')).toHaveCount(1);
  await qing.click();
  const detail = page.getByRole('dialog', { name: '阿青' });
  await expect(detail.getByLabel('来源集')).toHaveValue('a1');
  await expect(detail.getByRole('img')).toBeVisible();
  await expect(detail).toContainText('第一集青衣');
  await expect(detail).toContainText('第 2 镜');
  await detail.getByLabel('来源集').selectOption('a2');
  await expect(detail).toContainText('本机图片已丢失');
  await expect(detail).toContainText('第二集白衣');
  await expect(detail).toContainText('第 2 镜');
  await detail.getByLabel('来源集').selectOption('a3');
  await expect(detail).toContainText('未设置设定图');
  await expect(detail).toContainText('未被引用');
  await detail.getByLabel('形态', { exact: true }).selectOption({ label: '战损' });
  await expect(detail.getByLabel('来源集')).toHaveValue('a1');
  await expect(detail).toContainText('第一集战损');
  await expect(detail).toContainText('未被引用');
  await detail.getByLabel('来源集').selectOption('a2');
  await expect(detail).toContainText('第二集战损');
  await expect(detail).toContainText('第 2 镜');
  await detail.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(detail).toBeHidden();

  await page.getByLabel('浏览系列').selectOption('b');
  await expect(page).toHaveURL(/#\/assets\/b$/);
  await expect(gallery.getByRole('button', { name: '全部', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(gallery.getByRole('button', { name: '查看「断剑」资产' })).toBeVisible();
  const active = () => page.evaluate(key => {
    const saved = JSON.parse(localStorage.getItem(key));
    return [saved.activeSeriesId, saved.activeEpisodeId];
  }, storageKey);
  assert.deepEqual(await active(), ['a', 'a1']);
  await page.reload();
  await expect(page.getByLabel('浏览系列')).toHaveValue('b');
  await gallery.getByRole('button', { name: '查看「断剑」资产' }).click();
  await page.getByRole('button', { name: '打开该集' }).click();
  await expect(page).toHaveURL(/#\/library\/b\/b1$/);
  await expect.poll(active).toEqual(['b', 'b1']);
  await page.goBack();
  await expect(page.getByLabel('浏览系列')).toHaveValue('b');
  await page.goBack();
  await expect(page.getByLabel('浏览系列')).toHaveValue('a');
  await page.goForward();
  await expect(page.getByLabel('浏览系列')).toHaveValue('b');
  await page.goto(`${base}#/library/a`);
  await page.getByRole('tab', { name: '剧集资产' }).click();
  await expect(gallery.locator('.asset-card')).toHaveCount(3);
  await expect(qing).toContainText('2 个形态');
  await qing.click();
  await detail.getByLabel('形态', { exact: true }).selectOption({ label: '战损' });
  await expect(detail).toContainText('第一集战损');
  await detail.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.getByLabel('浏览系列')).toHaveCount(0);

  await page.goto(`${base}#/library/a/a1`);
  await page.getByRole('button', { name: '角色设置', exact: true }).click();
  await page.getByRole('button', { name: '为阿青新增形态', exact: true }).click();
  await page.goto(`${base}#/assets/a`);
  await expect(qing).toContainText('3 个形态');
  await expect(gallery.locator('.asset-card')).toHaveCount(3);
  await qing.click();
  await detail.getByLabel('形态', { exact: true }).selectOption({ label: '新形态' });
  await expect(detail).toContainText('第一集青衣');
  await expect(detail).toContainText('未被引用');

  await page.goto(`${base}#/assets/deleted`);
  await expect(page.getByRole('heading', { name: '找不到这个系列' })).toBeVisible();
  await page.getByLabel('浏览系列').selectOption('b');
  await expect(page).toHaveURL(/#\/assets\/b$/);
  assert.deepEqual(errors, []);
  await desktop.close();

  const fallback = await browser.newContext();
  await seed(fallback, [a, b]);
  const defaultPage = await fallback.newPage();
  await defaultPage.goto(`${base}#/assets`);
  await expect(defaultPage).toHaveURL(/#\/assets\/b$/);
  await fallback.close();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await seed(phone, [a]);
  const mobile = await phone.newPage();
  await mobile.goto(`${base}#/assets`);
  await expect(mobile).toHaveURL(/#\/assets\/a$/);
  await expect(mobile.locator('.series-assets-current')).toContainText('雨夜山门');
  await expect(mobile.getByLabel('浏览系列')).toHaveCount(0);
  await mobile.getByRole('button', { name: '查看「阿青」资产' }).click();
  await expect(mobile.getByRole('dialog', { name: '阿青' })).toBeVisible();
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), '手机图库不应横向溢出');
  await mobile.goto(`${base}#/assets/deleted`);
  await mobile.getByLabel('浏览系列').selectOption('a');
  await expect(mobile).toHaveURL(/#\/assets\/a$/);
  await phone.close();
  const reuse = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const voiced = { ...first, assets: [
    { ...first.assets[0], lock: '青衣', voiceAssetId: 'voice-qing' }, first.assets[1],
    { ...asset('voice-qing', '阿青音色', 'voice', ''), voiceId: 'qing-voice', speed: 1.2 },
    { ...asset('p1', '古剑', 'prop', '青铜'), lock: '青铜' },
  ] };
  const variant = { ...second, assets: [...second.assets, { ...asset('p1', '古剑', 'prop', '白玉'), lock: '白玉' }] };
  await seed(reuse, [{ ...a, episodes: [voiced, variant] }, b]);
  const working = await reuse.newPage();
  await working.goto(`${base}#/library/a/a1`);
  await expect(working.locator('.episode-page')).toBeVisible();
  await working.evaluate(async () => {
    const { putMedia } = await import('/src/store/media.ts');
    await putMedia(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="48" height="96"><rect width="48" height="96" fill="teal"/></svg>'], { type: 'image/svg+xml' }), 'qing-a');
  });
  await working.goto(`${base}#/library/a`);
  await working.getByRole('button', { name: '新增集数', exact: true }).click();
  await working.getByRole('dialog').getByLabel('集标题').fill('续集');
  await working.getByRole('dialog').getByRole('button', { name: '新增集数', exact: true }).click();
  await working.getByRole('button', { name: '从系列资产库导入', exact: true }).click();
  const sourcePicker = working.getByRole('dialog', { name: '从系列资产库导入', exact: true });
  await expect(sourcePicker.getByText('断剑', { exact: true })).toHaveCount(0);
  await sourcePicker.getByLabel('来源集').selectOption('a1');
  await sourcePicker.getByRole('checkbox', { name: '选择阿青（第1集）', exact: true }).check();
  await sourcePicker.getByRole('button', { name: '导入 1 项', exact: true }).click();
  await expect(sourcePicker).toBeHidden();
  await working.reload();
  await expect(working.getByRole('button', { name: '查看本集资产（2）' })).toBeVisible();
  const payload = {
    assets: [
      { assetId: 'new-qing', kind: 'character', name: '阿青', description: '模型新造型' },
      { assetId: 'new-gate', kind: 'scene', name: '山门', description: '模型新场景' },
      { assetId: 'new-sword', kind: 'prop', name: '古剑', description: '模型新道具' },
    ],
    shots: Array.from({ length: 4 }, (_, i) => ({ number: i + 1, shotSize: '近景', movement: '固定', angle: '平视', duration: 10,
      scene: '山门', sceneId: 'new-gate', visual: '阿青站在山门前', start: i === 0 ? '阿青立于阶前' : '剑尖指天', action: '阿青举剑', end: '剑尖指天',
      assets: [{ assetId: 'new-qing', role: 'subject' }, { assetId: 'new-sword', role: 'prop' }], dialogues: [{ speaker: '阿青', text: '走吧。' }] })),
  };
  const importDialog = working.getByRole('dialog', { name: '导入分镜 JSON' });
  const fillStoryboard = async () => {
    await working.getByRole('button', { name: /^导入分镜(?: JSON)?$/ }).first().click();
    await importDialog.getByLabel('分镜 JSON 正文').fill(JSON.stringify(payload));
  };
  await fillStoryboard();
  await expect(importDialog.getByText(/保留本集 1 项 · 复用系列 1 项 · 待选择 1 项/)).toBeVisible();
  await expect(importDialog.getByRole('button', { name: '确认导入', exact: true })).toBeDisabled();
  await importDialog.getByText('系列资产匹配', { exact: true }).click();
  await importDialog.getByLabel('选择「古剑」的版本').selectOption({ label: '第2集 测试2 · 古剑（p1）' });
  await importDialog.getByRole('button', { name: '确认导入', exact: true }).click();
  await expect(importDialog).toBeHidden();
  await expect(working.locator('.episode-table-panel .shot-table tbody tr')).toHaveCount(4);
  const readEpisode = () => working.evaluate(key => JSON.parse(localStorage.getItem(key)).series[0].episodes.find(item => item.number === 3), storageKey);
  const imported = await readEpisode();
  assert.equal(imported.assets.find(item => item.id === 'new-qing').imageId, 'qing-a');
  assert.equal(imported.assets.find(item => item.id === 'new-qing').lock, '青衣');
  assert.equal(imported.assets.find(item => item.id === 'new-gate').description, '薄雾');
  assert.equal(imported.assets.find(item => item.id === 'new-sword').lock, '白玉');
  assert.equal(imported.shots[0].dialogues[0].speakerId, 'new-qing');
  assert.equal(imported.assets.find(item => item.id === imported.assets[0].voiceAssetId)?.voiceId, 'qing-voice');

  await working.goto(`${base}#/library/a`);
  await working.getByRole('button', { name: '删除 第1集 测试1', exact: true }).click();
  await working.getByRole('dialog').getByRole('button', { name: '确认删除' }).click();
  await working.goto(`${base}#/library/a/${imported.id}`);
  await working.getByRole('button', { name: '角色设置', exact: true }).click();
  const localAssets = working.getByRole('dialog', { name: '角色 / 场景 / 道具设置' });
  await expect(localAssets.getByRole('img', { name: '阿青 设定图' })).toBeVisible();
  await localAssets.getByRole('button', { name: '从系列资产库导入', exact: true }).click();
  await expect(sourcePicker).toBeVisible();
  await sourcePicker.getByRole('button', { name: '取消', exact: true }).click();
  await expect(localAssets).toBeVisible();
  await localAssets.getByRole('button', { name: '关闭', exact: true }).last().click();
  await fillStoryboard();
  await expect(importDialog.getByText(/保留本集 3 项 · 复用系列 0 项 · 待选择 0 项/)).toBeVisible();
  await importDialog.getByRole('button', { name: '导入（会覆盖）', exact: true }).click();
  await importDialog.getByRole('button', { name: '确认覆盖并导入', exact: true }).click();
  await expect(importDialog).toBeHidden();
  assert.equal((await readEpisode()).assets.find(item => item.id === 'new-qing').imageId, 'qing-a');
  await reuse.close();
  console.log('系列图库、跨集手动导入、分镜自动匹配、版本选择与重新导入通过');
} finally { await browser.close(); }
