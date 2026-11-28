// 批量补齐设定图：验证「只补没图的、跳过没描述的、逐张串行」，并且不重复扣费。
// 全程拦截 action=image，不产生任何真实付费请求。
import { chromium } from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CHAIN = ['s1', 's2', 's3', 's4', 's5'];
const shot = n => ({ number: n, scene: '山门', visual: 'V' + n, duration: 10, shotSize: '中景', movement: '固定', angle: '平视', start: CHAIN[n - 1], action: 'a', end: CHAIN[n] });
const storyboard = {
  assets: [
    { assetId: 'c1', kind: 'character', name: '阿青', description: '少年，黑短发' },
    { assetId: 'c2', kind: 'character', name: '老剑师', description: '白发老者' },
    { assetId: 'c3', kind: 'character', name: '无名氏', description: '' },
  ],
  shots: [shot(1), shot(2), shot(3), shot(4)],
};

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const errors = [];
let prompts = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => errors.push(e.message));
  // 前端只认 {ok:true,data} 信封，裸对象会被当成「没收到结果」。
  await page.route('**/functions/v1/app?action=image', async route => {
    prompts.push(JSON.parse(route.request().postData() || '{}').prompt ?? '');
    await new Promise(resolve => setTimeout(resolve, 250));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { base64: PNG.toString('base64'), mime: 'image/png' } }) });
  });

  await page.goto('http://127.0.0.1:5173/#/library');
  await page.evaluate(() => localStorage.clear());

  // Key 只在内存里，必须在同一个页面里先填。
  await page.goto('http://127.0.0.1:5173/#/settings');
  await page.getByRole('heading', { name: '连接你的创作能力' }).waitFor({ timeout: 20000 });
  await page.locator('.provider-tab', { hasText: '生图' }).click();
  await page.locator('main button.inline-flex').filter({ hasText: /^设置$/ }).first().click();
  await page.locator('input[placeholder="在这里粘贴你的 API Key"]').first().fill('sk-batch-test');

  await page.goto('http://127.0.0.1:5173/#/library');
  await page.getByRole('button', { name: '新建系列' }).first().click();
  await page.locator('.studio-dialog input').first().fill('批量补图');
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

  // 先给阿青传一张，验证批量不会重做已有图的资产（那等于重复扣费）。
  await page.locator('.assets-dialog-table .asset-name').first().click();
  await page.setInputFiles('.lightbox-info input[type=file]', { name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForTimeout(1400);
  await page.getByRole('button', { name: '返回列表' }).click();
  await page.waitForTimeout(600);

  const label = await page.getByRole('button', { name: /补齐设定图/ }).innerText();
  await page.getByRole('button', { name: /补齐设定图/ }).click();
  await page.waitForTimeout(500);
  const confirm = (await page.getByRole('dialog').last().innerText()).replace(/\s+/g, ' ');
  await page.getByRole('button', { name: '确认并开始生成' }).click();
  await page.waitForTimeout(3000);

  const toastText = (await page.evaluate(() => [...document.querySelectorAll('[data-sonner-toast]')].map(el => el.textContent ?? ''))).join(' ');
  const assets = await page.evaluate(() => {
    const series = JSON.parse(localStorage.getItem('manju-studio-v1')).series[0];
    return series.episodes[0].assets.map(asset => ({ name: asset.name, hasImage: Boolean(asset.imageId) }));
  });
  const byName = Object.fromEntries(assets.map(asset => [asset.name, asset.hasImage]));

  const checks = {
    按钮显示缺图数量: label.includes('缺 2'),
    确认框说清张数与模型: /将生成 1 张设定图/.test(confirm) && /OpenAI|gpt-image/.test(confirm),
    确认框说明跳过无描述资产: confirm.includes('还没写固定描述'),
    只补了缺描述且缺图的那一个: prompts.length === 1,
    老剑师已出图: byName['老剑师'] === true,
    已有图的阿青没被重做: byName['阿青'] === true && prompts.length === 1,
    无描述的无名氏被跳过: byName['无名氏'] === false,
    结果提示说清生成与跳过: toastText.includes('已生成 1 张') && toastText.includes('跳过 1 个'),
    没有页面异常: errors.length === 0,
  };
  console.log(JSON.stringify({ checks, errors }, null, 2));
  if (Object.values(checks).some(ok => !ok)) process.exitCode = 1;
} finally {
  await browser.close();
}