// 多会话并发：一个会话在流式，切到别的会话照样能打能发，两条流各自收尾、互不串字。
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { createServer as createViteServer } from 'vite';
import assert from 'node:assert/strict';

// 假后端按请求内容分档：甲慢（500ms/块），乙快（120ms/块），好让两条流真的重叠。
const SLOW = ['甲的', '第一句', '话。'];
const FAST = ['乙的', '回复。'];
const backend = createServer((request, response) => {
  let body = '';
  request.on('data', part => { body += part; });
  request.on('end', async () => {
    const slow = body.includes('甲的消息');
    const chunks = slow ? SLOW : FAST;
    const gap = slow ? 500 : 120;
    response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' });
    for (const chunk of chunks) {
      response.write(`data: ${JSON.stringify({ delta: chunk })}\n\n`);
      await new Promise(resolve => setTimeout(resolve, gap));
    }
    response.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    response.end();
  });
});
await new Promise(resolve => backend.listen(0, '127.0.0.1', resolve));
const backendPort = backend.address().port;

const vite = await createViteServer({
  configFile: 'vite.config.ts',
  server: { host: '127.0.0.1', port: 0, strictPort: false, proxy: { '/functions/v1/app': `http://127.0.0.1:${backendPort}` } },
  logLevel: 'error',
});
await vite.listen();
const address = vite.httpServer?.address();
const frontPort = typeof address === 'object' && address ? address.port : 5173;

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(`http://127.0.0.1:${frontPort}/#/chat`);
  const input = page.locator('textarea.chat-input').first();
  await input.waitFor({ timeout: 20000 });
  await page.evaluate(async () => {
    const entry = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/store/studio.ts')) || '/src/store/studio.ts';
    const store = await import(entry);
    store.setKey(store.getStudio().settings.scriptProvider, 'fixture-key');
  });

  // ── 会话甲开始流式 ──
  await input.fill('甲的消息');
  await page.getByRole('button', { name: /发送/ }).first().click();
  const firstBubble = page.locator('.chat-msg.is-assistant .chat-msg-body').first();
  await firstBubble.waitFor({ timeout: 10000 });
  await page.waitForFunction(() => (document.querySelector('.chat-msg.is-assistant .chat-msg-body')?.textContent ?? '').trim().length > 0, undefined, { timeout: 10000 });

  // ── 切到新会话：输入必须可用，并且不该显示别人的进度 ──
  await page.locator('.chat-rail .icon-button[aria-label="新建会话"]').click();
  await page.waitForTimeout(200);
  const duringStream = {
    inputDisabled: await input.isDisabled(),
    skillDisabled: await page.locator('.chat-skill select').first().isDisabled(),
    thinkingShown: await page.locator('.chat-thinking').count(),
  };
  assert.equal(duringStream.inputDisabled, false, '别的会话在跑，不该锁住这里的输入框');
  assert.equal(duringStream.skillDisabled, false, '别的会话在跑，不该锁住这里的 Skill 选择');
  assert.equal(duringStream.thinkingShown, 0, '不该把别的会话的进度显示在新会话里');

  // ── 会话乙这边也发一条，两条流真的重叠 ──
  await input.fill('乙的消息');
  assert.equal(await page.getByRole('button', { name: /发送/ }).first().isDisabled(), false, '当前会话没在跑，发送按钮该可用');
  await page.getByRole('button', { name: /发送/ }).first().click();
  await page.waitForFunction(() => (document.querySelector('.chat-msg.is-assistant .chat-msg-body')?.textContent ?? '').includes('乙的回复。'), undefined, { timeout: 15000 });
  // 乙已经写完时，甲还在写：证明两条流同时在跑。
  const overlap = await page.evaluate(async () => {
    const entry = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/store/chat.ts')) || '/src/store/chat.ts';
    const chat = await import(entry);
    const drafts = chat.getChat().sessions.map(session => (chat.draftFor(session.id)?.text ?? '').length);
    return drafts;
  });
  assert.ok(overlap.some(length => length > 0), `乙收尾时甲应该还在流，实际草稿长度：${JSON.stringify(overlap)}`);

  // ── 切回甲的会话：看到的是甲自己的字，不是乙的 ──
  const railItems = page.locator('.chat-rail-item');
  const titles = await railItems.allInnerTexts();
  assert.ok(titles.length >= 2, '应该有两个会话');
  const jiaIndex = titles.findIndex(text => text.includes('甲的消息'));
  await railItems.nth(jiaIndex).click();
  await page.waitForTimeout(200);
  await page.waitForFunction(() => (document.querySelector('.chat-msg.is-assistant .chat-msg-body')?.textContent ?? '').trim().length > 0, undefined, { timeout: 15000 });
  const onJia = await page.evaluate(() => ({
    assistant: [...document.querySelectorAll('.chat-msg.is-assistant .chat-msg-body')].map(el => el.textContent ?? '').join('|'),
    user: [...document.querySelectorAll('.chat-msg.is-user .chat-msg-body')].map(el => el.textContent ?? '').join('|'),
  }));
  assert.ok(onJia.assistant.includes('甲'), `甲的会话里应该是甲的回答，实际：${onJia.assistant}`);
  assert.ok(!onJia.assistant.includes('乙'), `甲的会话里不该出现乙的字，实际：${onJia.assistant}`);
  assert.ok(onJia.user.includes('甲的消息') && !onJia.user.includes('乙的消息'));

  // ── 两条流最终都收尾，不留流式标记 ──
  await page.locator('.chat-msg.is-streaming').waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const finals = await page.evaluate(async () => {
    const entry = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/store/chat.ts')) || '/src/store/chat.ts';
    const chat = await import(entry);
    return {
      drafts: chat.getChat().sessions.map(session => chat.draftFor(session.id)),
      replies: chat.getChat().sessions.map(session => session.messages.filter(m => m.role === 'assistant').map(m => m.text).join('')),
    };
  });
  assert.deepEqual(finals.drafts, finals.drafts.map(() => null), '两条流都该收尾，草稿要清干净');
  const joined = finals.replies.join('\n');
  assert.ok(joined.includes('甲的第一句话。'), `甲的完整回复要落进甲的会话，实际：${joined}`);
  assert.ok(joined.includes('乙的回复。'), `乙的完整回复要落进乙的会话，实际：${joined}`);
  assert.equal(await page.locator('.chat-msg.is-streaming').count(), 0, '结束后不该还留着流式标记');
  assert.deepEqual(errors, []);

  await page.screenshot({ path: 'dev/chat-sessions-1440.png' });
  console.log(JSON.stringify({ passed: true, duringStream, overlap, onJia: { assistant: onJia.assistant.slice(0, 40) }, finals: finals.replies, errors }, null, 2));
} finally {
  await browser.close();
  await vite.close();
  backend.close();
}