// 形态删除：确认框写清代价 → 删除 → 8 秒内可撤销；撤销回图还在，不撤销图才真删。
// 图片删除延后是关键：撤销回来却发现图没了，比不能撤销更糟。
import { chromium } from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CHAIN = ['s1', 's2', 's3', 's4', 's5'];
const shot = n => ({ number: n, scene: '山门', visual: 'V' + n, duration: 10, shotSize: '中景', movement: '固定', angle: '平视', start: CHAIN[n - 1], action: 'a', end: CHAIN[n], assets: [{ assetId: 'c1', role: 'subject' }] });
const storyboard = {
  assets: [
    { assetId: 'c1', kind: 'character', name: '阿青', description: '少年，黑短发' },
    { assetId: 'c2', kind: 'character', name: '老剑师', description: '白发老者' },
  ],
  shots: [shot(1), shot(2), shot(3), shot(4)],
};

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => errors.push(e.message));

  await page.goto('http://127.0.0.1:5173/#/library');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '新建系列' }).first().click();
  await page.locator('.studio-dialog input').first().fill('删除形态');
  await page.getByRole('button', { name: '创建并打开' }).click();
  await page.waitForTimeout(1200);
  const ids = await page.evaluate(() => {
    const series = JSON.parse(localStorage.getItem('manju-studio-v1')).series[0];
    return `${series.id}/${series.episodes[0].id}`;
  });
  await page.goto(`http://127.0.0.1:5173/#/library/${ids}`);
  await page.getByRole('button', { name: /导入分镜/ }).first().click();
  await page.getByLabel('分镜 JSON 正文').fill(JSON.stringify(storyboard));
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: '确认导入' }).click();
  await page.waitForTimeout(1400);
  await page.getByRole('button', { name: '角色设置' }).click();
  await page.waitForTimeout(800);

  const rowsBefore = await page.locator('.episode-asset-grid .episode-asset-card').count();
  const baseDeleteButtons = await page.getByRole('button', { name: '删除「阿青」' }).count();

  // 新增一个形态，并给它传一张图（要验证「撤销后图还在」）
  await page.getByRole('button', { name: '为阿青新增形态' }).click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: /^查看阿青 · 新形态图片$/ }).click();
  await page.waitForTimeout(600);
  await page.setInputFiles('.lightbox-info input[type=file]', { name: 'form.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: '返回列表' }).click();
  await page.waitForTimeout(700);

  const formImageId = await page.evaluate(() => {
    const series = JSON.parse(localStorage.getItem('manju-studio-v1')).series[0];
    return series.episodes[0].assets.find(asset => asset.name === '阿青 · 新形态')?.imageId;
  });
  const rowsAfterAdd = await page.locator('.episode-asset-grid .episode-asset-card').count();
  const formDeleteButtons = await page.getByRole('button', { name: '删除「阿青 · 新形态」' }).count();

  const readMedia = id => page.evaluate(async mediaId => new Promise(resolve => {
    const open = indexedDB.open('manju-media-v1', 1);
    open.onerror = () => resolve('open-error');
    open.onsuccess = () => {
      const request = open.result.transaction('media').objectStore('media').get(mediaId);
      request.onsuccess = () => resolve(request.result ? `present:${request.result.type}` : 'missing');
      request.onerror = () => resolve('read-error');
    };
  }), id);

  // 第一次删除：确认框 → 删除 → 撤销
  await page.getByRole('button', { name: '删除「阿青 · 新形态」' }).first().click();
  await page.waitForTimeout(600);
  const confirmText = (await page.getByRole('dialog').last().innerText()).replace(/\s+/g, ' ');
  await page.getByRole('button', { name: '删除', exact: true }).click();
  await page.waitForTimeout(800);
  const rowsAfterDelete = await page.locator('.episode-asset-grid .episode-asset-card').count();
  await page.getByRole('button', { name: '撤销' }).first().click();
  await page.waitForTimeout(900);
  const rowsAfterUndo = await page.locator('.episode-asset-grid .episode-asset-card').count();
  const dialogStillOpen = await page.getByRole('dialog').filter({ hasText: '角色 / 场景 / 道具设置' }).count();
  const imageAfterUndo = await readMedia(formImageId);
  const thumbAfterUndo = await page.locator('.episode-asset-grid .episode-asset-card.is-form .episode-asset-art img').count();

  // 第二次删除：不撤销，等清理窗口过去，图要真的被删掉
  await page.getByRole('button', { name: '删除「阿青 · 新形态」' }).first().click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: '删除', exact: true }).click();
  await page.waitForTimeout(9500);
  const imageAfterWindow = await readMedia(formImageId);
  const assetsAfterWindow = await page.evaluate(() => {
    const series = JSON.parse(localStorage.getItem('manju-studio-v1')).series[0];
    return series.episodes[0].assets.map(asset => asset.name);
  });

  const checks = {
    基础行没有删除按钮: baseDeleteButtons === 0,
    形态行有删除按钮: formDeleteButtons === 1 && rowsAfterAdd === rowsBefore + 1,
    确认框写清代价: confirmText.includes('关联') && confirmText.includes('设定图会一并删除'),
    删除后行数回落: rowsAfterDelete === rowsBefore,
    撤销后行数恢复: rowsAfterUndo === rowsBefore + 1,
    撤销不会关掉弹窗: dialogStillOpen === 1,
    撤销后图片还在: imageAfterUndo === 'present:image/png',
    撤销后缩略图能显示: thumbAfterUndo === 1,
    过期后图片真被删掉: imageAfterWindow === 'missing',
    过期后资产不在了: !assetsAfterWindow.includes('阿青 · 新形态'),
    没有页面异常: errors.length === 0,
  };
  console.log(JSON.stringify({ checks, formImageId, errors }, null, 2));
  if (Object.values(checks).some(ok => !ok)) process.exitCode = 1;
} finally {
  await browser.close();
}