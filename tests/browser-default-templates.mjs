// 真实聊天规则应当能保存；退役模板不再显示，但其正文仍能备份。
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const oldBlock = { id: 'legacy-rule', title: '旧模板自定义标题', text: '我的旧剧本写法' };
const stored = {
  version: 1, projects: [], activeId: null,
  settings: {
    scriptProvider: 'gemini', imageProvider: 'openai', videoProvider: 'seedance', speechModel: 'speech-2.8-hd',
    promptTemplates: { templates: { script: { blocks: [oldBlock] } } },
  },
};
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(payload => {
      if (!localStorage.getItem('manju-studio-v1')) localStorage.setItem('manju-studio-v1', payload);
    }, JSON.stringify(stored));
    await page.goto('http://127.0.0.1:5173/#/settings/templates?kind=screenplay-to-storyboard-json');
    const rules = page.getByRole('navigation', { name: '规则选择' });
    await expect(rules.getByRole('button')).toHaveText(['生成小说', '小说生剧本', '剧本生分镜 JSON', '设定图', '视频', '风格设定']);
    const editor = page.locator('.template-editor');
    const contractFold = editor.locator('summary').filter({ hasText: '固定输出契约' });
    await expect(contractFold).toContainText('作为系统指令发送');
    await contractFold.click();
    const contract = editor.getByRole('textbox', { name: '固定输出契约' });
    await expect(contract).not.toBeEditable();
    const contractText = await contract.inputValue();
    await editor.getByRole('textbox', { name: '创作正文' }).fill('改成更克制的节奏。');
    await editor.getByRole('button', { name: '保存规则' }).click();
    await page.reload();
    await expect(editor.getByRole('textbox', { name: '创作正文' })).toHaveValue('改成更克制的节奏。');
    await editor.locator('summary').filter({ hasText: '固定输出契约' }).click();
    await expect(contract).toHaveValue(contractText);
    await editor.locator('summary').filter({ hasText: '旧模板备份' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'), editor.getByRole('button', { name: '下载提示词备份' }).click(),
    ]);
    const backup = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.deepEqual(backup.global.templates.script.blocks, [oldBlock]);
    assert.equal(backup.global.builtinSkills['screenplay-to-storyboard-json'], '改成更克制的节奏。');
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally { await browser.close(); }
