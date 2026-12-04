// 资产图可复制：验证点资产卡片上的复制按钮后，剪贴板里真的是一张 PNG，而不是只有一句提示。
import { chromium } from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CHAIN = ['s1', 's2', 's3', 's4', 's5'];
const shot = n => ({ number: n, scene: '山门', visual: 'V' + n, duration: 10, shotSize: '中景', movement: '固定', angle: '平视', start: CHAIN[n - 1], action: 'a', end: CHAIN[n] });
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
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:5173' });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));

  await page.goto('http://127.0.0.1:5173/#/library');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '新建系列' }).first().click();
  await page.locator('.studio-dialog input').first().fill('复制资产图');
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

  // 没图的资产不该出现复制按钮：复制不出来东西，按钮只会骗人。
  const copyButtonsBefore = await page.getByRole('button', { name: /^复制.+图片$/ }).count();

  // 给阿青传一张图
  await page.locator('.episode-asset-grid .asset-name').first().click();
  await page.setInputFiles('.lightbox-info input[type=file]', { name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForTimeout(1400);
  await page.getByRole('button', { name: '返回列表' }).click();
  await page.waitForTimeout(600);

  const copyButtonsAfter = await page.getByRole('button', { name: /^复制.+图片$/ }).count();
  await page.getByRole('button', { name: '复制阿青图片' }).click();
  await page.waitForTimeout(800);
  const toastText = (await page.evaluate(() => [...document.querySelectorAll('[data-sonner-toast]')].map(el => el.textContent ?? ''))).join(' ');

  // 读回剪贴板：必须是 image/png，且字节数和源图一致。
  const clipboard = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      if (item.types.includes('image/png')) {
        const blob = await item.getType('image/png');
        return { type: blob.type, size: blob.size };
      }
    }
    return null;
  });

  const checks = {
    没图时没有复制按钮: copyButtonsBefore === 0,
    传图后出现复制按钮: copyButtonsAfter === 1,
    提示说明已复制: toastText.includes('已复制') && toastText.includes('阿青'),
    剪贴板里是PNG: clipboard?.type === 'image/png',
    // 剪贴板里的 PNG 是经 canvas 重编码的（保证 webp/jpeg 也能贴），所以字节数不等于源图，
// 这里只要求「确实是一张非空的 PNG」。
    剪贴板图片非空: (clipboard?.size ?? 0) > 0,
    没有页面异常: errors.length === 0,
  };
  console.log(JSON.stringify({ checks, clipboard, errors }, null, 2));
  if (Object.values(checks).some(ok => !ok)) process.exitCode = 1;
} finally {
  await browser.close();
}