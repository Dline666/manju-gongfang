// 浏览器回收本地存储后：图片文件没了，但 series / 分镜 / 描述 / imageId 都还在。
// 界面必须把「图丢了」和「还没生成过」区分开，否则用户只能看到一片空框，
// 而且「补齐设定图」会对着空框说「都已经有图了」。
import { chromium } from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CHAIN = ['s1', 's2', 's3', 's4', 's5'];
const shot = n => ({ number: n, scene: '山门', visual: 'V' + n, duration: 10, shotSize: '中景', movement: '固定', angle: '平视', start: CHAIN[n - 1], action: 'a', end: CHAIN[n] });
const storyboard = {
  assets: [{ assetId: 'c1', kind: 'character', name: '阿青', description: '少年，黑短发' }],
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
  await page.locator('.studio-dialog input').first().fill('丢图');
  await page.getByRole('button', { name: '创建并打开' }).click();
  await page.waitForTimeout(1200);
  const ids = await page.evaluate(() => {
    const series = JSON.parse(localStorage.getItem('manju-studio-v1')).series[0];
    return { route: `${series.id}/${series.episodes[0].id}`, imageCountBefore: 0 };
  });
  await page.goto(`http://127.0.0.1:5173/#/library/${ids.route}`);
  await page.getByRole('button', { name: /导入分镜/ }).first().click();
  await page.getByLabel('分镜 JSON 正文').fill(JSON.stringify(storyboard));
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: '确认导入' }).click();
  await page.waitForTimeout(1400);
  await page.getByRole('button', { name: '角色设置' }).click();
  await page.waitForTimeout(800);
  await page.locator('.episode-asset-grid .asset-name').first().click();
  await page.setInputFiles('.lightbox-info input[type=file]', { name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: '返回列表' }).click();
  await page.waitForTimeout(600);
  const uploadedOk = await page.locator('.episode-asset-grid .episode-asset-art img').count();

  // 模拟浏览器回收：把 IndexedDB 里的图片整条删掉，存档里的 imageId 不动。
  const removed = await page.evaluate(async () => {
    const db = await new Promise(resolve => { const req = indexedDB.open('manju-media-v1'); req.onsuccess = () => resolve(req.result); });
    const keys = await new Promise(resolve => { const req = db.transaction('media').objectStore('media').getAllKeys(); req.onsuccess = () => resolve(req.result); });
    await new Promise(resolve => { const tx = db.transaction('media', 'readwrite'); keys.forEach(key => tx.objectStore('media').delete(key)); tx.oncomplete = () => resolve(); });
    return keys.length;
  });
  await page.reload();
  await page.waitForTimeout(1400);
  await page.getByRole('button', { name: '角色设置' }).click();
  await page.waitForTimeout(1200);

  const missingThumb = await page.locator('.episode-asset-grid .episode-asset-art .asset-image-placeholder.is-missing').count();
  const batchLabel = await page.getByRole('button', { name: /补齐设定图/ }).innerText();
  await page.locator('.episode-asset-grid .asset-name').first().click();
  await page.waitForTimeout(700);
  const detailText = (await page.locator('.asset-detail-empty').innerText()).replace(/\s+/g, ' ');

  await page.goto('http://127.0.0.1:5173/#/settings');
  await page.waitForTimeout(1200);
  const storageText = (await page.locator('.panel', { hasText: '本机素材存储' }).innerText()).replace(/\s+/g, ' ');

  const checks = {
    上传后缩略图是图片: uploadedOk === 1,
    图片确实被删掉了: removed >= 1,
    缩略图标记为丢失: missingThumb === 1,
    补齐按钮把丢图算成缺图: batchLabel.includes('缺 1'),
    详情说清是丢失而不是没生成: detailText.includes('丢失') && !detailText.includes('还没有设定图'),
    详情给出补救路径: detailText.includes('生成'),
    设置页显示本机素材存储: storageText.includes('本机素材存储') && /MB|未知/.test(storageText),
    没有页面异常: errors.length === 0,
  };
  console.log(JSON.stringify({ checks, detailText, storageText, errors }, null, 2));
  if (Object.values(checks).some(ok => !ok)) process.exitCode = 1;
} finally {
  await browser.close();
}