import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, FileJson, MessageSquarePlus, MessagesSquare, Send, Trash2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import type { SkillId } from '../../domain/types';
import { useStudio } from '../../store/studio';
import { createSession, deleteSession, ensureSession, isChatSending, openSession, resolveEpisodeTarget, episodeTargetLabel, runChatSend, setChatFailure, setChatInput, setSessionSkill, setSessionTarget, stopChatSend, useChat, useChatComposer, useDraft, type ChatMessage, type EpisodeTarget } from '../../store/chat';
import { chatSkills } from '../../lib/skills';
import { ApiError, errorMessage } from '../../lib/api';
import { prepareChatSend, type ConversionSkill } from './conversion';
import { Button, ErrorNote, copyText } from '../../components/Ui';
import { parseStoryboardJsonText, previewImport, validateStoryboardJson } from '../../lib/storyboardJson';
import StoryboardImportDialog from '../episode/StoryboardImportDialog';
import SaveToSeriesDialog from './SaveToSeriesDialog';

/** 三个快捷入口与 Skill 下拉是同一件事：选技能 = 用这个 Skill 发下一条。 */
const quickActions: { id: SkillId; label: string; hint: string }[] = [
  { id: 'novel', label: '生成小说', hint: '按集写 1500–2500 字，60–90 秒成片' },
  { id: 'novel-to-screenplay', label: '小说生剧本', hint: '只压缩，不新增人物与场景' },
  { id: 'screenplay-to-storyboard-json', label: '剧本生分镜 JSON', hint: '纯 JSON，导入后成为本集分镜' },
];

/**
 * 一条助手消息能做什么，取决于它看起来是什么。
 * 分镜 JSON 的识别是「严格的」：必须是纯 JSON 且能过校验，否则不给「导入」按钮——
 * 给了按钮又点不动，比不给更糟。
 */
type ReplyKind = 'json' | 'text' | 'invalid-json';

function classifyReply(message: ChatMessage): ReplyKind {
  if (message.role !== 'assistant' || message.error || !message.text.trim()) return 'text';
  if (message.skill === 'screenplay-to-storyboard-json') {
    const parsed = parseStoryboardJsonText(message.text);
    return parsed.ok && validateStoryboardJson(parsed.value).ok ? 'json' : 'invalid-json';
  }
  // 用户没选 Skill、但模型回了 JSON，也允许直接导入（聊天室本来就是自由对话）。
  const trimmed = message.text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = parseStoryboardJsonText(trimmed);
    return parsed.ok && validateStoryboardJson(parsed.value).ok ? 'json' : 'text';
  }
  return 'text';
}

export default function ChatPage({ navigate }: { navigate: (route: string) => void }) {
  const chat = useChat();
  const studio = useStudio();
  const session = chat.sessions.find(item => item.id === chat.activeId) ?? ensureSession();
  const { text: draft, failure, controller } = useChatComposer(session.id);
  const setDraft = (text: string) => setChatInput(session.id, text);
  // 只认当前会话自己的流：别的会话在跑，不该把进度画到这里，也不该锁住这里的输入。
  const streaming = useDraft(session.id) ?? undefined;
  const busy = Boolean(controller);
  const [importing, setImporting] = useState<{ message: ChatMessage; sessionId: string; defaultTarget?: EpisodeTarget }>();
  const [saving, setSaving] = useState<{ message: ChatMessage; sessionId: string }>();
  const bottom = useRef<HTMLDivElement>(null);

  const skill = session.skill;
  const activeSkill = chatSkills.find(item => item.id === skill);
  const series = studio.series;
  const binding = resolveEpisodeTarget(series, session);
  const boundTarget = binding ? { seriesId: binding.series.id, episodeId: binding.episode.id } : undefined;

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [session.id, session.messages.length, busy]);

  function send(text: string, selected = skill, messageTarget = boundTarget, fromComposer = true) {
    if (!text.trim() || isChatSending(session.id)) return;
    try {
      const standalone = selected === 'novel-to-screenplay' || selected === 'screenplay-to-storyboard-json';
      const prepared = prepareChatSend(text, selected, messageTarget, session.messages, standalone);
      if (!fromComposer) setSessionSkill(session.id, selected);
      void runChatSend(session.id, prepared, fromComposer);
    } catch (error) { setChatFailure(session.id, { message: errorMessage(error), hint: error instanceof ApiError ? error.hint : undefined }); }
  }

  const sessions = chat.sessions;
  return <div className="stack chat-page">
    <header className="page-heading chat-head">
      <div className="page-heading-title">
        <h1>聊天室<span className="accent">。</span></h1>
        <p className="muted">写小说 → 生剧本 → 生分镜 JSON，确认目标剧集后，再保存内容或导入分镜。</p>
      </div>
    </header>

    <section className="chat-shell">
      <aside className="chat-rail" aria-label="最近会话">
        <div className="chat-rail-head">
          <h2>最近会话</h2>
          <button className="icon-button" aria-label="新建会话" onClick={() => createSession()}><MessageSquarePlus size={16} /></button>
        </div>
        {sessions.length === 0
          ? <p className="small muted chat-rail-empty">还没有会话。直接在下面对话框开始，第一条消息会成为会话标题。</p>
          : <ul className="chat-rail-list">{sessions.map(item => <li key={item.id}>
            <button className={`chat-rail-item ${item.id === session.id ? 'is-active' : ''}`} onClick={() => openSession(item.id)}>
              <span className="chat-rail-title">{item.title}</span>
              <span className="chat-rail-meta">{item.messages.length} 条 · {new Date(item.updatedAt).toLocaleDateString('zh-CN')}</span>
            </button>
            <button className="icon-button chat-rail-delete" aria-label={`删除会话 ${item.title}`} onClick={() => deleteSession(item.id)}><Trash2 size={14} /></button>
          </li>)}</ul>}
      </aside>

      <div className="chat-main">
        <div className="chat-scroller" role="log" aria-live="polite">
          {session.messages.length === 0
            ? <div className="chat-welcome">
              <span className="chat-mark"><MessagesSquare size={26} strokeWidth={1.4} /></span>
              <h2>从一个念头开始</h2>
              <p className="muted">选一个 Skill，或什么都不选直接聊。分镜 JSON 是唯一能导进某一集的格式。</p>
              <div className="chat-quick">
                {quickActions.map(action => <button key={action.id} className="chat-quick-item" onClick={() => { setSessionSkill(session.id, action.id); setDraft(''); }}>
                  <strong>{action.label}</strong>
                  <span className="muted">{action.hint}</span>
                </button>)}
              </div>
            </div>
            : session.messages.map(message => {
              const kind = classifyReply(message);
              const complete = message.role === 'assistant' && !message.error && !!message.text.trim();
              const locked = resolveEpisodeTarget(series, message.target);
              const label = message.target ? (locked ? episodeTargetLabel(locked.series, locked.episode) : '目标剧集已删除') : undefined;
              const nextSkill: ConversionSkill | undefined = complete && kind === 'text'
                ? message.skill === 'novel' ? 'novel-to-screenplay' : message.skill === 'novel-to-screenplay' ? 'screenplay-to-storyboard-json' : undefined
                : undefined;
              return <MessageBubble key={message.id} message={message} targetLabel={label}
                onCopy={() => void copyText(message.text)}
                onSave={complete && kind === 'text' ? () => setSaving({ message, sessionId: session.id }) : undefined}
                onImport={kind === 'json' ? () => setImporting({ message, sessionId: session.id, defaultTarget: boundTarget }) : undefined}
                onConvert={nextSkill && !busy ? () => {
                  const target = message.target ?? boundTarget;
                  if (!target) { toast.info('请先用「保存到系列」选择目标剧集，再转换。'); return; }
                  send(message.text, nextSkill, target, false);
                } : undefined}
                conversionLabel={nextSkill === 'novel-to-screenplay' ? '小说生剧本' : '剧本生分镜 JSON'}
                invalidJson={kind === 'invalid-json'} />;
            })}
          {streaming?.source && <MessageBubble key={streaming.messageId} message={{ ...streaming.source!, id: streaming.messageId, role: 'assistant', text: streaming.text }} streaming />}
          {busy && !streaming && <div className="chat-thinking" role="status"><span className="animate-pulse">模型正在写…</span><small className="muted">{activeSkill ? `Skill：${activeSkill.name}` : '自由对话'}</small></div>}
          <div ref={bottom} />
        </div>

        {failure && <div className="chat-failure"><ErrorNote message={failure.message} hint={failure.hint} /></div>}

        <form className="chat-composer" onSubmit={event => { event.preventDefault(); void send(draft); }}>
          <div className="chat-composer-top">
            <label className="chat-skill">
              <span className="small muted">Skill</span>
              <select value={skill ?? ''} disabled={busy} onChange={event => setSessionSkill(session.id, (event.target.value || undefined) as SkillId | undefined)}>
                <option value="">不选 · 自由对话</option>
                {chatSkills.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            {activeSkill && <span className="tag">已选 · {activeSkill.name}</span>}
            <span className="small muted chat-composer-hint">{activeSkill ? activeSkill.description : '不套任何 Skill，模型按你的话直接回答'}</span>
          </div>
          {(binding || session.episodeId) && <p className="small muted">{binding ? `会话绑定：${episodeTargetLabel(binding.series, binding.episode)}` : '会话绑定的剧集已不存在'}</p>}
          <textarea className="chat-input" value={draft} disabled={busy}
            aria-label="聊天输入"
            placeholder={skill === 'novel' ? '一句话设定，或「继续」接着写……' : skill === 'novel-to-screenplay' ? '粘贴本集小说全文……' : skill === 'screenplay-to-storyboard-json' ? '粘贴本集剧本全文……' : '想写什么故事？'}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void send(draft); } }} />
          <div className="chat-composer-bottom">
            <span className="small muted">Ctrl / ⌘ + Enter 发送</span>
            <div className="row tight">
              {busy && <Button type="button" variant="outline" size="sm" onClick={() => stopChatSend(session.id)}>停止等待</Button>}
              <Button type="submit" disabled={busy || !draft.trim()}><Send size={15} /> 发送</Button>
            </div>
          </div>
        </form>
      </div>
    </section>

    {importing && <StoryboardImportDialog
      open
      rawText={importing.message.text}
      target={importing.message.target}
      defaultTarget={importing.defaultTarget}
      chooseTarget={!importing.message.target}
      onClose={() => setImporting(undefined)}
      onImported={(seriesId, episodeId) => {
        setSessionTarget(importing.sessionId, seriesId, episodeId);
        setImporting(undefined);
        navigate(`library/${seriesId}/${episodeId}`);
      }} />}
    {saving && <SaveToSeriesDialog open message={saving.message} sessionId={saving.sessionId} series={series} onClose={() => setSaving(undefined)} onSaved={() => setSaving(undefined)} />}
  </div>;
}

function MessageBubble({ message, streaming, onCopy, onSave, onImport, invalidJson, targetLabel, onConvert, conversionLabel }: {
  message: ChatMessage;
  streaming?: boolean;
  onCopy?: () => void;
  onSave?: () => void;
  onImport?: () => void;
  invalidJson?: boolean;
  targetLabel?: string;
  onConvert?: () => void;
  conversionLabel?: string;
}) {
  const isUser = message.role === 'user';
  const skill = chatSkills.find(item => item.id === message.skill);
  const json = useMemo(() => {
    if (!onImport && !invalidJson) return undefined;
    const parsed = parseStoryboardJsonText(message.text);
    if (!parsed.ok) return undefined;
    const outcome = validateStoryboardJson(parsed.value);
    return outcome.ok ? previewImport(outcome.result) : undefined;
  }, [message.text, onImport, invalidJson]);

  return <article className={`chat-msg ${isUser ? 'is-user' : 'is-assistant'} ${message.error ? 'is-error' : ''} ${streaming ? 'is-streaming' : ''}`}>
    <div className="chat-msg-meta">
      <span>{isUser ? '我' : '模型'}</span>
      {skill && <span className="tag subtle">{skill.name}</span>}
      {targetLabel && <span className="tag subtle">目标：{targetLabel}</span>}
      <time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</time>
    </div>
    <div className="chat-msg-body">
      {onImport && json
        ? <div className="chat-json-summary">
          <div className="row between wrap"><strong>这是一份可导入的分镜 JSON</strong><span className="tag success"><Check size={12} /> 校验通过</span></div>
          <p className="small muted">{json.assetsByKind.character} 人物 · {json.assetsByKind.scene} 场景 · {json.assetsByKind.prop} 道具 · {json.shots.length} 镜 · 共 {json.totalDuration} 秒</p>
          {json.filledAssets.length > 0 && <p className="small muted">补齐项：{json.filledAssets.join('、')}（顶层登记里没有，导入时会自动补出来）</p>}
          <pre className="chat-json-raw">{message.text.length > 1200 ? `${message.text.slice(0, 1200)}…` : message.text}</pre>
        </div>
        : <div className="chat-msg-text">{message.text}</div>}
      {invalidJson && <p className="small muted chat-json-warn">这段内容被标记为分镜 JSON，但不是合格的纯 JSON 或未通过校验，所以没有给「导入」按钮。可以让模型重新输出，或复制出来手工修。</p>}
    </div>
    <div className="chat-msg-actions">
      {onCopy && <button className="chat-action" onClick={onCopy}><Copy size={13} /> 复制全文</button>}
      {onSave && <button className="chat-action" onClick={onSave}><ArrowUpRight size={13} /> 保存到系列</button>}
      {onImport && <button className="chat-action chat-action-primary" onClick={onImport}><FileJson size={13} /> 导入分镜</button>}
      {onConvert && <button className="chat-action" onClick={onConvert}><Wand2 size={13} /> {conversionLabel}</button>}
    </div>
  </article>;
}

export { Wand2 };