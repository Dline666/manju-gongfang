import { CHAT_PROMPT_LIMIT, GENERATION_BODY_LIMIT, VIDEO_ATTACHMENT_LIMIT, videoDurationRange } from '../../../functions/generationRules';
import { chatPromptLength } from '../../../functions/storyboardContract';
import type { SkillId } from '../../domain/types';
import { ApiError, credentials, encodeApiBody, errorMessage } from '../../lib/api';
import { modelFor } from '../../lib/endpoints';
import { effectiveTemplateSet, withSeriesSetup } from '../../lib/promptScope';
import { seriesPromptBlocks } from '../../lib/seriesPrompt';
import { chatSkillBlock, STORYBOARD_CHAT_SKILL } from '../../lib/skills';
import { createSession, getChat, isChatSending, openSession, resolveEpisodeTarget, runChatSend, setSessionSkill, type ChatSend, type ChatSession, type EpisodeTarget } from '../../store/chat';
import { getStudio } from '../../store/studio';

export type ConversionSkill = 'novel-to-screenplay' | 'screenplay-to-storyboard-json';
type EpisodeConversion = EpisodeTarget & { skill: ConversionSkill; text: string };

export function prepareChatSend(text: string, skill?: SkillId, target?: EpisodeTarget, history: ChatSession['messages'] = [], conversion = false): ChatSend {
  if (!text.trim()) throw new Error('没有可发送的原文。');
  const studio = getStudio();
  const resolved = resolveEpisodeTarget(studio.series, target);
  if (target && !resolved) throw new Error('目标剧集已不存在，请重新选择后再发送。');
  const series = resolved?.series;
  const global = studio.settings.promptTemplates;
  const templates = effectiveTemplateSet(series ?? {}, global);
  const block = chatSkillBlock(skill, templates.builtinSkills ?? global?.builtinSkills, templates.disabledBuiltinSkills ?? global?.disabledBuiltinSkills);
  const kind = skill === STORYBOARD_CHAT_SKILL || skill === 'storyboard' ? 'director' : 'chat';
  const setup = resolved ? withSeriesSetup(resolved.episode, resolved.series) : { style: '', assets: [] };
  const constraints = seriesPromptBlocks(setup, kind, global).map(item => item.text);
  const context = conversion ? '' : history.filter(message => message.target?.seriesId === series?.id && !message.error && message.text.trim()).slice(-6)
    .map(message => `${message.role === 'user' ? '用户' : '助手'}：${message.text.slice(0, 4000)}`).join('\n\n');
  let modelConstraints = '';
  if (skill === 'screenplay-to-storyboard-json') {
    const model = modelFor(studio.settings, studio.settings.videoProvider, 'video');
    const { min, max } = videoDurationRange(model);
    modelConstraints = `【当前视频模型约束】${model}：每镜 duration 必须是 ${min}–${max} 秒的整数，台词需在时长内说完并留 0.3 秒余量；单镜实际发送的图片附件最多 ${VIDEO_ATTACHMENT_LIMIT} 张，优先保留关键参考。`;
  }
  const prompt = [...constraints, block, modelConstraints, context, `用户：${text}`].filter(Boolean).join('\n\n---\n\n');
  const length = chatPromptLength(prompt, skill);
  if (length > CHAT_PROMPT_LIMIT) {
    throw new ApiError('chat_prompt_too_long', 0, undefined, undefined,
      `本次请求（含规则和上下文）共 ${length} 字符，超过 ${CHAT_PROMPT_LIMIT} 字符上限。原文未截断、请求未发送。请缩短后再试。`);
  }
  const auth = credentials(studio.settings.scriptProvider, 'script');
  const bytes = new TextEncoder().encode(encodeApiBody('chat', { ...auth, prompt, skill: skill === STORYBOARD_CHAT_SKILL ? skill : undefined })).byteLength;
  if (bytes > GENERATION_BODY_LIMIT) {
    throw new ApiError('request_too_large', 0, undefined, undefined, '本次聊天请求超过 16 MiB，原文未截断、请求未发送。请缩短原文或 Skill 后再试。');
  }
  return { text, prompt, skill, target, auth };
}

// 直接发到会话，不等聊天室挂载，也不在刷新后重发。
export function startEpisodeConversion({ seriesId, episodeId, skill, text }: EpisodeConversion): { ok: true } | { ok: false; message: string } {
  const target = { seriesId, episodeId };
  try {
    const send = prepareChatSend(text, skill, target, [], true);
    const chat = getChat();
    const current = chat.sessions.find(session => session.id === chat.activeId && session.seriesId === seriesId && session.episodeId === episodeId);
    const bound = current ?? chat.sessions.find(session => session.seriesId === seriesId && session.episodeId === episodeId) ?? createSession('新对话', target);
    if (isChatSending(bound.id)) return { ok: false, message: '该剧集的会话正在生成，请等本次完成或到聊天室停止等待后再转换。' };
    setSessionSkill(bound.id, skill);
    openSession(bound.id);
    void runChatSend(bound.id, send);
    return { ok: true };
  } catch (error) { return { ok: false, message: errorMessage(error) }; }
}
