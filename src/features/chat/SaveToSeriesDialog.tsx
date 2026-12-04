import { useState } from 'react';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import type { Series } from '../../domain/series';
import { createSeries, getStudio, updateEpisode } from '../../store/studio';
import { episodeTargetLabel, getChat, resolveEpisodeTarget, setSessionTarget, type ChatMessage } from '../../store/chat';
import { Button, Field, Modal } from '../../components/Ui';

type Target = 'auto' | 'novel' | 'screenplay' | 'storyboard';
type Resolved = Exclude<Target, 'auto'>;

/**
 * 把聊天室里的一条回复落到系列/集里。
 *
 * 落点由内容决定，不靠用户猜：
 * - 有【镜头N：…】标记 → 剧本
 * - 是纯 JSON 且有 shots → 分镜原文（只备查，真落地要走「导入分镜」）
 * - 其它 → 小说
 * 允许手动改判：模型输出形态不一定规矩，人说了算。
 */
export function guessTarget(text: string): Resolved {
  if (/【镜头\s*\d+[:：]/.test(text)) return 'screenplay';
  const trimmed = text.trim();
  if ((trimmed.startsWith('{') || trimmed.startsWith('[')) && /"shots"/.test(trimmed)) return 'storyboard';
  return 'novel';
}

const labels: Record<Resolved, string> = {
  novel: '本集小说',
  screenplay: '本集剧本',
  storyboard: '本集分镜原文（仅备查，需另走导入）',
};

export default function SaveToSeriesDialog({ open, message, sessionId, series, onClose, onSaved }: {
  open: boolean;
  message: ChatMessage;
  sessionId: string;
  series: Series[];
  onClose: () => void;
  onSaved: (seriesId: string, episodeId: string) => void;
}) {
  const guessed = message.skill === 'novel' ? 'novel' : message.skill === 'novel-to-screenplay' ? 'screenplay' : guessTarget(message.text);
  const locked = !!message.target;
  const binding = resolveEpisodeTarget(series, message.target ?? getChat().sessions.find(item => item.id === sessionId));
  const [target, setTarget] = useState<Target>('auto');
  const [mode, setMode] = useState<'existing' | 'new'>(series.length ? 'existing' : 'new');
  const [seriesId, setSeriesId] = useState(binding?.series.id ?? '');
  const [episodeId, setEpisodeId] = useState(binding?.episode.id ?? '');
  const [newName, setNewName] = useState('');
  const resolved: Resolved = target === 'auto' ? guessed : target;
  const picked = series.find(item => item.id === (message.target?.seriesId ?? seriesId));
  const episodes = picked?.episodes ?? [];
  const episode = episodes.find(item => item.id === (message.target?.episodeId ?? episodeId));
  const field = resolved === 'storyboard' ? 'storyboardJson' : resolved;
  const existing = episode?.[field];
  const [confirmed, setConfirmed] = useState<{ episode: NonNullable<typeof episode>; field: string }>();
  const confirming = !!confirmed && confirmed.episode === episode && confirmed.field === field;
  const creating = !locked && mode === 'new';

  function save() {
    if (message.error || !message.text.trim()) return;
    if (creating) {
      const name = newName.trim() || '未命名系列';
      const created = createSeries(name);
      write(created.id, created.episodes[0].id, name, created.episodes[0].title);
      return;
    }
    if (!picked || !episode) return;
    const latest = resolveEpisodeTarget(getStudio().series, { seriesId: picked.id, episodeId: episode.id });
    if (!latest) { toast.error('目标剧集已不存在，没有保存。'); return; }
    if (latest.episode !== episode) { setConfirmed(undefined); toast.info('目标剧集已变更，请检查最新内容再确认。'); return; }
    if (existing && existing !== message.text && !confirming) { setConfirmed({ episode, field }); return; }
    write(picked.id, episode.id, picked.name, episode.title);
  }

  function write(toSeriesId: string, toEpisodeId: string, seriesName: string, episodeTitle: string) {
    const patch = resolved === 'novel' ? { novel: message.text }
      : resolved === 'screenplay' ? { screenplay: message.text }
        : { storyboardJson: message.text };
    // 空标题在分镜表顶栏很显眼：取第一行非 JSON 文本当标题，取不到就用系列名。
    const fallbackTitle = message.text.split('\n').map(line => line.trim())
      .find(line => line && !line.startsWith('{') && !line.startsWith('['))?.slice(0, 30);
    updateEpisode(toSeriesId, toEpisodeId, episodeTitle ? patch : { ...patch, ...(resolved === 'storyboard' ? {} : { title: fallbackTitle || seriesName }) });
    setSessionTarget(sessionId, toSeriesId, toEpisodeId);
    toast.success('已保存，可以到系列页继续');
    onSaved(toSeriesId, toEpisodeId);
  }

  return <Modal open={open} onClose={onClose} title="保存到系列" description="保存只写入文本，不会覆盖已导入的分镜镜头。">
    <form className="stack" onSubmit={event => { event.preventDefault(); save(); }}>
      <Field label="内容类型" hint={`自动判断为「${labels[guessed]}」，判断不对可以手动改。`}>
        <select value={target} onChange={event => { setTarget(event.target.value as Target); setConfirmed(undefined); }}>
          <option value="auto">自动判断（{labels[guessed]}）</option>
          {(Object.keys(labels) as Resolved[]).map(value => <option key={value} value={value}>{labels[value]}</option>)}
        </select>
      </Field>
      {!locked && <Field label="保存到" hint="选已有系列，或新建一个（会同时建好第 1 集）。">
        <select value={mode === 'new' ? '__new' : seriesId} onChange={event => {
          setConfirmed(undefined);
          if (event.target.value === '__new') { setMode('new'); return; }
          setMode('existing');
          setSeriesId(event.target.value);
          setEpisodeId('');
        }}>
          <option value="">请选择系列</option>
          {series.map(item => <option key={item.id} value={item.id}>{item.name}（{item.episodes.length} 集）</option>)}
          <option value="__new">+ 新建系列</option>
        </select>
      </Field>}
      {creating && <Field label="新系列名称"><input autoFocus value={newName} onChange={event => setNewName(event.target.value)} maxLength={60} placeholder="例如：断剑归门" /></Field>}
      {!locked && !creating && episodes.length > 0 && <Field label="保存到哪一集" hint={resolved === 'storyboard' ? '分镜原文不会直接生成本集镜头，请到剧集页用「导入分镜」。' : undefined}>
        <select value={episodeId} onChange={event => { setEpisodeId(event.target.value); setConfirmed(undefined); }}>
          <option value="">请选择剧集</option>
          {episodes.map(item => <option key={item.id} value={item.id}>第{item.number}集 {item.title}</option>)}
        </select>
      </Field>}
      {picked && episode && <p className="small muted">保存目标：{episodeTargetLabel(picked, episode)}{locked ? '（已锁定）' : ''}</p>}
      {locked && !episode && <p className="alert">目标剧集已不存在，无法保存这条消息。</p>}
      {!locked && !creating && picked && !episodes.length && <p className="small muted">这个系列还没有剧集，请先新增一集。</p>}
      {existing && existing !== message.text && <p className={confirming ? 'alert' : 'small muted'}>{confirming ? '请再次确认：' : ''}保存会覆盖{labels[resolved]}已有的内容，不会修改分镜镜头。</p>}
      <div className="row end">
        <Button type="button" variant="secondary" onClick={onClose}>取消</Button>
        <Button type="submit" disabled={(!creating && !episode) || message.error || !message.text.trim()}><Plus size={15} /> {confirming ? '确认覆盖并保存' : '保存'}</Button>
      </div>
    </form>
  </Modal>;
}