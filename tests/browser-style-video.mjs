// 分镜页的「风格设置」现在是同一套风格库：选卡填五字段、保存写进本系列覆盖层，
// 提示词里立刻出现【风格块】和「风格：」那一行。
import { chromium } from '@playwright/test';

const CHAIN = ['s1', 's2', 's3', 's4', 's5'];
const shot = n => ({ number: n, scene: '山门', visual: 'V' + n, duration: 10, shotSize: '中景', movement: '固定', angle: '平视', start: CHAIN[n - 1], action: 'a', end: CHAIN[n], assets: [{ assetId: 'c1', role: 'subject' }] });
const storyboard = {
  assets: [{ assetId: 'c1', kind: 'character', name: '阿青', description: '少年，黑短发' }],
  shots: [shot(1), shot(2), shot(3), shot(4)],
};

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const errors = [];
const checks = {};
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  page.on('pageerror', e => errors.push(e.message));

  await page.goto('http://127.0.0.1:5173/#/library');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '新建系列' }).first().click();
  await page.locator('.studio-dialog input').first().fill('风格视频');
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
  await page.waitForTimeout(1500);

  // 1) 打开风格设置：同一套库、默认跟随全局、字段禁用
  await page.getByRole('button', { name: '风格设置' }).click();
  await page.waitForTimeout(700);
  const dialog = page.getByRole('dialog');
  checks['卡片墙出现在弹窗里'] = (await dialog.locator('.style-card').count()) === 15;
  checks['默认跟随全局'] = (await dialog.getByText('跟随全局', { exact: true }).count()) === 1
    && (await dialog.locator('.style-library .grid-2 textarea').first().isDisabled());
  checks['弹窗内卡片两列'] = await page.evaluate(() => getComputedStyle(document.querySelector('.style-dialog-grid, .style-card-grid.is-compact')).gridTemplateColumns.split(' ').length) === 2;

  // 2) 改为独立编辑 → 选卡 → 五字段被填
  await dialog.getByRole('button', { name: '改为独立编辑' }).click();
  await page.waitForTimeout(300);
  const card = dialog.locator('.style-card').first();
  const pickedName = await card.locator('.style-card-name').innerText();
  await card.click();
  await page.waitForTimeout(400);
  const filled = await page.evaluate(() => [...document.querySelectorAll('.studio-dialog .grid-2 textarea')].map(el => el.value));
  checks['点卡填入五个字段'] = pickedName === '东方玄幻水墨风' && filled.filter(Boolean).length === 5 && filled[0].includes('宣纸');

  // 3) 保存 → 写进本系列覆盖层 + 一句话概述
  await dialog.getByRole('button', { name: '保存风格' }).click();
  await page.waitForTimeout(800);
  const saved = await page.evaluate(() => {
    const series = JSON.parse(localStorage.getItem('manju-studio-v1')).series[0];
    return { style: series.style, overrides: series.promptConfig?.overrides };
  });
  checks['保存写进本系列覆盖层'] = saved.overrides?.style?.medium?.includes('宣纸') && saved.overrides.style.light.length > 0;
  checks['一句话概述由卡片派生'] = saved.style === '东方玄幻水墨风，冷灰水墨打底，金色灵光点睛';
  checks['模板块没被顺手清掉'] = saved.overrides?.templates !== undefined;

  // 4) 视频提示词里两样都在
  await page.getByRole('button', { name: '全屏查看本镜提示词' }).first().click();
  await page.waitForTimeout(600);
  const promptText = await page.getByLabel('第1镜视频提示词全文').inputValue();
  checks['提示词含风格块与一句话'] = promptText.includes('【风格块】') && promptText.includes('介质：宣纸水墨质感')
    && promptText.includes('风格：东方玄幻水墨风，冷灰水墨打底，金色灵光点睛');
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).last().click();
  await page.waitForTimeout(400);

  // 5) 再打开：标记为本系列独立，取消不写
  await page.getByRole('button', { name: '风格设置' }).click();
  await page.waitForTimeout(700);
  const reopened = page.getByRole('dialog');
  checks['再打开显示本系列独立'] = (await reopened.getByText('本系列独立', { exact: true }).count()) === 1;
  await reopened.locator('.style-library .grid-2 textarea').first().fill('临时改动不该保存');
  await reopened.getByRole('button', { name: '取消', exact: true }).click();
  await page.waitForTimeout(600);
  const afterCancel = await page.evaluate(() => JSON.parse(localStorage.getItem('manju-studio-v1')).series[0].promptConfig.overrides.style.medium);
  checks['取消不写入'] = afterCancel.includes('宣纸');

  // 6) 恢复跟随全局：摘掉 style 键，一句话清空，模板块保留
  await page.getByRole('button', { name: '风格设置' }).click();
  await page.waitForTimeout(700);
  await page.getByRole('dialog').getByRole('button', { name: '恢复跟随全局' }).click();
  await page.waitForTimeout(800);
  const followed = await page.evaluate(() => {
    const series = JSON.parse(localStorage.getItem('manju-studio-v1')).series[0];
    return { hasStyleKey: !!series.promptConfig?.overrides?.style, style: series.style, hasTemplates: !!series.promptConfig?.overrides?.templates };
  });
  checks['恢复跟随全局摘掉 style 键'] = !followed.hasStyleKey && followed.hasTemplates;
  checks['跟随全局后一句话清空'] = followed.style === '';
  checks['没有页面异常'] = errors.length === 0;

  console.log(JSON.stringify({ checks, pickedName, filled, saved, promptHead: promptText.slice(0, 600), errors }, null, 2));
  if (Object.values(checks).some(ok => !ok)) process.exitCode = 1;
} finally {
  await browser.close();
}