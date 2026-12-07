import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, FileJson, Upload } from 'lucide-react';
import { toast } from 'sonner';
import {
  parseStoryboardJsonText, previewImport, validateStoryboardJson,
  MAX_SHOTS, MIN_SHOTS, MAX_DURATION, MIN_DURATION, SUGGESTED_MAX_DURATION, SUGGESTED_MIN_DURATION,
} from '../../lib/storyboardJson';
import { applyImportedStoryboard, getStudio, useStudio } from '../../store/studio';
import { NEW_ASSET, planStoryboardAssetImport } from '../../domain/seriesAssetReuse';
import { episodeLabel, type Series } from '../../domain/series';
import AssetImagePreview from '../../components/AssetImagePreview';
import { AssetVersionCaption } from './SeriesAssetImportDialog';
import { episodeTargetLabel, resolveEpisodeTarget, type EpisodeTarget } from '../../store/chat';
import { modelFor } from '../../lib/endpoints';
import { validVideoDuration, videoDurationRange } from '../../../functions/generationRules';
import { Button, Field, Fold, Modal } from '../../components/Ui';

const SHOT_LABELS = '远景 / 全景 / 中景 / 近景 / 特写';

/**
 * 导入分镜：本产品唯一的人工入口。
 *
 * 三件事必须做到，否则用户会失去信任：
 * 1. 校验不通过时**不写任何东西**，把第几镜哪个字段一次列全；
 * 2. 覆盖已有镜头前必须明说会覆盖多少；
 * 3. 导入成功后把「补齐了什么」如实报出来，不假装一切都来自模型。
 */
export default function StoryboardImportDialog({ open, rawText, target, defaultTarget, chooseTarget = false, onClose, onImported }: {
  open: boolean;
  /** 从聊天室带进来的原文；为空则是空文件选择态。 */
  rawText?: string;
  target?: EpisodeTarget;
  defaultTarget?: EpisodeTarget;
  chooseTarget?: boolean;
  onClose: () => void;
  onImported: (seriesId: string, episodeId: string) => void;
}) {
  const studio = useStudio();
  const [selected, setSelected] = useState<Partial<EpisodeTarget>>(defaultTarget ?? {});
  const destination = target ?? selected;
  const { series, episode } = resolveEpisodeTarget(studio.series, destination) ?? {};
  const selectableSeries = studio.series.find(item => item.id === selected.seriesId);
  const [text, setText] = useState(rawText ?? '');
  const [selection, setSelection] = useState<{ seriesId: string; episodeId: string; text: string; choices: Map<string, string> }>();
  const [confirmation, setConfirmation] = useState<{ series: Series; selection: typeof selection; text: string }>();
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) { setText(rawText ?? ''); setSelection(undefined); setConfirmation(undefined); }
  }, [open, rawText, target?.seriesId, target?.episodeId]);

  const validation = useMemo(() => {
    if (!open || !text.trim()) return undefined;
    const parsed = parseStoryboardJsonText(text);
    return parsed.ok ? validateStoryboardJson(parsed.value, { screenplay: episode?.screenplay }) : { ok: false as const, issues: [parsed.issue] };
  }, [open, text, episode?.screenplay]);
  const result = validation?.ok ? validation.result : undefined;
  const issues = validation && !validation.ok ? validation.issues : [];
  const preview = result ? previewImport(result) : undefined;
  const choices = useMemo(() => selection && selection.seriesId === series?.id && selection.episodeId === episode?.id && selection.text === text
    ? selection.choices : new Map<string, string>(), [selection, series?.id, episode?.id, text]);
  const reuse = useMemo(() => series && episode && result ? planStoryboardAssetImport(series, episode, result, choices) : undefined,
    [series, episode, result, choices]);
  const pending = reuse?.matches.filter(match => match.status === 'choose').length ?? 0;
  const existing = episode?.shots.length ?? 0;
  const assets = reuse?.removed.length ?? 0;
  const overwrite = !!(existing || assets || episode?.storyboardJson || (result?.title && episode?.title && result.title !== episode.title));
  const confirming = !!confirmation && confirmation.series === series && confirmation.selection === selection && confirmation.text === text;
  const blocked = !episode || !series;
  const selectedModel = modelFor(studio.settings, studio.settings.videoProvider, 'video');
  const range = videoDurationRange(selectedModel);
  const durationWarnings = result?.shots.filter(shot => !validVideoDuration(shot.duration, selectedModel)) ?? [];

  function choose(assetId: string, value: string) {
    if (!series || !episode) return;
    const next = new Map(choices);
    if (value) next.set(assetId, value);
    else next.delete(assetId);
    setSelection({ seriesId: series.id, episodeId: episode.id, text, choices: next });
    setConfirmation(undefined);
  }

  async function pick(uploaded?: File) {
    if (!uploaded) return;
    if (uploaded.size > 2 * 1024 * 1024) { toast.error('文件超过 2MB，分镜 JSON 不该这么大。请检查是不是贴错了文件。'); return; }
    setText(await uploaded.text());
    toast.success(`已读入 ${uploaded.name}`);
  }

  function commit() {
    if (!result || !series || !episode || pending) return;
    const latest = resolveEpisodeTarget(getStudio().series, destination);
    if (!latest) { toast.error('目标剧集已不存在，没有导入。'); return; }
    if (latest.series !== series) { setConfirmation(undefined); toast.info('系列资产或目标剧集已变更，请检查最新预览再确认。'); return; }
    if (overwrite && !confirming) { setConfirmation({ series, selection, text }); return; }
    const applied = applyImportedStoryboard(series.id, episode.id, {
      ...result,
      storyboardJson: text,
    }, choices, series);
    if (!applied) { toast.error('目标剧集已不存在，没有导入。'); return; }
    toast.success(`已导入 ${result.shots.length} 镜${result.filledAssets.length ? `，补齐 ${result.filledAssets.length} 个资产` : ''}`);
    onImported(series.id, episode.id);
  }

  return <Modal open={open} onClose={onClose} wide title="导入分镜 JSON" description="粘贴或上传纯 JSON。校验不通过时不会写入任何内容。">
    <div className="stack import-dialog">
      {chooseTarget && !target && <>
        <Field label="目标系列"><select value={selectableSeries?.id ?? ''} onChange={event => {
          setSelected({ seriesId: event.target.value }); setConfirmation(undefined);
        }}>
          <option value="">请选择系列</option>
          {studio.series.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>
        <Field label="目标剧集"><select value={episode?.id ?? ''} disabled={!selectableSeries} onChange={event => {
          setSelected({ seriesId: selectableSeries?.id, episodeId: event.target.value }); setConfirmation(undefined);
        }}>
          <option value="">请选择剧集</option>
          {selectableSeries?.episodes.map(item => <option key={item.id} value={item.id}>第{item.number}集 {item.title}</option>)}
        </select></Field>
      </>}
      {!blocked ? <p className="small muted">导入目标：{episodeTargetLabel(series, episode)}{target ? '（已锁定）' : ''}</p>
        : <p className="alert">{target ? '目标剧集已不存在，无法导入。' : '请选择有效的系列和剧集，再导入分镜。'}</p>}

      <div className="import-source">
        <label className="field grow">
          <span>粘贴 JSON</span>
          <textarea rows={9} value={text} spellCheck={false} aria-label="分镜 JSON 正文"
            placeholder='{"title":"第1集 雪夜归人","assets":[...],"shots":[...]}'
            onChange={event => setText(event.target.value)} />
        </label>
        <div className="import-upload">
          <Button variant="outline" onClick={() => file.current?.click()}><Upload size={15} /> 选择 .json 文件</Button>
          <input ref={file} type="file" accept=".json,application/json" hidden aria-label="上传分镜 JSON 文件"
            onChange={event => { void pick(event.target.files?.[0]); event.target.value = ''; }} />
          <p className="small muted">只接受纯 JSON：不能有 Markdown 围栏，前后不能有解释文字。</p>
        </div>
      </div>

      {issues.length > 0 && <section className="panel stack import-issues">
        <div className="section-title"><h3 className="row"><AlertTriangle size={16} /> 校验未通过 · {issues.length} 项</h3><span className="small muted">改完自动重新校验</span></div>
        <ul className="issue-list">{issues.map((issue, index) => <li key={index}>
          {issue.shot > 0
            ? <><button type="button" className="text-button" onClick={() => { const node = document.getElementById(`import-shot-${issue.shot}`); node?.scrollIntoView({ behavior: 'smooth', block: 'center' }); node?.classList.add('shot-flash'); window.setTimeout(() => node?.classList.remove('shot-flash'), 1600); }}>第{issue.shot}镜</button><span className="muted"> · {issue.field} · </span></>
            : <span className="tag subtle">整份</span>}
          {issue.message}
        </li>)}</ul>
        <p className="small muted">允许的景别 {SHOT_LABELS}；单镜 {MIN_DURATION}–{MAX_DURATION} 秒（建议 {SUGGESTED_MIN_DURATION}–{SUGGESTED_MAX_DURATION} 秒）；镜数 {MIN_SHOTS}–{MAX_SHOTS}。</p>
      </section>}

      {preview && result && <section className="panel stack import-preview">
        <div className="section-title"><h3 className="row"><Check size={16} /> {pending ? '校验通过 · 请确认资产版本' : '校验通过 · 可以导入'}</h3><span className="small muted">{result.title ?? episode?.title}</span></div>
        <div className="import-stats">
          <span className="tag">人物 {preview.assetsByKind.character}</span>
          <span className="tag">场景 {preview.assetsByKind.scene}</span>
          <span className="tag">道具 {preview.assetsByKind.prop}</span>
          <span className="tag">{preview.shots.length} 镜</span>
          <span className="tag">共 {preview.totalDuration.toFixed(1)} 秒</span>
          {result.dialogueMismatches > 0 && <span className="tag warning">{result.dialogueMismatches} 句台词与剧本对不上</span>}
        </div>
        {preview.filledAssets.length > 0 && <p className="alert">补齐项：{preview.filledAssets.join('、')}。顶层登记里没有这些资产，已按镜头引用补出来，固定描述留空等你补写。</p>}
        {reuse && episode && reuse.matches.length > 0 && <Fold title="系列资产匹配" meta={`保留本集 ${reuse.matches.filter(match => match.status === 'local').length} 项 · 复用系列 ${reuse.matches.filter(match => match.status === 'reuse').length} 项 · 待选择 ${pending} 项 · 新建 ${reuse.matches.filter(match => match.status === 'new').length} 项`}>
          {reuse.matches.map(match => {
            const editable = match.candidates.length > 0 && (match.status === 'choose' || choices.has(match.asset.id));
            return <div key={match.asset.id} className="reuse-match">
              <div className="row wrap"><strong>{match.asset.name}</strong><span className="small muted">{match.status === 'local' ? '已保留本集版本' : match.status === 'reuse' && match.selected ? `复用${episodeLabel(match.selected.episode)}` : match.status === 'new' ? '按分镜新建' : '请选择版本'}</span></div>
              {editable && <Field label={`选择「${match.asset.name}」的版本`}><select value={match.selected?.key ?? (choices.get(match.asset.id) === NEW_ASSET ? NEW_ASSET : '')} onChange={event => choose(match.asset.id, event.target.value)}>
                <option value="">请选择版本</option>
                {match.candidates.map(candidate => <option key={candidate.key} value={candidate.key}>{candidate.episode.id === episode.id ? '本集版本' : episodeLabel(candidate.episode)} · {candidate.asset.name}（{candidate.asset.id}）</option>)}
                <option value={NEW_ASSET}>按分镜新建</option>
              </select></Field>}
              {(match.status === 'choose' ? match.candidates : match.selected ? [match.selected] : []).length > 0 && <div className="reuse-version-grid">
                {(match.status === 'choose' ? match.candidates : match.selected ? [match.selected] : []).map(candidate => <div key={candidate.key} className="reuse-version-card">
                  {candidate.asset.kind !== 'voice' && <AssetImagePreview name={candidate.asset.name} imageId={candidate.asset.imageId} />}
                  <span className="reuse-source-caption"><AssetVersionCaption candidate={candidate} local={candidate.episode.id === episode.id} /></span>
                </div>)}
              </div>}
            </div>;
          })}
        </Fold>}
        {pending > 0 && <p className="alert">展开「系列资产匹配」，为 {pending} 项资产选择版本后再导入。</p>}
        {!!reuse?.missingReferences.length && <p className="small muted">「{reuse.missingReferences.join('、')}」的图生图参考来源需要在本集重新挂载。</p>}
        {!!reuse?.ambiguousSpeakers.length && <p className="alert">第 {reuse.ambiguousSpeakers.join('、')} 镜的同名说话人需要核对。</p>}
        {preview.unknownAssetIds.length > 0 && <p className="alert">未登记的引用：{preview.unknownAssetIds.join('、')}。导入后请核对补齐资产的名称和描述。</p>}

        {durationWarnings.length > 0 && <p className="alert">当前视频模型 {selectedModel} 支持 {range.min}–{range.max} 秒整数时长。第 {durationWarnings.map(shot => shot.number).join('、')} 镜不符合，不阻止导入；生成视频前请调整时长或切换模型。</p>}
        <table className="shot-table import-table">
          <caption className="sr-only">导入预览</caption>
          <thead><tr><th scope="col">序号</th><th scope="col">画面</th><th scope="col">景别</th><th scope="col">时长</th><th scope="col">台词</th><th scope="col">资产</th></tr></thead>
          <tbody>{result.shots.map(shot => <tr key={shot.id} id={`import-shot-${shot.number}`}>
            <td>{shot.number}</td>
            <td className="truncate">{shot.visual}</td>
            <td>{shot.camera}</td>
            <td className={shot.duration < SUGGESTED_MIN_DURATION || shot.duration > SUGGESTED_MAX_DURATION ? 'warn-cell' : undefined}>{shot.duration}s</td>
            <td>{shot.dialogues.length}</td>
            <td>{shot.assetIds.length}</td>
          </tr>)}</tbody>
        </table>

        <Fold title="模型原文" meta={`${text.length} 字`}><pre className="import-raw">{text}</pre></Fold>
      </section>}

      {overwrite && result && <p className={confirming ? 'alert' : 'small muted'}>
        {confirming ? '请再次确认：' : ''}导入会替换本集的 {existing} 个镜头和分镜原文，移除 {assets} 项未保留的资产。
        {!!reuse?.removed.length && ` 移除：${reuse.removed.map(asset => asset.name).join('、')}。`}
        {result.title && episode?.title && result.title !== episode.title ? ` 剧集标题也会改为「${result.title}」。` : ''}
      </p>}

      <div className="row end">
        <Button variant="secondary" onClick={onClose}>取消</Button>
        {confirming && <Button variant="secondary" onClick={() => setConfirmation(undefined)}>我再想想</Button>}
        <Button onClick={commit} disabled={!result || blocked || pending > 0}>
          <FileJson size={15} /> {confirming ? '确认覆盖并导入' : overwrite ? '导入（会覆盖）' : '确认导入'}
        </Button>
      </div>
    </div>
  </Modal>;
}