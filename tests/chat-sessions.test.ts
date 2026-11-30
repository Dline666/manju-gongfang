// 多会话并发的核心：流式草稿按会话分开存。
// 共用一个槽位时，后开始的那条会把前一条的字覆盖掉，切会话还会看到别人的正文。
import test from 'node:test';
import assert from 'node:assert/strict';

const values = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) },
  configurable: true,
});
const chat = await import('../src/store/chat');

test('两个会话各自的流式正文互不覆盖', () => {
  chat.resetChat();
  const a = chat.createSession('甲');
  const b = chat.createSession('乙');
  chat.setDraft(a.id, 'm1', '甲的半截');
  chat.setDraft(b.id, 'm2', '乙的半截');
  assert.deepEqual(chat.draftFor(a.id), { messageId: 'm1', text: '甲的半截' });
  assert.deepEqual(chat.draftFor(b.id), { messageId: 'm2', text: '乙的半截' });
  assert.equal(chat.draftFor('不存在的会话'), null);
  assert.equal(chat.draftFor(null), null);
});

test('一条流收尾只清掉自己那份草稿', () => {
  chat.resetChat();
  const a = chat.createSession('甲');
  const b = chat.createSession('乙');
  const messageA = chat.appendMessage(a.id, { role: 'assistant', text: '' });
  chat.setDraft(a.id, messageA.id, '写了一半');
  chat.setDraft(b.id, 'm2', '乙还在写');
  chat.commitDraft(a.id, messageA.id, '写完了');
  assert.equal(chat.draftFor(a.id), null, '收尾的会话不该还留着草稿');
  assert.equal(chat.draftFor(b.id)?.text, '乙还在写', '别人的流不能被顺手清掉');
  const stored = chat.getChat().sessions.find(session => session.id === a.id)!.messages.at(-1)!;
  assert.equal(stored.text, '写完了');
  chat.clearDraft(b.id);
  assert.equal(chat.draftFor(b.id), null);
});

test('取消一个会话不影响另一个会话的草稿', () => {
  chat.resetChat();
  const a = chat.createSession('甲');
  const b = chat.createSession('乙');
  chat.setDraft(a.id, 'm1', '甲');
  chat.setDraft(b.id, 'm2', '乙');
  chat.clearDraft(a.id);
  assert.equal(chat.draftFor(a.id), null);
  assert.equal(chat.draftFor(b.id)?.text, '乙');
});