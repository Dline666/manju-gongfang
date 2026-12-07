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
const studio = await import('../src/store/studio');
const conversion = await import('../src/features/chat/conversion');
const { CHAT_PROMPT_LIMIT } = await import('../functions/generationRules');
const { storyboardOutputContract } = await import('../functions/storyboardContract');

test('从本集原文直接转换：无需打开聊天室，复用绑定并防止重复发送', async t => {
  chat.resetChat();
  studio.setKey(studio.getStudio().settings.scriptProvider, 'fixture-key');
  const series = studio.createSeries('原文转换');
  const one = series.episodes[0];
  const two = studio.addEpisode(series.id)!;
  const target = { seriesId: series.id, episodeId: two.id };
  const bound = chat.createSession('第二集', target);
  chat.appendMessage(bound.id, { role: 'assistant', text: '旧对话不应混入直发' });
  chat.createSession('第一集', { seriesId: series.id, episodeId: one.id });
  const text = '  本集原文\r\n' + '长文'.repeat(6000) + '\n  ';
  let reply!: (response: Response) => void;
  const calls: { prompt: string }[] = [];
  t.mock.method(globalThis, 'fetch', (_url: string, init: RequestInit) => {
    calls.push(JSON.parse(String(init.body)));
    return new Promise<Response>(resolve => { reply = resolve; });
  });
  const request = { ...target, text, skill: 'novel-to-screenplay' as const };
  assert.deepEqual(conversion.startEpisodeConversion(request), { ok: true });
  assert.equal(chat.getChat().activeId, bound.id);
  assert.equal(chat.isChatSending(bound.id), true);
  const duplicate = conversion.startEpisodeConversion(request);
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.match(duplicate.message, /正在生成/);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].prompt.endsWith(`用户：${text}`));
  assert.ok(!calls[0].prompt.includes('旧对话不应混入直发'));
  const getMessages = () => chat.getChat().sessions.find(session => session.id === bound.id)!.messages;
  assert.deepEqual(getMessages().at(-1)?.target, target);
  assert.equal(getMessages().at(-1)?.text, text);
  const done = new Promise<void>(resolve => {
    const unsubscribe = chat.subscribeDrafts(() => {
      if (chat.isChatSending(bound.id)) return;
      unsubscribe();
      resolve();
    });
  });
  reply(Response.json({ ok: true, data: { text: '生成的剧本' } }));
  await done;
  assert.equal(getMessages().at(-1)?.text, '生成的剧本');
  assert.deepEqual(getMessages().at(-1)?.target, target);
});

test('总 prompt 超限或目标集已删除时拒绝，且不创建会话', () => {
  chat.resetChat();
  const series = studio.createSeries('长度预检');
  const target = { seriesId: series.id, episodeId: series.episodes[0].id };
  for (const [episodeId, text, expected] of [
    [target.episodeId, '文'.repeat(CHAT_PROMPT_LIMIT), /超过.*未截断/],
    ['deleted', '本集原文', /不存在/],
  ] as const) {
    const result = conversion.startEpisodeConversion({ ...target, episodeId, text, skill: 'screenplay-to-storyboard-json' });
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.message, expected);
  }
  assert.equal(chat.getChat().sessions.length, 0);
});

test('分镜预检为固定系统契约保留空间，刚好达标时保留完整剧本', () => {
  studio.setKey(studio.getStudio().settings.scriptProvider, 'fixture-key');
  const skill = 'screenplay-to-storyboard-json';
  const overhead = conversion.prepareChatSend('剧', skill, undefined, [], true).prompt.length - 1;
  const screenplay = '剧'.repeat(CHAT_PROMPT_LIMIT - storyboardOutputContract.length - overhead);
  const { prompt } = conversion.prepareChatSend(screenplay, skill, undefined, [], true);
  assert.ok(prompt.endsWith(`用户：${screenplay}`));
  assert.equal(prompt.length + storyboardOutputContract.length, CHAT_PROMPT_LIMIT);
  assert.throws(() => conversion.prepareChatSend(`${screenplay}尾`, skill, undefined, [], true), /超过.*未截断/);
});

test('生成消息的目标独立于会话重新绑定，存档不会截断原文', () => {
  chat.resetChat();
  const old = { seriesId: 'old', episodeId: 'one' };
  const session = chat.createSession('绑定', old);
  const text = '剧'.repeat(chat.MESSAGE_LIMIT - 2) + '\n ';
  chat.appendMessage(session.id, { role: 'user', text, target: old });
  chat.setSessionTarget(session.id, 'new', 'two');
  const saved = JSON.parse(values.get('manju-chat-v1')!).sessions[0];
  assert.equal(saved.episodeId, 'two');
  assert.deepEqual(saved.messages[0].target, old);
  assert.equal(saved.messages[0].text, text);
  assert.throws(() => chat.appendMessage(session.id, { role: 'assistant', text: text + '额' }), /上限/);
});

test('系列戏种随绑定生效，改绑不带上别的系列历史；分镜读取本集视觉', () => {
  studio.setKey(studio.getStudio().settings.scriptProvider, 'fixture-key');
  const a = studio.createSeries('甲系列');
  const b = studio.createSeries('乙系列');
  const first = { seriesId: a.id, episodeId: a.episodes[0].id };
  const second = { seriesId: b.id, episodeId: b.episodes[0].id };
  studio.updateSeries(a.id, { dramaMode: '甲的戏种' });
  studio.updateSeries(b.id, { dramaMode: '乙的戏种' });
  studio.updateEpisode(b.id, second.episodeId, { style: '乙剧集旧视觉' });
  const session = chat.createSession('改绑', first);
  chat.appendMessage(session.id, { role: 'assistant', text: '甲的上下文', target: first });
  chat.appendMessage(session.id, { role: 'assistant', text: '自由聊天历史' });
  chat.setSessionTarget(session.id, second.seriesId, second.episodeId);
  chat.appendMessage(session.id, { role: 'assistant', text: '乙的上下文', target: second });
  const history = chat.getChat().sessions.find(item => item.id === session.id)!.messages;
  const bound = conversion.prepareChatSend('继续', undefined, second, history).prompt;
  assert.match(bound, /【戏种与模式】\n乙的戏种/);
  assert.match(bound, /乙的上下文/);
  assert.doesNotMatch(bound, /甲的戏种|甲的上下文|自由聊天历史|乙剧集旧视觉/);
  const storyboard = conversion.prepareChatSend('原文', 'screenplay-to-storyboard-json', second, history, true).prompt;
  assert.match(storyboard, /【全局视觉与光影】\n乙剧集旧视觉/);
  assert.doesNotMatch(storyboard, /乙的上下文|全局空间布局/);
  const screenplay = conversion.prepareChatSend('原文', 'novel-to-screenplay', second, history, true).prompt;
  assert.match(screenplay, /乙的戏种/);
  assert.doesNotMatch(screenplay, /乙剧集旧视觉/);
  const unbound = conversion.prepareChatSend('继续', undefined, undefined, history).prompt;
  assert.match(unbound, /自由聊天历史/);
  assert.doesNotMatch(unbound, /【戏种与模式】|甲的上下文|乙的上下文/);
});

test('分镜转换采用锁定系列的 Skill 和当前视频模型限制；无绑定只读全局', () => {
  const settings = studio.getStudio().settings;
  const skill = 'screenplay-to-storyboard-json';
  try {
    studio.setSettings({ ...settings,
      videoProvider: 'minimax', models: { ...settings.models, minimax: { video: 'MiniMax-H3-Max' } },
      promptTemplates: { ...settings.promptTemplates, builtinSkills: { [skill]: '全局创作要求' } },
    });
    studio.setKey(settings.scriptProvider, 'fixture-key');
    const owner = studio.createSeries('生效模板范围');
    studio.updateSeries(owner.id, { promptConfig: { v: 3, overrides: { builtinSkills: { [skill]: '系列创作要求' } } } });
    const text = '保存的完整剧本';
    const bound = conversion.prepareChatSend(text, skill, { seriesId: owner.id, episodeId: owner.episodes[0].id }, [], true);
    assert.doesNotMatch(bound.prompt, /固定输出契约/);
    assert.ok(bound.prompt.endsWith(`用户：${text}`));
    assert.match(bound.prompt, /系列创作要求/);
    assert.doesNotMatch(bound.prompt, /全局创作要求/);
    assert.match(bound.prompt, /MiniMax-H3-Max.*5–15 秒的整数.*最多 9 张/);
    const unbound = conversion.prepareChatSend(text, skill, undefined, [], true);
    assert.match(unbound.prompt, /全局创作要求/);
    assert.doesNotMatch(unbound.prompt, /系列创作要求/);
  } finally { studio.setSettings(settings); }
});
