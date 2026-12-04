// 生成视频时到底有没有把资产图发出去：拦 action=video-create 数一下 images。
// 之前 shot.references 恒为空，请求里一张图都没有，而界面上明明挂着资产。
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CHAIN = ['s1', 's2', 's3', 's4', 's5'];
const shot = n => ({
  number: n, scene: '山门', visual: 'V' + n, duration: 10, shotSize: '中景', movement: '固定', angle: '平视',
  start: CHAIN[n - 1], action: 'a', end: CHAIN[n],
  assets: [{ assetId: 'c1', role: 'subject' }, { assetId: 's1', role: 'background' }, { assetId: 'c2', role: 'background' }],
});
const storyboard = {
  assets: [
    { assetId: 'c1', kind: 'character', name: '阿青', description: '少年，黑短发' },
    { assetId: 'c2', kind: 'character', name: '老剑师', description: '白发老者' },
    { assetId: 's1', kind: 'scene', name: '山门', description: '青石牌坊' },
  ],
  shots: [shot(1), shot(2), shot(3), shot(4)],
};

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const errors = [];
const videos = [];
const images = [];
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/functions/v1/app?action=video-status', route => route.fulfill({ json: { ok: true, data: { status: 'running' } } }));
  await page.route('**/functions/v1/app?action=image', async route => {
    images.push(1);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { base64: PNG.toString('base64'), mime: 'image/png' } }) });
  });
  await page.route('**/functions/v1/app?action=video-create', async route => {
    videos.push(JSON.parse(route.request().postData() || '{}'));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { id: 'task-1', status: 'queued' } }) });
  });

  await page.goto('http://127.0.0.1:5173/#/library');
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://127.0.0.1:5173/#/settings');
  await page.getByRole('heading', { name: '连接你的创作能力' }).waitFor({ timeout: 20000 });
  // 生图和视频两家都要给 Key，否则批量生成会在提交前就被拦下。
  await page.locator('.provider-tab', { hasText: '生图' }).click();
  await page.locator('main button.inline-flex').filter({ hasText: /^设置$/ }).first().click();
  await page.locator('input[placeholder="在这里粘贴你的 API Key"]').first().fill('sk-image');
  await page.locator('.provider-tab', { hasText: '视频' }).click();
  await page.locator('main button.inline-flex').filter({ hasText: /^设置$/ }).first().click();
  await page.locator('input[placeholder="在这里粘贴你的 API Key"]').first().fill('sk-video');

  await page.goto('http://127.0.0.1:5173/#/library');
  await page.getByRole('button', { name: '新建系列' }).first().click();
  await page.locator('.studio-dialog input').first().fill('垫图验证');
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

  // 用「补齐设定图」给三个资产都出图（省得一个个点）
  await page.getByRole('button', { name: '角色设置' }).click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: /补齐设定图/ }).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: '确认并开始生成' }).click();
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: '关闭' }).last().click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: '场景设置' }).click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: /补齐设定图/ }).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: '确认并开始生成' }).click();
  await page.waitForTimeout(2200);
  await page.getByRole('button', { name: '关闭' }).last().click();
  await page.waitForTimeout(700);

  // 分镜行里的图号徽标
  const orders = await page.evaluate(() => [...document.querySelectorAll('.shot-row')][0]
    .querySelectorAll('.asset-order').length ? [...[...document.querySelectorAll('.shot-row')][0].querySelectorAll('.asset-order')].map(el => el.textContent.trim()) : []);
  const detail = await page.locator('.shot-row').first().getByRole('button', { name: /附件明细/ }).click().then(() => page.locator('.attachment-list').first().innerText());
  await page.waitForTimeout(300);

  // 第二镜时长不合规时，整批不得发送任何请求。
  const duration = page.getByRole('spinbutton', { name: '第2镜时长' });
  await duration.fill('10.5');
  await duration.press('Tab');
  await page.getByRole('button', { name: /批量生成/ }).click();
  const confirm = page.getByRole('dialog', { name: '确认生成视频' });
  await expect(confirm.getByText(/当前 10.5 秒/)).toBeVisible();
  await expect(confirm.getByRole('button', { name: '确认并开始生成' })).toBeDisabled();
  assert.equal(videos.length, 0);
  await confirm.getByRole('button', { name: '取消' }).click();
  await duration.fill('10');
  await duration.press('Tab');

  // 只生成第一镜，确认稿与实际请求必须逐字相等。
  await page.locator('.shot-row').first().getByRole('button', { name: /生成视频|重新生成视频/ }).click();
  await confirm.getByText('查看本镜最终提示词').click();
  await confirm.getByLabel('本次补充').fill('抬眼前停半秒。');
  const finalPrompt = await confirm.getByLabel('实际发送的提示词').inputValue();
  await confirm.getByRole('button', { name: '确认并开始生成' }).click();
  await expect.poll(() => videos.length).toBe(1);
  assert.equal(videos[0].prompt, finalPrompt);

  const sent = videos.at(-1) ?? {};
  const sentImages = Array.isArray(sent.images) ? sent.images : [];
  const promptFigures = (sent.prompt ?? '').match(/^图\d+：/gm) ?? [];
  const dataUrls = sentImages.every(item => typeof item.url === 'string' && item.url.startsWith('data:image/png;base64,'));

  const checks = {
    行内图号徽标是图1图2图3: JSON.stringify(orders) === JSON.stringify(['图1', '图2', '图3']),
    附件明细写明顺序: detail.includes('图1') && detail.includes('阿青') && detail.includes('图2'),
    请求里真的带了图片: sentImages.length === 3,
    图片都是内联dataURL: dataUrls,
    角色都是参考图: sentImages.every(item => item.role === 'reference_image'),
    提示词图号与请求数量一致: promptFigures.length === sentImages.length,
    提示词图号连续: promptFigures.map(item => item.trim()).join('') === Array.from({ length: sentImages.length }, (_, i) => `图${i + 1}：`).join(''),
    没有页面异常: errors.length === 0,
  };
  console.log(JSON.stringify({ checks, orders, sentImageCount: sentImages.length, promptFigures, errors }, null, 2));
  if (Object.values(checks).some(ok => !ok)) process.exitCode = 1;
} finally {
  await browser.close();
}