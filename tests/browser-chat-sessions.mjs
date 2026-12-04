// 多会话并发：一个会话在流式，切到别的会话照样能打能发，两条流各自收尾、互不串字。
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { EventEmitter, once } from 'node:events';
import { createServer as createViteServer } from 'vite';
import assert from 'node:assert/strict';

// 测试控制每段回复何时到达，不靠时间差猜测请求是否还在运行。
const received = new EventEmitter();
const requests = [];
const backend = createServer((request, response) => {
  let body = '';
  request.on('data', part => { body += part; });
  request.on('end', () => {
    response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' });
    response.flushHeaders();
    const call = { body: JSON.parse(body), response };
    requests.push(call);
    received.emit('chat', call);
  });
});
const sendFrame = ({ response }, frame) => response.write(`data: ${JSON.stringify(frame)}\n\n`);
function finish(call, frame = { done: true }) {
  sendFrame(call, frame);
  call.response.end();
}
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

  async function send(text) {
    const incoming = once(received, 'chat', { signal: AbortSignal.timeout(10000) });
    await input.fill(text);
    await page.getByRole('button', { name: '发送', exact: true }).click();
    const [call] = await incoming;
    assert.ok(call.body.prompt.endsWith(text), `请求应携带原文：${text}`);
    return call;
  }
  const bubble = (text, state = '') => page.locator(`.chat-msg.is-assistant${state} .chat-msg-body`).getByText(text, { exact: true });
  const open = text => page.locator('.chat-rail-item').filter({ hasText: text }).click();
  const newChat = () => page.getByRole('button', { name: '新建会话' }).click();
  const go = name => page.getByRole('button', { name, exact: true }).click();
  const stop = page.getByRole('button', { name: '停止等待', exact: true });

  // 首段前离开，回到聊天室仍在等待首段，不该自动重发或解除输入锁。
  const a = await send('甲的消息');
  await go('作品集');
  await input.waitFor({ state: 'detached' });
  await go('聊天室');
  await page.locator('.chat-thinking').waitFor({ timeout: 5000 });
  assert.equal(await input.isDisabled(), true, '首段未返回时，同一会话仍不能重复发送');
  sendFrame(a, { delta: '甲的开头' });
  await bubble('甲的开头', '.is-streaming').waitFor({ timeout: 5000 });

  // 切会话后可以并发发送，再切回甲看到的是甲的流。
  await newChat();
  assert.equal(await input.isDisabled(), false);
  assert.equal(await page.locator('.chat-skill select').isDisabled(), false);
  assert.equal(await page.locator('.chat-thinking, .is-streaming').count(), 0);
  const b = await send('乙的消息');
  sendFrame(b, { delta: '乙的开头' });
  await bubble('乙的开头', '.is-streaming').waitFor({ timeout: 5000 });
  await open('甲的消息');
  await bubble('甲的开头', '.is-streaming').waitFor({ timeout: 5000 });
  assert.equal(await bubble('乙的开头').count(), 0);

  // 收到半段后离开，在别的页面生成完；完成结果写回原会话。
  await go('模型配置');
  await input.waitFor({ state: 'detached' });
  sendFrame(a, { delta: '和结尾。' });
  finish(a);
  const tray = page.getByRole('complementary', { name: '任务进度' });
  await tray.getByText('已完成', { exact: true }).waitFor({ timeout: 5000 });
  await go('聊天室');
  await bubble('甲的开头和结尾。', ':not(.is-streaming):not(.is-error)').waitFor({ timeout: 5000 });
  assert.equal(await input.isDisabled(), false);

  // 只停止乙。另一个会话仍能继续输出，乙的半截和输入应保留。
  const nextA = await send('甲再写一段');
  await open('乙的消息');
  await bubble('乙的开头', '.is-streaming').waitFor({ timeout: 5000 });
  await stop.click();
  const canceled = page.locator('.chat-msg.is-error');
  await canceled.waitFor({ timeout: 5000 });
  assert.match(await canceled.innerText(), /乙的开头[\s\S]*请求已取消/);
  assert.equal(await input.inputValue(), '乙的消息');
  await open('甲的消息');
  await stop.waitFor({ timeout: 5000 });
  sendFrame(nextA, { delta: '甲仍能完成。' });
  finish(nextA);
  await bubble('甲仍能完成。', ':not(.is-streaming):not(.is-error)').waitFor({ timeout: 5000 });

  // 真正的上游失败也要在离页时收尾；回填只落到原会话。
  const c = await send('甲这次失败');
  sendFrame(c, { delta: '甲写了一半' });
  await bubble('甲写了一半', '.is-streaming').waitFor({ timeout: 5000 });
  await go('作品集');
  await input.waitFor({ state: 'detached' });
  finish(c, { error: 'insufficient_balance' });
  await tray.getByText('失败', { exact: true }).waitFor({ timeout: 5000 });
  await go('聊天室');
  await canceled.waitFor({ timeout: 5000 });
  assert.match(await canceled.innerText(), /甲写了一半[\s\S]*输出中断[\s\S]*(余额|额度)/);
  assert.equal(await input.inputValue(), '甲这次失败');
  assert.equal(await page.locator('.is-streaming').count(), 0);
  assert.equal(requests.length, 4, '切页和切会话都不能重新发送请求');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('manju-chat-v1')).sessions);
  assert.ok(saved.find(s => s.title === '甲的消息').messages.some(m => m.text === '甲的开头和结尾。' && !m.error));
  assert.deepEqual(errors, []);

  await page.screenshot({ path: 'dev/chat-sessions-1440.png' });
  console.log(JSON.stringify({ passed: true, requests: requests.length, errors }, null, 2));
} finally {
  await browser.close();
  await vite.close();
  backend.close();
}