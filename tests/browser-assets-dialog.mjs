// 分镜资产卡片：真实导入 → 图片网格 → 详情 → 翻页 / 切分类；核对桌面和触屏布局。
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

const base = 'http://127.0.0.1:5173/';
const chain = ['阿青站在石阶下', '阿青望向山口', '断剑落在石阶上', '阿青捡起断剑', '阿青把剑递给老剑师'];
const shot = (number, assets) => ({
  number, scene: '山门', visual: '阿青站在山门前' + number, duration: 10, shotSize: '中景', movement: '固定', angle: '平视',
  start: chain[number - 1], action: '抬头看', end: chain[number], assets,
});
const storyboard = {
  title: '测试集',
  assets: [
    { assetId: 'c1', kind: 'character', name: '阿青', description: '十六岁少年，黑短发，青色布衣' },
    { assetId: 'c2', kind: 'character', name: '老剑师', description: '' },
    { assetId: 's1', kind: 'scene', name: '山门', description: '黑色石阶，薄雾' },
    { assetId: 'p1', kind: 'prop', name: '断剑', description: '红绳剑柄，斜断口' },
  ],
  shots: [
    shot(1, [{ assetId: 'c1', role: 'subject' }, { assetId: 's1', role: 'background' }]),
    shot(2, [{ assetId: 'p1', role: 'prop' }]),
    shot(3, [{ assetId: 'c2', role: 'subject' }]),
    shot(4, [{ assetId: 'c1', role: 'subject' }]),
  ],
};

async function importStoryboard(page) {
  await page.goto(`${base}#/library`);
  await page.getByRole('button', { name: '新建系列' }).first().click();
  await page.getByLabel('系列名称').fill('资产测试系列');
  await page.getByRole('button', { name: '创建并打开' }).click();
  await page.getByRole('button', { name: '进入分镜表' }).click();
  await page.getByRole('button', { name: '导入分镜 JSON' }).first().click();
  await page.getByLabel('分镜 JSON 正文').fill(JSON.stringify(storyboard));
  await expect(page.getByText(/校验通过/)).toBeVisible();
  await page.getByRole('button', { name: '确认导入' }).click();
}

const assetDialog = page => page.getByRole('dialog', { name: '角色 / 场景 / 道具设置' });
const category = (dialog, name) => dialog.getByRole('group', { name: '资产分类' }).getByRole('button', { name, exact: true });
const geometry = dialog => dialog.evaluate(el => {
  const grid = el.querySelector('.episode-asset-grid');
  const card = grid.querySelector('article');
  const art = card.querySelector('.episode-asset-art');
  const body = el.querySelector('.dialog-body');
  return { columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length, artRatio: art.clientWidth / card.clientWidth,
    artHeight: art.clientHeight, overflow: body.scrollWidth - body.clientWidth };
});

const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await importStoryboard(page);
  await page.getByRole('button', { name: '角色设置' }).click();
  const dialog = assetDialog(page);
  const cards = dialog.locator('.episode-asset-card');
  const qing = cards.filter({ has: page.getByRole('button', { name: '查看阿青图片' }) });
  await expect(category(dialog, '角色')).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(2);
  await expect(cards.locator('.asset-name')).toHaveText(['阿青', '老剑师']);
  await expect(cards.locator('.asset-name-cell .tag')).toHaveText(['已锁定', '未锁定']);
  await expect(qing).toContainText('第1镜、第4镜');
  await expect(qing).toContainText('未设置设定图');
  await expect(qing).not.toContainText('青色布衣');
  await expect(cards.locator('.asset-reference-drop')).toHaveCount(2);
  await expect(dialog.locator('table,textarea')).toHaveCount(0);
  const desktop = await geometry(dialog);
  assert.ok(desktop.columns >= 3 && desktop.artRatio > 0.85 && desktop.artHeight >= 150, `设定图应占卡片主区域：${JSON.stringify(desktop)}`);
  assert.ok(desktop.overflow <= 1, `桌面卡片不应横向溢出：${desktop.overflow}`);

  await qing.getByRole('button', { name: '查看阿青图片' }).click();
  const detail = dialog.locator('.media-detail');
  await expect(detail.locator('.asset-detail-empty')).toBeVisible();
  await expect(detail).toContainText('1 / 2');
  await expect(detail).toContainText('关联镜头：第1镜、第4镜');
  await expect(detail.getByLabel('完整图片提示词')).toHaveAttribute('readonly', '');
  await expect(detail.getByRole('textbox', { name: /^固定描述/ })).toHaveValue(/青色布衣/);
  const desktopDetail = await detail.locator('.lightbox').evaluate(el => {
    const [media, info] = [...el.children].map(item => item.getBoundingClientRect());
    return media.right <= info.left;
  });
  assert.equal(desktopDetail, true, '桌面详情大图应在左、设定在右');

  const tallPng = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 32; canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'teal'; ctx.fillRect(0, 0, 32, 96);
    return canvas.toDataURL().split(',')[1];
  });
  await detail.getByLabel('上传「阿青」设定图').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: Buffer.from(tallPng, 'base64') });
  await expect(detail.getByRole('img', { name: '阿青 设定图' })).toBeVisible();
  await detail.getByRole('textbox', { name: /^固定描述/ }).press('ArrowRight');
  await expect(detail).toContainText('1 / 2');
  await detail.getByRole('button', { name: '下一张' }).click();
  await expect(detail).toContainText('2 / 2');
  await detail.getByRole('button', { name: '返回列表' }).click();
  await expect(cards).toHaveCount(2);
  const image = qing.getByRole('img', { name: '阿青 设定图' });
  await expect(image).toHaveCSS('object-fit', 'contain');
  await expect.poll(() => image.evaluate(img => img.naturalHeight)).toBe(96);

  const rect = () => dialog.evaluate(el => [el.offsetWidth, el.offsetHeight]);
  const characterSize = await rect();
  await category(dialog, '场景').click();
  await expect(cards.locator('.asset-name')).toHaveText(['山门']);
  assert.deepEqual(await rect(), characterSize, '切分类不应改变弹窗尺寸');
  await cards.getByRole('button', { name: '查看山门详情' }).click();
  await expect(detail).toBeVisible();
  await category(dialog, '道具').click();
  await expect(detail).toHaveCount(0);
  await expect(cards.locator('.asset-name')).toHaveText(['断剑']);
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '场景设置' }).click();
  await expect(category(dialog, '场景')).toHaveAttribute('aria-pressed', 'true');
  assert.deepEqual(errors, []);

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  // 只带存档，不带本机图片文件：模拟带着已挂载参考图的作品在窄屏打开。
  const key = 'manju-studio-v1';
  const { saved, hash } = await page.evaluate(key => ({ saved: localStorage.getItem(key), hash: location.hash }), key);
  await phone.addInitScript(({ key, saved }) => {
    if (localStorage.getItem(key)) return;
    const state = JSON.parse(saved);
    const master = state.series[0].episodes[0].assets.find(asset => asset.id === 'c2');
    master.referenceAssetId = 'c1';
    localStorage.setItem(key, JSON.stringify(state));
  }, { key, saved });
  const mobile = await phone.newPage();
  await mobile.goto(`${base}${hash}`);
  await mobile.getByRole('button', { name: '角色设置' }).click();
  const mobileDialog = assetDialog(mobile);
  const mobileGeo = await geometry(mobileDialog);
  assert.ok(mobileGeo.columns < desktop.columns && mobileGeo.overflow <= 1, `窄屏应减少列数且不横溢：${JSON.stringify(mobileGeo)}`);
  await expect(mobileDialog.locator('.episode-asset-drag-hint')).toBeHidden();
  const master = mobileDialog.locator('.episode-asset-card').filter({ has: mobile.getByRole('button', { name: '查看老剑师图片' }) });
  await expect(master.getByText('参考图缺失')).toBeVisible();
  await master.getByRole('button', { name: '清除老剑师的参考图' }).tap();
  await expect(master.getByRole('button', { name: '清除老剑师的参考图' })).toHaveCount(0);
  await mobileDialog.getByRole('button', { name: '查看阿青详情' }).click();
  await expect(mobileDialog.locator('.asset-detail-empty')).toContainText('本机丢失');
  const stacked = await mobileDialog.locator('.lightbox').evaluate(el => {
    const [media, info] = [...el.children].map(item => item.getBoundingClientRect());
    return info.top >= media.bottom - 2;
  });
  assert.equal(stacked, true, '窄屏详情应单列堆叠');
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), '窄屏页面不应横向溢出');
  await phone.close();
  console.log('分镜资产卡片：分类、完整缩略图、详情、缺图及触屏通过');
} finally { await browser.close(); }
