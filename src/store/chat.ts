import { useSyncExternalStore } from 'react';
import { uid, type SkillId } from '../domain/types';
import type { Series } from '../domain/series';
import { CHAT_PROMPT_LIMIT } from '../../functions/generationRules';
import { ApiError, callApiStream, errorMessage, type credentials } from '../lib/api';
import { chatSkills, STORYBOARD_CHAT_SKILL } from '../lib/skills';
import { finishJob, startJob, updateJob } from './jobs';

export type EpisodeTarget = { seriesId: string; episodeId: string };

export function resolveEpisodeTarget(series: Series[], target?: Partial<EpisodeTarget> | null) {
  const owner = series.find(item => item.id === target?.seriesId);
  const episode = owner?.episodes.find(item => item.id === target?.episodeId);
  return owner && episode ? { series: owner, episode } : undefined;
}

export function episodeTargetLabel(series: Series, episode: Series['episodes'][number]) {
  return `${series.name} · 第${episode.number}集${episode.title ? ` ${episode.title}` : ''}`;
}

/**
 * 聊天室会话。
 *
 * 只存文本：视频仍然只存链接与文件名，刷新后需要重新导入（旧规则不变）。
 * 会话与「系列」解耦——聊天室里可以自由对话、可以对着某集写，但不强制绑定。
 */
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  /** 正文。助手回复可能是小说、剧本或分镜 JSON。 */
  text: string;
  createdAt: string;
  /** 这条回复是用哪个 Skill 产出的；空表示自由对话。 */
  skill?: SkillId;
  /** 失败标记：失败的消息也要留在会话里，用户才知道刚才发生了什么。 */
  error?: boolean;
  /** 发送时明确选定的落点；之后切会话或重新绑定都不会改变。 */
  target?: EpisodeTarget;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  /** 本会话当前选中的 Skill；空表示「不选」。下拉选择跟随会话保存。 */
  skill?: SkillId;
  /** 保存到系列时记下的落点，方便再次保存时默认选它。 */
  seriesId?: string;
  episodeId?: string;
}

const STORAGE_KEY = 'manju-chat-v1';
/** 会话数量上限：聊天记录是文本，但也不能无限增长。 */
const SESSION_LIMIT = 50;
/** 单条消息上限（字符）：分镜 JSON 会长，小说也长，给足但仍设上限。 */
export const MESSAGE_LIMIT = CHAT_PROMPT_LIMIT;

interface ChatState {
  sessions: ChatSession[];
  activeId: string | null;
  storageError: string | null;
}

function load(): ChatState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { sessions: [], activeId: null, storageError: null };
    const parsed = JSON.parse(raw) as Partial<ChatState>;
    if (!Array.isArray(parsed.sessions)) return { sessions: [], activeId: null, storageError: null };
    const sessions = parsed.sessions.filter(session => session && typeof session.id === 'string' && Array.isArray(session.messages));
    const activeId = sessions.some(session => session.id === parsed.activeId) ? parsed.activeId ?? null : null;
    return { sessions, activeId, storageError: null };
  } catch {
    // 会话是附带内容，坏掉不该让整个工作台停摆：重置会话，但明确告知。
    return { sessions: [], activeId: null, storageError: '聊天记录无法读取，已重置为空白会话；作品数据不受影响。' };
  }
}

let state: ChatState = load();
const listeners = new Set<() => void>();
function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ sessions: state.sessions, activeId: state.activeId }));
    if (state.storageError?.startsWith('聊天记录无法读取')) state = { ...state, storageError: null };
  } catch {
    state = { ...state, storageError: '本地空间不足或浏览器禁止存储，聊天记录尚未保存。' };
  }
}
function emit() {
  persist();
  listeners.forEach(listener => listener());
}

export function getChat() { return state; }
export function useChat() {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener); }, getChat);
}

export function createSession(title = '新对话', target?: EpisodeTarget): ChatSession {
  const date = new Date().toISOString();
  const session: ChatSession = { id: uid(), title, createdAt: date, updatedAt: date, messages: [], ...target };
  const sessions = [session, ...state.sessions];
  state = { ...state, sessions: sessions.slice(0, SESSION_LIMIT), activeId: session.id };
  for (const removed of sessions.slice(SESSION_LIMIT)) forgetChatRuntime(removed.id);
  emit();
  return session;
}

export function openSession(id: string) {
  if (!state.sessions.some(session => session.id === id)) return;
  state = { ...state, activeId: id };
  emit();
}

export function deleteSession(id: string) {
  const sessions = state.sessions.filter(session => session.id !== id);
  state = { ...state, sessions, activeId: state.activeId === id ? null : state.activeId };
  forgetChatRuntime(id);
  emit();
}

export function renameSession(id: string, title: string) {
  const value = title.trim().slice(0, 60);
  state = { ...state, sessions: state.sessions.map(session => session.id === id ? { ...session, title: value || session.title } : session) };
  emit();
}

/** 当前会话；没有就顺手建一个，聊天室一打开就能直接输入。 */
export function ensureSession(): ChatSession {
  const current = state.sessions.find(session => session.id === state.activeId);
  if (current) return current;
  return createSession();
}

export function setSessionSkill(id: string, skill: SkillId | undefined) {
  state = { ...state, sessions: state.sessions.map(session => session.id === id ? { ...session, skill, updatedAt: new Date().toISOString() } : session) };
  emit();
}

export function setSessionTarget(id: string, seriesId: string | undefined, episodeId: string | undefined) {
  state = { ...state, sessions: state.sessions.map(session => session.id === id ? { ...session, seriesId, episodeId, updatedAt: new Date().toISOString() } : session) };
  emit();
}

export function appendMessage(id: string, message: Omit<ChatMessage, 'id' | 'createdAt'>): ChatMessage {
  if (message.text.length > MESSAGE_LIMIT) throw new RangeError('聊天消息超过保存上限');
  const full: ChatMessage = { ...message, id: uid(), createdAt: new Date().toISOString() };
  state = {
    ...state,
    sessions: state.sessions.map(session => {
      if (session.id !== id) return session;
      const messages = [...session.messages, full];
      // 第一条用户消息自动成为会话标题，省掉一次重命名。
      const title = session.messages.length === 0 && message.role === 'user'
        ? message.text.trim().replace(/\s+/g, ' ').slice(0, 24) || session.title
        : session.title;
      return { ...session, messages, title, updatedAt: full.createdAt };
    }),
  };
  emit();
  return full;
}

/**
 * 流式过程中的半截正文：只活在内存里，不写 localStorage。
 * 逐字落盘会每一帧序列化整份会话，而且在生成中途刷新会留下半句话。
 *
 * 按会话分开存：两三个会话同时跑是正常用法，共用一个槽位会让后开始的那条
 * 直接把前一条的字覆盖掉，而且切换会话时看到的是别人的正文。
 */
const drafts = new Map<string, { messageId: string; text: string; source?: ChatMessage }>();
const draftListeners = new Set<() => void>();
function emitDrafts() { draftListeners.forEach(listener => listener()); }
export function subscribeDrafts(listener: () => void) {
  draftListeners.add(listener);
  return () => { draftListeners.delete(listener); };
}
/** 某个会话当前正在流的那条消息；没有就返回 null。 */
export function draftFor(sessionId: string | null | undefined) {
  return (sessionId && drafts.get(sessionId)) || null;
}
export function useDraft(sessionId: string | null | undefined) {
  return useSyncExternalStore(
    subscribeDrafts,
    () => draftFor(sessionId),
    () => draftFor(sessionId),
  );
}
export function setDraft(sessionId: string, messageId: string, text: string, source?: ChatMessage) {
  drafts.set(sessionId, { messageId, text, ...(source ? { source } : {}) });
  emitDrafts();
}
export function clearDraft(sessionId: string) {
  if (drafts.delete(sessionId)) emitDrafts();
}
/** 流结束：把最终正文一次性写进会话并清掉草稿。 */
export function commitDraft(sessionId: string, messageId: string, text: string, error = false) {
  drafts.delete(sessionId);
  emitDrafts();
  updateMessage(sessionId, messageId, error ? { text, error: true } : { text });
}

/** 撤掉占位消息：生成彻底失败且一个字都没流出来时用，避免留下空气泡。 */
export function removeMessage(sessionId: string, messageId: string) {
  state = {
    ...state,
    sessions: state.sessions.map(session => session.id === sessionId
      ? { ...session, messages: session.messages.filter(message => message.id !== messageId) }
      : session),
  };
  emit();
}

/** 流式/追加更新最后一条助手消息（本次实现是一次性写入，保留这个口子便于以后接流式）。 */
export function updateMessage(sessionId: string, messageId: string, patch: Partial<Pick<ChatMessage, 'text' | 'error'>>) {
  if ((patch.text?.length ?? 0) > MESSAGE_LIMIT) throw new RangeError('聊天消息超过保存上限');
  state = {
    ...state,
    sessions: state.sessions.map(session => session.id === sessionId
      ? { ...session, messages: session.messages.map(message => message.id === messageId ? { ...message, ...patch } : message) }
      : session),
  };
  emit();
}

/** 把一条助手消息的正文推进某个系列/集的落点（小说或剧本）。 */
export function markSavedTo(sessionId: string, seriesId: string, episodeId: string) {
  setSessionTarget(sessionId, seriesId, episodeId);
}

export type ChatSend = { text: string; prompt: string; skill?: SkillId; target?: EpisodeTarget; auth: ReturnType<typeof credentials> };

type ComposerState = {
  text: string;
  failure?: { message: string; hint?: string };
  controller?: AbortController;
};
// 跟随会话而不是页面：路由卸载只取消订阅，不中断请求，也不丢输入。
const composers = new Map<string, ComposerState>();
const emptyComposer: ComposerState = { text: '' };
function composerFor(id: string) { return composers.get(id) ?? emptyComposer; }
function patchComposer(id: string, patch: Partial<ComposerState>) {
  composers.set(id, { ...composerFor(id), ...patch });
  emitDrafts();
}
export function useChatComposer(id: string) {
  return useSyncExternalStore(subscribeDrafts, () => composerFor(id));
}
export function setChatInput(id: string, text: string) { patchComposer(id, { text }); }
export function setChatFailure(id: string, failure: ComposerState['failure']) { patchComposer(id, { failure }); }
export function isChatSending(id: string) { return Boolean(composerFor(id).controller); }
export function stopChatSend(id: string) { composerFor(id).controller?.abort(); }

function forgetChatRuntime(id: string) {
  stopChatSend(id);
  composers.delete(id);
  drafts.delete(id);
  // 删除、淘汰与重置会话都会随后 emit()，让页面切到新的会话快照。
}

export async function runChatSend(id: string, { text, prompt, skill, target, auth }: ChatSend, fromComposer = false) {
  if (isChatSending(id) || !state.sessions.some(item => item.id === id)) return;
  const controller = new AbortController();
  patchComposer(id, { controller, failure: undefined, ...(fromComposer ? { text: '' } : {}) });
  const name = chatSkills.find(item => item.id === skill)?.name;
  const jobId = startJob({ kind: 'script', label: name ? `${name} · 生成中` : '聊天生成中' });
  const messageId = uid();
  try {
    const source = appendMessage(id, { role: 'user', text, skill, target });
    updateJob(jobId, { detail: `模型 ${auth.model} 正在生成` });
    let started = false;
    const data = await callApiStream('chat', { ...auth, prompt, skill: skill === STORYBOARD_CHAT_SKILL ? skill : undefined }, accumulated => {
      if (accumulated.length > MESSAGE_LIMIT) throw new ApiError('chat_output_too_long');
      if (!started) { started = true; updateJob(jobId, { detail: '已收到首段，正在续写' }); }
      setDraft(id, messageId, accumulated, source);
    }, controller.signal);
    if (controller.signal.aborted) throw new ApiError('request_aborted');
    appendMessage(id, { role: 'assistant', text: data.text, skill, target });
    finishJob(jobId, 'done');
  } catch (caught) {
    const error = caught instanceof ApiError ? caught : new ApiError('internal_error', 0, undefined, errorMessage(caught));
    if (composerFor(id).controller === controller) {
      const message = errorMessage(error);
      const partial = draftFor(id)?.text.trim();
      const suffix = `\n\n（输出中断：${message}）`;
      // 半截只留在聊天中供排查，不给保存、导入或继续转换的入口。
      appendMessage(id, { role: 'assistant', text: partial ? `${partial.slice(0, MESSAGE_LIMIT - suffix.length)}${suffix}` : `这次生成没有完成：${message}`, error: true, skill, target });
      patchComposer(id, { failure: { message, hint: error.hint }, text: composerFor(id).text.trim() ? composerFor(id).text : text });
    }
    finishJob(jobId, controller.signal.aborted ? 'canceled' : 'failed', error.code);
  } finally {
    if (composerFor(id).controller === controller) {
      clearDraft(id);
      patchComposer(id, { controller: undefined });
    }
  }
}

/** 仅供测试：清空会话状态。 */
export function resetChat() {
  for (const id of composers.keys()) forgetChatRuntime(id);
  drafts.clear();
  state = { sessions: [], activeId: null, storageError: null };
  emit();
}