// 侧栏收起/展开：桌面宽度、真实悬停、键盘焦点、剧集和移动抽屉。
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const base = 'http://127.0.0.1:5173/';
const selector = '[data-slot=sidebar-container]';
const toggleFor = page => page.locator(`${selector} .sidebar-toggle`);
const savedCollapsed = { name: 'sidebar_state', value: 'false', url: base };
const results = [];

async function expectWidth(page, width) {
  await expect.poll(() => page.evaluate(() => {
    const measure = selector => Math.round(document.querySelector(selector)?.getBoundingClientRect().width ?? -1);
    const workspaceLeft = Math.round(document.querySelector('.workspace')?.getBoundingClientRect().left ?? -1);
    return [measure('[data-slot=sidebar-container]'), measure('[data-slot=sidebar-gap]'), workspaceLeft];
  }), { message: '面板、占位和主区左边缘应同步' }).toEqual([width, width, width]);
}

try {
  for (const width of [1440, 1024]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${base}#/chat`);
    const toggle = toggleFor(page);
    const sidebar = page.locator(selector);
    const header = sidebar.locator('.sidebar-head');
    const mark = toggle.locator('.sidebar-toggle-mark');
    const arrow = toggle.locator('.sidebar-toggle-open');
    const brand = sidebar.locator('.brand');
    const label = sidebar.locator('.nav-label').first();
    await expectWidth(page, 190);
    await expect(toggle).toHaveAccessibleName('收起侧边栏');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(brand.locator('.brand-text')).toBeVisible();
    await expect(label).toHaveCSS('opacity', '1');
    const top = await header.evaluate(el => el.getBoundingClientRect().top);

    await toggle.click();
    await expectWidth(page, 72);
    await expect(toggle).toHaveAccessibleName('展开侧边栏');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(brand).toBeHidden();
    await expect(label).toHaveCSS('opacity', '0');
    await expect(sidebar.locator('.local-status')).toBeHidden();
    await page.mouse.move(300, 30);
    await expect(mark).toHaveCSS('opacity', '1');
    await expect(arrow).toHaveCSS('opacity', '0');
    await toggle.hover();
    await expect(mark).toHaveCSS('opacity', '0');
    await expect(arrow).toHaveCSS('opacity', '1');

    const geometry = await sidebar.evaluate(el => {
      const r = el.getBoundingClientRect();
      const center = node => { const box = node.getBoundingClientRect(); return box.x + box.width / 2; };
      return {
        center: center(el), toggle: center(el.querySelector('.sidebar-toggle')),
        items: [...el.querySelectorAll('.nav-item')].map(item => {
          const box = item.getBoundingClientRect();
          return { center: center(item.querySelector('svg')), width: box.width, height: box.height, fits: box.left >= r.left && box.right <= r.right };
        }),
        fits: el.scrollWidth <= el.clientWidth + 1,
      };
    });
    assert.equal(await header.evaluate(el => el.getBoundingClientRect().top), top, '品牌行不应上下跳动');
    assert.ok(Math.abs(geometry.center - geometry.toggle) <= 1, '切换按钮应居中');
    assert.ok(geometry.fits && geometry.items.length === 5);
    for (const item of geometry.items) {
      assert.ok(item.fits && Math.abs(item.width - item.height) <= 2, `导航项应为栏内方块：${JSON.stringify(item)}`);
      assert.ok(Math.abs(item.center - geometry.center) <= 2, `图标应居中：${JSON.stringify(item)}`);
    }

    await page.mouse.move(300, 30);
    await page.reload();
    await expectWidth(page, 72);
    await expect(toggle).toHaveAccessibleName('展开侧边栏');
    await page.keyboard.press('Tab');
    await expect(toggle).toBeFocused();
    await expect(arrow).toHaveCSS('opacity', '1');
    await page.keyboard.press('Enter');
    await expectWidth(page, 190);
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Space');
    await expectWidth(page, 72);
    await expect(toggle).toBeFocused();

    const assets = sidebar.getByRole('button', { name: '系列资产', exact: true });
    await expect(assets).toHaveAttribute('title', '系列资产');
    await assets.focus();
    await expect(assets).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/assets$/);
    await expect(assets).toHaveAttribute('aria-current', 'page');

    const library = sidebar.getByRole('button', { name: '作品集', exact: true });
    await expect(library).toHaveAttribute('title', '作品集');
    await library.click();
    await expect(page).toHaveURL(/#\/library$/);
    await expectWidth(page, 72);
    await toggle.click();
    await expectWidth(page, 190);
    await expect(label).toHaveCSS('opacity', '1');

    if (width === 1024) {
      await page.getByRole('button', { name: '新建系列' }).first().click();
      await page.getByLabel('系列名称').fill('雨夜山门');
      await page.getByRole('button', { name: '创建并打开' }).click();
      await expect(page.locator('.series-page')).toBeVisible();
      const episodes = sidebar.locator('.sidebar-episode-list');
      await expect(episodes.getByRole('button', { name: /第1集/ })).toBeVisible();
      await page.getByRole('button', { name: '新增集数' }).click();
      const createEpisode = page.getByRole('dialog', { name: '新增集数' });
      const longTitle = '她在暴雨夜穿过山门之后终于想起那封未曾寄出的信';
      await createEpisode.getByLabel('集标题').fill(longTitle);
      await createEpisode.getByRole('button', { name: '新增集数' }).click();
      await expect(page.locator('.episode-page')).toBeVisible();
      const active = episodes.getByRole('button', { name: `第2集 ${longTitle}` });
      await expect(active).toHaveClass(/\bactive\b/);
      const title = active.locator('.sidebar-episode-title');
      await expect(title).toHaveCSS('text-overflow', 'ellipsis');
      assert.ok(await title.evaluate(el => el.scrollWidth > el.clientWidth), '长集名应裁切而不是撑宽侧栏');
      const episodeUrl = page.url();
      await active.focus();
      await page.keyboard.press('Control+b');
      await expectWidth(page, 72);
      await expect(episodes).toBeHidden();
      await expect(toggle).toBeFocused();
      await expect(page).toHaveURL(episodeUrl);
      await toggle.click();
      await expectWidth(page, 190);
      await expect(active).toBeVisible();
      await expect(active).toHaveClass(/\bactive\b/);
      await expect(page).toHaveURL(episodeUrl);
    }

    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), `${width} 不应横向溢出`);
    assert.deepEqual(errors, []);
    results.push({ width, passed: true });
    await context.close();
  }

  const touch = await browser.newContext({ viewport: { width: 1024, height: 900 }, hasTouch: true, reducedMotion: 'reduce' });
  await touch.addCookies([savedCollapsed]);
  const tablet = await touch.newPage();
  await tablet.goto(`${base}#/chat`);
  await expectWidth(tablet, 72);
  assert.ok(await tablet.evaluate(() => matchMedia('(hover: none)').matches));
  await expect(toggleFor(tablet).locator('.sidebar-toggle-open')).toHaveCSS('opacity', '1');
  await toggleFor(tablet).tap();
  await expectWidth(tablet, 190);
  await expect(tablet.locator(`${selector} .nav-label`).first()).toHaveCSS('transition-delay', '0s');
  await touch.close();
  results.push({ touch: true, reducedMotion: true, passed: true });

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await phone.addCookies([savedCollapsed]);
  const mobile = await phone.newPage();
  await mobile.goto(`${base}#/chat`);
  await expect(mobile.locator(selector)).toBeHidden();
  await mobile.getByRole('button', { name: '打开导航' }).click();
  const drawer = mobile.getByRole('dialog', { name: 'Sidebar' });
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('.brand-text')).toBeVisible();
  await expect(drawer.locator('.sidebar-toggle')).toHaveCount(0);
  await drawer.getByRole('button', { name: '系列资产', exact: true }).click();
  await expect(drawer).toBeHidden();
  await expect(mobile).toHaveURL(/#\/assets$/);
  await expect(mobile.getByRole('heading', { name: '还没有系列' })).toBeVisible();
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), '手机不应横向溢出');
  await phone.close();
  results.push({ width: 390, passed: true });
  console.log(JSON.stringify({ passed: true, results }, null, 2));
} finally { await browser.close(); }
