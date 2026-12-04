// 从系列风格设置到场景设定图和逐镜视频：核对实际发送的三份约束。
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

const drama = '近未来悬疑 · 真人短剧';
const layout = '北侧有门，桌子紧靠东墙。';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const shot = n => ({ number: n, scene: n < 3 ? '审讯室' : '走廊', sceneId: n < 3 ? 'room' : 'hall', visual: '画面' + n, duration: 10, shotSize: '中景', movement: '固定', angle: '平视', start: `状态${n}`, action: '缓慢走近', end: `状态${n + 1}` });
const storyboard = {
  assets: [{ assetId: 'room', kind: 'scene', name: '审讯室', description: '室内桌椅' }, { assetId: 'hall', kind: 'scene', name: '走廊', description: '灰墙走廊' }],
  shots: [shot(1), shot(2), shot(3), shot(4)],
};
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  const errors = [];
  const images = [];
  const videos = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/functions/v1/app?action=image', async route => {
    images.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true, data: { base64: PNG, mime: 'image/png' } } });
  });
  await page.route('**/functions/v1/app?action=video-create', async route => {
    videos.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true, data: { id: 'style-task', status: 'queued' } } });
  });
  await page.route('**/functions/v1/app?action=video-status', route => route.fulfill({ json: { ok: true, data: { status: 'running' } } }));
  await page.goto('http://127.0.0.1:5173/#/library');
  await page.getByRole('button', { name: '新建系列' }).first().click();
  await page.locator('.studio-dialog input').first().fill('系列提示词测试');
  await page.getByRole('button', { name: '创建并打开' }).click();
  const getSaved = () => page.evaluate(() => JSON.parse(localStorage.getItem('manju-studio-v1')).series[0]);
  await expect.poll(async () => (await getSaved()).name).toBe('系列提示词测试');
  const series = await getSaved();
  const episodeUrl = `http://127.0.0.1:5173/#/library/${series.id}/${series.episodes[0].id}`;
  await page.goto(episodeUrl);
  await page.getByRole('button', { name: /导入分镜/ }).first().click();
  await page.getByLabel('分镜 JSON 正文').fill(JSON.stringify(storyboard));
  await page.getByRole('button', { name: '确认导入' }).click();

  await page.getByRole('button', { name: '风格设置' }).click();
  const style = page.getByRole('dialog', { name: '风格设置' });
  await expect(style.getByText('跟随全局', { exact: true })).toBeVisible();
  await expect(style.locator('.style-card')).toHaveCount(15);
  await style.getByLabel('戏种与模式').fill(drama);
  await style.getByRole('button', { name: '改为独立编辑' }).click();
  await style.locator('.style-card').first().click();
  await expect(style.getByRole('textbox', { name: '介质', exact: true })).toHaveValue(/宣纸/);
  await style.getByRole('button', { name: '新增布局' }).click();
  await style.getByLabel('布局名称').fill('审讯室布景');
  await style.getByLabel('固定空间关系').fill(layout);
  await style.getByRole('button', { name: '保存风格' }).click();
  await expect(style).not.toBeVisible();

  await page.getByRole('button', { name: '场景设置' }).click();
  const assets = page.getByRole('dialog');
  await assets.getByRole('button', { name: '查看审讯室详情' }).click();
  await expect(assets.getByLabel('完整图片提示词')).not.toHaveValue(/【全局空间布局】/);
  await assets.getByLabel('关联系列布局').selectOption({ label: '审讯室布景' });
  const imagePreview = await assets.getByLabel('完整图片提示词').inputValue();
  for (const title of ['戏种与模式', '全局视觉与光影', '全局空间布局']) assert.ok(imagePreview.includes(`【${title}】`));
  assert.ok(imagePreview.includes(layout));
  await assets.getByRole('button', { name: '关闭', exact: true }).last().click();

  await page.goto('http://127.0.0.1:5173/#/settings');
  await page.getByRole('heading', { name: '连接你的创作能力' }).waitFor();
  for (const [tab, key] of [['生图', 'fixture-image'], ['视频', 'fixture-video']]) {
    await page.locator('.provider-tab', { hasText: tab }).click();
    await page.locator('main button.inline-flex').filter({ hasText: /^设置$/ }).first().click();
    await page.getByPlaceholder('在这里粘贴你的 API Key').first().fill(key);
  }
  await page.goto(episodeUrl);
  await page.getByRole('button', { name: '场景设置' }).click();
  await assets.getByRole('button', { name: '查看审讯室详情' }).click();
  await assets.getByRole('button', { name: '生成设定图', exact: true }).click();
  await expect.poll(() => images.length).toBe(1);
  assert.equal(images[0].prompt, imagePreview);
  await assets.getByRole('button', { name: '关闭', exact: true }).last().click();

  const rows = page.locator('.shot-row');
  await rows.nth(2).getByRole('button', { name: '全屏查看本镜提示词' }).click();
  const preview = page.getByRole('dialog');
  await expect(preview.getByLabel('第3镜视频提示词全文')).not.toHaveValue(/【全局空间布局】/);
  await preview.getByRole('button', { name: '关闭', exact: true }).last().click();
  await rows.first().getByRole('button', { name: '生成视频', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: '确认生成视频' });
  await confirm.getByText('查看本镜最终提示词').click();
  const videoPreview = await confirm.getByLabel('实际发送的提示词').inputValue();
  assert.ok(videoPreview.includes(drama) && videoPreview.includes(layout) && videoPreview.includes('介质：宣纸'));
  assert.doesNotMatch(videoPreview, /【风格块】|^风格：|音频模式：后期配音/m);
  await confirm.getByRole('button', { name: '确认并开始生成' }).click();
  await expect.poll(() => videos.length).toBe(1);
  assert.equal(videos[0].prompt, videoPreview);

  await page.getByRole('button', { name: '风格设置' }).click();
  await expect(style.getByText('本系列独立', { exact: true })).toBeVisible();
  await style.getByRole('button', { name: '恢复跟随全局' }).click();
  await style.getByRole('button', { name: '保存风格' }).click();
  await expect(style).not.toBeVisible();
  const followed = await getSaved();
  assert.equal(followed.followGlobalVisual, true);
  assert.equal(followed.promptConfig.overrides.style, undefined);
  assert.equal(followed.dramaMode, drama);
  assert.equal(followed.sceneLayouts[0].text, layout);
  assert.equal(followed.episodes[0].assets.find(asset => asset.id === 'room').sceneLayoutId, followed.sceneLayouts[0].id);

  // 系列预设不需要先改为独立编辑，且只替换戏种和视觉的草稿。
  const preset = style.getByRole('button', { name: '国风 3D 修仙 · 清透电影动画' });
  const dramaField = style.getByLabel('戏种与模式');
  const mediumField = style.getByRole('textbox', { name: '介质', exact: true });
  await page.getByRole('button', { name: '风格设置' }).click();
  await expect(style.getByText('跟随全局', { exact: true })).toBeVisible();
  await preset.click();
  await expect(style.getByText('本系列独立', { exact: true })).toBeVisible();
  await expect(dramaField).toHaveValue(/东方玄幻修仙，国风 3D 动画短剧/);
  await expect(mediumField).toHaveValue(/半写实 3D.*布料有织纹/);
  await expect(style.getByLabel('固定空间关系')).toHaveValue(layout);
  const presetDrama = await dramaField.inputValue();
  await style.locator('.style-card').first().click();
  await expect(mediumField).toHaveValue(/宣纸/);
  await expect(dramaField).toHaveValue(presetDrama);
  await style.getByRole('button', { name: '取消', exact: true }).click();
  await expect(style).not.toBeVisible();
  assert.deepEqual(await getSaved(), followed);

  await page.getByRole('button', { name: '风格设置' }).click();
  await preset.click();
  await dramaField.fill(`${presetDrama} 本系列的修炼需观星。`);
  await style.getByRole('button', { name: '保存风格' }).click();
  await expect(style).not.toBeVisible();
  const applied = await getSaved();
  assert.equal(applied.style, '国风 3D 修仙，半写实、清透的电影动画。');
  assert.equal(applied.dramaMode, `${presetDrama} 本系列的修炼需观星。`);
  assert.equal(applied.aspect, followed.aspect);
  assert.equal(applied.resolution, followed.resolution);
  assert.deepEqual(applied.sceneLayouts, followed.sceneLayouts);
  assert.equal(applied.episodes[0].assets.find(asset => asset.id === 'room').sceneLayoutId, followed.sceneLayouts[0].id);
  await rows.first().getByRole('button', { name: '全屏查看本镜提示词' }).click();
  await expect(preview.getByLabel('第1镜视频提示词全文')).toHaveValue(/【戏种与模式】\n东方玄幻修仙[\s\S]*【全局视觉与光影】\n国风 3D 修仙[\s\S]*【全局空间布局】\n审讯室布景/);
  assert.deepEqual(errors, []);
  console.log('系列预设、风格设置、空间布局、设定图和视频发送校验通过。');
} finally {
  await browser.close();
}
