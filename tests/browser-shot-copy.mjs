// 分镜行里两样东西要能直接复制走：本镜视频提示词、本镜挂的资产图。
// 这两样就是用户拿到第三方平台去图生视频的全部输入，缺一样就得回头翻资产弹窗。
import { chromium } from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CHAIN = ['s1', 's2', 's3', 's4', 's5'];
const shot = n => ({ number: n, scene: '山门', visual: 'V' + n, duration: 10, shotSize: '中景', movement: '固定', angle: '平视', start: CHAIN[n - 1], action: 'a', end: CHAIN[n], assets: [{ assetId: 'c1', role: 'subject' }] });
const storyboard = {
  assets: [{ assetId: 'c1', kind: 'character', name: '阿青', description: '少年，黑短发' }],
  shots: [shot(1), shot(2), shot(3), shot(4)],
};

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 950 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:5173' });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));

  await page.goto('http://127.0.0.1:5173/#/library');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '新建系列' }).first().click();
  await page.locator('.studio-dialog input').first().fill('分镜复制');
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
  await page.locator('.assets-dialog-table .asset-name').first().click();
  await page.setInputFiles('.lightbox-info input[type=file]', { name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForTimeout(1400);
  // 关掉资产弹窗，回到分镜表（Radix 的 Escape 在文件框聚焦后不生效，直接用关闭按钮）
  await page.getByRole('button', { name: '返回列表' }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: '关闭' }).last().click();
  await page.waitForTimeout(700);

  // 提示词复制
  await page.getByRole('button', { name: '复制第1镜提示词' }).first().click();
  await page.waitForTimeout(500);
  const clipboardText = await page.evaluate(() => navigator.clipboard.readText());

  // 资产图复制（分镜行里的那一颗）
  const chipCopy = page.getByRole('button', { name: '复制阿青图片' }).first();
  const chipCopyCount = await page.getByRole('button', { name: '复制阿青图片' }).count();
  await chipCopy.click();
  await page.waitForTimeout(700);
  const clipboardImage = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    for (const item of items) if (item.types.includes('image/png')) return { type: 'image/png', size: (await item.getType('image/png')).size };
    return null;
  });

  // 「全屏查看」必须真的打开全文，而不是偷偷复制
  await page.getByRole('button', { name: '全屏查看本镜提示词' }).first().click();
  await page.waitForTimeout(600);
  const viewerOpen = await page.getByLabel('第1镜视频提示词全文').count();
  const viewerText = viewerOpen ? await page.getByLabel('第1镜视频提示词全文').inputValue() : '';
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  const checks = {
    分镜里能看到复制资产图按钮: chipCopyCount >= 1,
    提示词复制进了剪贴板: clipboardText.length > 0 && clipboardText.includes('第1镜'),
    资产图复制进了剪贴板: clipboardImage?.type === 'image/png' && clipboardImage.size > 0,
    // 剪贴板里是 CRLF，textarea 里是 LF；比较内容，不比较换行符。
    全屏查看真的打开了全文: viewerOpen === 1 && viewerText.replace(/\s+/g, ' ').trim() === clipboardText.replace(/\s+/g, ' ').trim(),
    没有页面异常: errors.length === 0,
  };
  console.log(JSON.stringify({ checks, clipboardTextHead: clipboardText.slice(0, 40), clipboardImage, errors }, null, 2));
  if (Object.values(checks).some(ok => !ok)) process.exitCode = 1;
} finally {
  await browser.close();
}