// 内置风格库：筛选/搜索/卡片/收藏/保存/新增/导入导出，一趟走完。
// 只动 localStorage，不碰任何付费接口。
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const errors = [];
const checks = {};
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  page.on('pageerror', e => errors.push(e.message));

  const openStyle = async () => {
    await page.goto('http://127.0.0.1:5173/#/settings/templates');
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: '风格设定' }).click();
    await page.waitForTimeout(500);
  };
  const resetRow = async index => { await page.locator('.style-filter-row').nth(index).locator('.style-chip', { hasText: '全部' }).first().click(); };
  const toasts = async () => (await page.evaluate(() => [...document.querySelectorAll('[data-sonner-toast]')].map(el => el.textContent ?? ''))).join(' | ');

  await page.goto('http://127.0.0.1:5173/#/settings/templates');
  await page.evaluate(() => localStorage.clear());
  await openStyle();

  // ── 布局与筛选 ──
  checks['顶栏三键顺序'] = JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.style-library-head .row button')].map(el => el.textContent?.trim()))) === JSON.stringify(['导入风格', '导出风格', '新增风格']);
  checks['筛选排顺序且无其他排'] = JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.style-filter-row .style-filter-label')].map(el => el.textContent?.trim()))) === JSON.stringify(['收藏', '形式', '未标注', '题材', '历史背景']);
  const formChips = await page.locator('.style-filter-row').nth(1).locator('.style-chip').allInnerTexts();
  checks['形式每个选项带角标'] = formChips.length === 6 && formChips.every(text => /\d$/.test(text.trim()));
  checks['计数行写明显示与总数'] = /显示 15 \/ 15 项/.test(await page.locator('.style-search-row .small.muted').innerText());
  checks['卡片墙三列'] = await page.evaluate(() => getComputedStyle(document.querySelector('.style-card-grid')).gridTemplateColumns.split(' ').length) === 3;

  // 交集过滤：形式=真人 且 题材=现代都市
  await page.locator('.style-filter-row').nth(1).locator('.style-chip', { hasText: '真人' }).first().click();
  await page.locator('.style-filter-row').nth(3).locator('.style-chip', { hasText: '现代都市' }).first().click();
  await page.waitForTimeout(400);
  const andCount = await page.locator('.style-card').count();
  const andNames = await page.locator('.style-card-name').allInnerTexts();
  checks['两个筛选排取交集'] = andCount === 3 && andNames.includes('都市霓虹') && !andNames.includes('胶片校园');
  checks['角标随其它排实时变化'] = (await page.locator('.style-filter-row').nth(1).locator('.style-chip', { hasText: '2D动漫' }).first().innerText()).trim().endsWith('0');
  await resetRow(1); await resetRow(3);
  await page.waitForTimeout(400);

  // ── 点卡填表单 ──
  const firstCard = page.locator('.style-card').first();
  const firstName = await firstCard.locator('.style-card-name').innerText();
  await firstCard.click();
  await page.waitForTimeout(400);
  const fields = await page.evaluate(() => [...document.querySelectorAll('.style-library .grid-2 textarea')].map(el => el.value));
  checks['点卡高亮并填入五个字段'] = await page.locator('.style-card.is-selected').count() === 1
    && fields.filter(Boolean).length === 5 && fields[0].includes('宣纸');

  // ── 收藏：星标与按钮同步、刷新后还在 ──
  await firstCard.locator('.style-card-star').click();
  await page.waitForTimeout(300);
  checks['星标与底部按钮同步'] = (await firstCard.locator('.style-card-fav').innerText()).includes('已收藏')
    && (await firstCard.locator('.style-card-star').getAttribute('aria-pressed')) === 'true';
  await openStyle();
  await page.locator('.style-filter-row').nth(0).locator('.style-chip', { hasText: '我的收藏' }).first().click();
  await page.waitForTimeout(400);
  checks['刷新后收藏仍生效'] = (await page.locator('.style-card').count()) === 1 && (await page.locator('.style-card-name').first().innerText()) === firstName;
  await resetRow(0);
  await page.waitForTimeout(300);

  // ── 取消丢弃手改 ──
  await page.locator('.style-card').first().click();
  await page.waitForTimeout(300);
  await page.locator('.style-library .grid-2 textarea').first().fill('临时改的内容');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.waitForTimeout(500);
  checks['取消丢弃未保存的手改'] = (await page.locator('.style-library .grid-2 textarea').first().inputValue()) === '';

  // ── 保存风格 ──
  await page.locator('.style-card').first().click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: '保存风格' }).click();
  await page.waitForTimeout(600);
  const savedStyle = await page.evaluate(() => JSON.parse(localStorage.getItem('manju-studio-v1')).settings.promptTemplates.style);
  checks['保存风格写入当前作用域'] = typeof savedStyle?.medium === 'string' && savedStyle.medium.includes('宣纸') && (await toasts()).includes('已保存');

  // ── 新增风格：进我的收藏 ──
  await page.getByRole('button', { name: '新增风格' }).click();
  await page.waitForTimeout(400);
  await page.getByLabel('新风格名称').fill('我的赛博风格');
  await page.getByLabel('新风格副标题').fill('霓虹与雨夜');
  await page.getByLabel('新风格形式').selectOption('真人');
  await page.getByRole('button', { name: '新建' }).click();
  await page.waitForTimeout(600);
  const afterCreate = await page.evaluate(() => JSON.parse(localStorage.getItem('manju-style-library-v1')));
  checks['新增风格进我的收藏'] = afterCreate.custom?.length === 1 && afterCreate.favorites?.includes(afterCreate.custom[0].id)
    && (await page.locator('.style-card-name').allInnerTexts()).includes('我的赛博风格')
    && (await page.locator('.style-filter-row').nth(0).locator('.style-chip', { hasText: '我的收藏' }).first().getAttribute('aria-pressed')) === 'true';

  // ── 导出 ──
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出风格' }).click();
  const file = await download;
  const exported = JSON.parse(readFileSync(await file.path(), 'utf8'));
  checks['导出含内置与自建与收藏'] = exported.styles.length === 16 && exported.styles.some(style => style.name === '我的赛博风格') && exported.favorites.length === 2;

  // ── 导入：先报冲突，确认后只加新的 ──
  const conflict = { styles: [
    { ...exported.styles[0], name: '不该覆盖的改版' },
    { id: 'imported-1', name: '外来风格', subtitle: '从别处导入', form: '2D动漫', genre: '玄幻修仙',
      style: { medium: '厚涂油画', line: '断续笔触', palette: '暗金', face: '厚涂块面', light: '斜射暖光', forbidden: ['水印'] } },
  ] };
  const goodPath = join(tmpdir(), 'style-import-good.json');
  writeFileSync(goodPath, JSON.stringify(conflict), 'utf8');
  await page.setInputFiles('input[aria-label="导入风格文件"]', goodPath);
  await page.waitForTimeout(600);
  const dialogText = (await page.getByRole('dialog').last().innerText()).replace(/\s+/g, ' ');
  checks['导入前说清新增与冲突'] = dialogText.includes('将导入 1 条') && dialogText.includes('1 条 id 已存在');
  await page.getByRole('button', { name: '确认导入' }).click();
  await page.waitForTimeout(600);
  const afterImport = await page.evaluate(() => JSON.parse(localStorage.getItem('manju-style-library-v1')));
  checks['已存在的 id 跳过不覆盖'] = afterImport.custom.length === 2
    && afterImport.custom.some(style => style.id === 'imported-1')
    && !afterImport.custom.some(style => style.name === '不该覆盖的改版');

  // ── 导入：坏文件要指出第几条哪个字段 ──
  const badPath = join(tmpdir(), 'style-import-bad.json');
  writeFileSync(badPath, JSON.stringify({ styles: [{ ...exported.styles[0] }, { id: 'bad-1', name: '缺字段', form: '漫画', style: {} }] }), 'utf8');
  await page.setInputFiles('input[aria-label="导入风格文件"]', badPath);
  await page.waitForTimeout(600);
  const badToast = await toasts();
  checks['坏文件报出位置与字段'] = badToast.includes('第 2 条') && badToast.includes('form') === false && badToast.includes('不在枚举内');
  checks['坏文件不写入半成品'] = (await page.evaluate(() => JSON.parse(localStorage.getItem('manju-style-library-v1')).custom.length)) === 2;
  checks['没有页面异常'] = errors.length === 0;

  console.log(JSON.stringify({ checks, andNames, formChips, errors }, null, 2));
  if (Object.values(checks).some(ok => !ok)) process.exitCode = 1;
} finally {
  await browser.close();
}