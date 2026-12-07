import { useEffect, useMemo, useState, Fragment, type DragEvent } from 'react';
import {
  ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Copy, Film, Image as ImageIcon, ImageDown, ImagePlus, Layers, ListChecks, Maximize2,
  MoreHorizontal, Plus, Settings2, Sparkles, Trash2, Upload, Wand2, Mic, X,
} from 'lucide-react';
import { toast } from 'sonner';
import AssetImagePreview from '../../components/AssetImagePreview';
import { shotAssetIds } from '../../domain/assetUsage';
import type { Asset, Settings, Shot } from '../../domain/types';
import { speakerName, uid } from '../../domain/types';
import { episodeLabel, type Episode, type Series } from '../../domain/series';
import { deleteAsset, getStudio, hasMediaReference, restoreAssetDeletion, updateEpisode, useStudio } from '../../store/studio';
import { finishJob, startJob, updateJob } from '../../store/jobs';
import { getMedia, isMediaMissing, scheduleRemoveMedia, useMediaUrl, useMediaVersion, useVideo } from '../../store/media';
import { attachmentRoleLabels, MAX_ATTACHMENTS, shotAttachments } from '../../lib/shotAttachments';
import { videoDurationIssue } from './videoBatch';
import { endpointById, modelFor } from '../../lib/endpoints';
import { fixedDescription } from '../../lib/promptBlocks';
import { imagePrompt } from '../../lib/prompts';
import { withSeriesSetup } from '../../lib/promptScope';
import { sceneLayoutFor } from '../../lib/seriesPrompt';
import { startEpisodeConversion, type ConversionSkill } from '../chat/conversion';
import { validateProject } from '../../domain/validation';
import { Button, Field, Modal, StatusChip, copyImage, copyText, downloadBlob } from '../../components/Ui';
import StoryboardImportDialog from './StoryboardImportDialog';
import SeriesAssetImportDialog from './SeriesAssetImportDialog';
import StyleSetupDialog from './StyleSetupDialog';
import { groupAssets, referenceAssetFor, splitFormName } from './assetForms';
import { taskLabels, useEpisodeGeneration } from './generation';

/** 拖动资产图片时用的私有 MIME 类型：只在本页里认，避免接住从别处拖来的文件。 */
const ASSET_DRAG_TYPE = 'application/x-manju-asset-id';

const assetKindLabel = { character: '人物', scene: '场景', prop: '道具', voice: '音色' } as const;

function assetOf(episode: Episode, id: string) {
  return episode.assets.find(asset => asset.id === id);
}

export default function EpisodePage({ series, episode, navigate }: { series: Series; episode: Episode; navigate: (route: string) => void }) {
  const { settings } = useStudio();
  const generation = useEpisodeGeneration(series, episode);
  const [importing, setImporting] = useState(false);
  const [showDialogue, setShowDialogue] = useState(false);
  const [grid, setGrid] = useState(false);
  const [blocking, setBlocking] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [assetImportOpen, setAssetImportOpen] = useState(false);
  const [assetKind, setAssetKind] = useState<Asset['kind']>('character');
  const openAssets = (kind: Asset['kind']) => { setAssetKind(kind); setAssetsOpen(true); };
  const [modelsOpen, setModelsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [active, setActive] = useState<string>();

  const issues = useMemo(() => validateProject(episode), [episode]);
  const shots = episode.shots;
  const totalDuration = shots.reduce((total, shot) => total + shot.duration, 0);
  const selectedIds = shots.filter(shot => selected.has(shot.id)).map(shot => shot.id);

  function patchShot(id: string, patch: Partial<Shot>) {
    updateEpisode(series.id, episode.id, current => ({ ...current, shots: current.shots.map(shot => shot.id === id ? { ...shot, ...patch } : shot) }), { only: [id], reason: '本镜的提示词或资产已改动' });
  }
  function addAsset(asset: Asset) {
    updateEpisode(series.id, episode.id, current => ({ ...current, assets: [...current.assets, asset] }));
  }
  function patchAsset(id: string, patch: Partial<Asset>) {
    const related = currentShotIds(episode, id);
    updateEpisode(series.id, episode.id, current => ({ ...current, assets: current.assets.map(asset => asset.id === id ? { ...asset, ...patch } : asset) }), { only: related, reason: '资产设定已改动' });
  }
  function toggleSelect(id: string) {
    setSelected(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }

  function convert(skill: ConversionSkill, text: string) {
    const result = startEpisodeConversion({ seriesId: series.id, episodeId: episode.id, skill, text });
    if (!result.ok) { toast.error(result.message); return; }
    navigate('chat');
  }
  const conversionActions = <>
    {episode.novel?.trim() && <Button variant="outline" size="sm" onClick={() => convert('novel-to-screenplay', episode.novel!)}>用本集小说生成剧本</Button>}
    {episode.screenplay?.trim() && <Button variant="outline" size="sm" onClick={() => convert('screenplay-to-storyboard-json', episode.screenplay!)}>用本集剧本生成分镜</Button>}
  </>;

  const assetDialogs = <>
    <AssetsDialog open={assetsOpen} episode={episode} initialKind={assetKind} generation={generation} navigate={navigate} series={series}
      onClose={() => setAssetsOpen(false)} onPatch={patchAsset} onAdd={addAsset} onImport={() => setAssetImportOpen(true)} />
    {assetImportOpen && <SeriesAssetImportDialog series={series} episode={episode} onClose={() => setAssetImportOpen(false)} />}
  </>;

  if (!shots.length) {
    return <div className="stack episode-page">
      <EpisodeTopBar series={series} episode={episode} navigate={navigate} onImport={() => setImporting(true)} onSettings={() => setSettingsOpen(true)} onDialogue={() => setShowDialogue(true)} />
      <div className="empty episode-empty">
        <div className="empty-symbol">◇</div>
        <h3>这一集还没有分镜</h3>
        <p className="muted">分镜 JSON 是唯一的入口：到聊天室让模型把剧本转成 JSON，再导入到这里。</p>
        <div className="row wrap">
          <Button onClick={() => setImporting(true)}><Upload size={15} /> 导入分镜 JSON</Button>
          <Button variant="outline" onClick={() => setAssetImportOpen(true)}>从系列资产库导入</Button>
          {episode.assets.length > 0 && <Button variant="ghost" onClick={() => openAssets(episode.assets[0].kind)}>查看本集资产（{episode.assets.length}）</Button>}
          {conversionActions}
          {!episode.screenplay?.trim() && !episode.novel?.trim() && <Button variant="outline" onClick={() => navigate('chat')}>去聊天室创作</Button>}
        </div>
      </div>
      {importing && <StoryboardImportDialog open target={{ seriesId: series.id, episodeId: episode.id }} onClose={() => setImporting(false)} onImported={() => setImporting(false)} />}
      <SettingsDialog open={settingsOpen} series={series} onClose={() => setSettingsOpen(false)} navigate={navigate} />
      <DialogueDialog open={showDialogue} episode={episode} onClose={() => setShowDialogue(false)} />
      {assetDialogs}
    </div>;
  }

  return <div className="stack episode-page">
    <EpisodeTopBar series={series} episode={episode} navigate={navigate}
      onImport={() => setImporting(true)} onSettings={() => setSettingsOpen(true)}
      onDialogue={() => setShowDialogue(true)} onPreview={() => setPreviewOpen(true)}
      grid={grid} onGrid={setGrid} blocking={blocking} onBlocking={setBlocking} />

    <div className="toolbar episode-toolbar">
      <div className="row tight wrap">
        <Button variant="ghost" size="sm" onClick={() => navigate(`library/${series.id}`)}><ArrowLeft size={14} /> 返回作品</Button>
        <Button variant="ghost" size="sm" onClick={() => setStyleOpen(true)}><Wand2 size={14} /> 风格设置</Button>
        <Button variant="ghost" size="sm" onClick={() => setPromptOpen(true)}><ListChecks size={14} /> 提示词设置</Button>
        {/* 三个入口各自落到对应分类：点「场景设置」就该直接看到场景，不该再让人找一次。 */}
        <Button variant="ghost" size="sm" onClick={() => openAssets('character')}><Layers size={14} /> 角色设置</Button>
        <Button variant="ghost" size="sm" onClick={() => openAssets('scene')}><Film size={14} /> 场景设置</Button>
        <Button variant="ghost" size="sm" onClick={() => openAssets('prop')}><Layers size={14} /> 道具设置</Button>
        <Button variant="ghost" size="sm" onClick={() => setImporting(true)}><Upload size={14} /> 导入分镜</Button>
        <Button variant="ghost" size="sm" onClick={() => setModelsOpen(true)}><Settings2 size={14} /> 模型插件</Button>
        <Button variant="ghost" size="sm" onClick={() => setMoreOpen(true)}><MoreHorizontal size={14} /> 更多<ChevronDown size={12} /></Button>
      </div>
      <div className="row tight">
        <Button variant="outline" size="sm" onClick={() => generation.prepare('video', selectedIds.length ? selectedIds : shots.map(shot => shot.id))}>
          <Sparkles size={14} /> 批量生成{selectedIds.length ? `（已选 ${selectedIds.length}）` : '（全本）'}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setPreviewOpen(true)}><Maximize2 size={14} /> 预览视频</Button>
      </div>
    </div>

    {(episode.novel?.trim() || episode.screenplay?.trim()) && <div className="row wrap">{conversionActions}</div>}

    {issues.length > 0 && <div className="alert">{issues.slice(0, 3).join('；')}{issues.length > 3 ? `；还有 ${issues.length - 3} 项` : ''}</div>}

    <section className="panel episode-table-panel">
      <table className="shot-table">
        <caption className="sr-only">本集分镜表</caption>
        <thead><tr>
          <th scope="col" className="col-index">序号</th>
          <th scope="col" className="col-dialogue">台词</th>
          <th scope="col" className="col-assets">角色 / 场景 / 道具</th>
          <th scope="col" className="col-prompt">提示词</th>
          <th scope="col" className="col-video">视频</th>
        </tr></thead>
        <tbody>{shots.map(shot => <ShotRow key={shot.id} series={series} episode={episode} shot={shot}
          selected={selected.has(shot.id)} onSelect={() => toggleSelect(shot.id)}
          onPatch={patchShot} generation={generation} settings={settings}
          grid={grid} blocking={blocking}
          active={active === shot.id} onActive={() => setActive(active === shot.id ? undefined : shot.id)} />)}</tbody>
      </table>
      <footer className="episode-table-foot">
        <span className="small muted">共 {shots.length} 镜 · {totalDuration.toFixed(1)} 秒</span>
        <span className="small muted">人物 {episode.assets.filter(asset => asset.kind === 'character').length} · 场景 {episode.assets.filter(asset => asset.kind === 'scene').length} · 道具 {episode.assets.filter(asset => asset.kind === 'prop').length}</span>
      </footer>
    </section>

    <StoryboardImportDialog open={importing} target={{ seriesId: series.id, episodeId: episode.id }} onClose={() => setImporting(false)} onImported={() => setImporting(false)} />
    <DialogueDialog open={showDialogue} episode={episode} onClose={() => setShowDialogue(false)} />
    <StyleSetupDialog open={styleOpen} series={series} onClose={() => setStyleOpen(false)} />
    <PromptSettingsDialog open={promptOpen} onClose={() => setPromptOpen(false)} navigate={navigate} seriesId={series.id} episodeId={episode.id} />
    {assetDialogs}
    <ModelsDialog open={modelsOpen} onClose={() => setModelsOpen(false)} navigate={navigate} />
    <SettingsDialog open={settingsOpen} series={series} onClose={() => setSettingsOpen(false)} navigate={navigate} />
    <MoreDialog open={moreOpen} onClose={() => setMoreOpen(false)} navigate={navigate} episode={episode} />
    <PreviewDialog open={previewOpen} episode={episode} onClose={() => setPreviewOpen(false)} />
    <BatchConfirm generation={generation} episode={episode} series={series} />
  </div>;
}

function currentShotIds(episode: Episode, assetId: string) {
  return episode.shots.filter(shot => shotAssetIds(shot).has(assetId)
    || episode.assets.some(asset => asset.voiceAssetId === assetId && shotAssetIds(shot).has(asset.id)))
    .map(shot => shot.id);
}

/** 关联镜头给「第N镜」，不给内部 id——id 只在代码里有意义。 */
function currentShotNumbers(episode: Episode, assetId: string) {
  return episode.shots
    .filter(shot => shotAssetIds(shot).has(assetId))
    .map(shot => `第${shot.number}镜`);
}

function EpisodeTopBar({ series, episode, navigate, onImport, onSettings, onDialogue, grid, onGrid, blocking, onBlocking }: {
  series: Series; episode: Episode; navigate: (route: string) => void;
  onImport: () => void; onSettings: () => void; onDialogue: () => void; onPreview?: () => void;
  grid?: boolean; onGrid?: (value: boolean) => void; blocking?: boolean; onBlocking?: (value: boolean) => void;
}) {
  return <section className="episode-topbar panel">
    <div className="row between wrap">
      <div className="row tight wrap">
        <button className="text-button breadcrumb-series" onClick={() => navigate(`library/${series.id}`)}>{series.name}</button>
        <span className="muted">/</span>
        <strong>{episodeLabel(episode)}</strong>
        <span className="tag subtle">{series.aspect}</span>
        <span className="tag subtle">{series.resolution}</span>
        {episode.legacySpec && <span className="tag warning">旧规格</span>}
      </div>
      <div className="row tight wrap">
        <label className="row small" title="开启后宫格图会按镜号拼一张联系表，供快速通读。">
          <input type="checkbox" checked={grid ?? false} onChange={event => onGrid?.(event.target.checked)} /> 开启宫格图
        </label>
        <label className="row small" title="开启后每镜会显示站位与连续性信息。">
          <input type="checkbox" checked={blocking ?? true} onChange={event => onBlocking?.(event.target.checked)} /> 开启站位图
        </label>
        <Button variant="ghost" size="sm" onClick={onSettings}>系统设置</Button>
        <Button variant="ghost" size="sm" onClick={onDialogue}>查看所有台词</Button>
        <ExportMenu series={series} episode={episode} />
        <Button variant="ghost" size="sm" onClick={() => navigate('settings')}>任务监控</Button>
        <Button variant="ghost" size="sm" onClick={() => navigate('settings')}>界面设置</Button>
        <Button variant="ghost" size="sm" onClick={() => navigate(`library/${series.id}`)}><ArrowLeft size={14} /> 上一步</Button>
      </div>
    </div>
  </section>;
}

/** 导出并入顶栏：成片与素材包都在这里，不再单开一页。
 *  合成是长任务，所以放进任务托盘：进度、取消都在那儿，弹窗关掉也不影响。 */
function ExportMenu({ series, episode }: { series: Series; episode: Episode }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { settings } = useStudio();
  async function run(kind: 'mp4' | 'zip') {
    setBusy(true);
    const controller = new AbortController();
    const jobId = startJob({
      kind: 'export',
      label: kind === 'mp4' ? `合成 ${series.name} ${episodeLabel(episode)} 成片` : `打包 ${episodeLabel(episode)} 素材`,
      // 取消只停止本地合成，不涉及任何计费。
      cancel: () => controller.abort(),
    });
    // 提交后立刻关掉弹窗：进度看任务托盘，页面其余操作不受影响。
    setOpen(false);
    try {
      if (kind === 'mp4') {
        const { renderProject } = await import('../../lib/media/encoder');
        const blob = await renderProject(episode, progress => {
          // 不编造总体百分比：只报当前阶段与第几镜，进度条由托盘按已用时长走。
          updateJob(jobId, {
            detail: progress.shot ? `${progress.message}（${progress.shot}/${episode.shots.length}）` : progress.message,
          });
        }, controller.signal);
        finishJob(jobId, 'done');
        downloadBlob(blob, `${series.name}-${episodeLabel(episode)}.mp4`);
        toast.success('MP4 已生成，请查看下载');
      } else {
        updateJob(jobId, { detail: '正在打包剧本、分镜与素材' });
        const { buildMaterialZip } = await import('../../lib/media/archive');
        const blob = await buildMaterialZip(withSeriesSetup(episode, series), progress => updateJob(jobId, { detail: progress.message }), controller.signal, settings.promptTemplates);
        finishJob(jobId, 'done');
        downloadBlob(blob, `${series.name}-${episodeLabel(episode)}-素材.zip`);
        toast.success('素材包已生成');
      }
    } catch (error) {
      // 用户自己取消的不算失败，托盘里也不该显示成错误。
      if (controller.signal.aborted) finishJob(jobId, 'canceled');
      else { finishJob(jobId, 'failed'); toast.error(error instanceof Error ? error.message : '导出未完成'); }
    } finally {
      setBusy(false);
    }
  }
  return <>
    <Button variant="ghost" size="sm" onClick={() => setOpen(true)}><Film size={14} /> 导出作品</Button>
    <Modal open={open} onClose={() => setOpen(false)} title="导出这一集" description="导出在当前浏览器本地完成，视频文件不会上传。合成进度在任务托盘里。">
      <div className="stack">
        <p className="small muted">当前 {episode.shots.length} 镜，共 {episode.shots.reduce((total, shot) => total + shot.duration, 0).toFixed(1)} 秒。缺素材的镜头会被跳过或留黑，导出前请先核对。</p>
        <div className="row end">
          <Button variant="secondary" disabled={busy} onClick={() => void run('zip')}>导出素材包（ZIP）</Button>
          <Button disabled={busy} onClick={() => void run('mp4')}>{busy ? '正在导出…' : '导出 MP4'}</Button>
        </div>
      </div>
    </Modal>
  </>;
}

function ShotRow({ series, episode, shot, selected, onSelect, onPatch, generation, settings, grid, blocking, active, onActive }: {
  series: Series; episode: Episode; shot: Shot; selected: boolean; onSelect: () => void;
  onPatch: (id: string, patch: Partial<Shot>) => void;
  generation: ReturnType<typeof useEpisodeGeneration>; settings: ReturnType<typeof useStudio>['settings'];
  grid: boolean; blocking: boolean; active: boolean; onActive: () => void;
}) {
  const video = useVideo(episode.id, shot.id);
  const preview = video?.url ?? shot.video?.url;
  const running = ['submitting', 'queued', 'running'].includes(shot.task?.status ?? '');
  // 存档里记着有视频、本机却取不回来：必须说清楚要人重选，不能装作还在。
  const missingLocalVideo = !!shot.video && !shot.video.url && !video?.url;
  const assets = shot.assetIds.flatMap(id => { const asset = assetOf(episode, id); return asset ? [asset] : []; });
  // 附件顺序只有一份来源：提示词、请求、这里的「图N」都读它。
  const plan = shotAttachments(episode.assets, shot);
  const promptText = generation.defaultPrompt(shot, settings.promptTemplates);
  const durationError = videoDurationIssue(shot.duration, modelFor(settings, settings.videoProvider, 'video'));
  const [showPrompt, setShowPrompt] = useState(false);
  // 分镜这一格里的图，多数时候就是拿去第三方平台做图生视频的输入，能直接复制就别让人先下载。
  const copyShotImage = async (asset: Asset) => {
    if (!asset.imageId) { toast.error(`「${asset.name}」还没有设定图，先生成再复制。`); return; }
    const blob = await getMedia(asset.imageId);
    if (!blob) { toast.error('这张图在本地存储里找不到了，请重新生成或上传。'); return; }
    await copyImage(blob, asset.name);
  };

  return <tr className={`shot-row ${selected ? 'is-selected' : ''} ${active ? 'is-active' : ''}`} id={`shot-${shot.number}`}>
    <td className="col-index">
      <div className="stack-tight">
        <label className="row tight"><input type="checkbox" checked={selected} onChange={onSelect} aria-label={`选择第${shot.number}镜`} /><strong className="shot-index">{String(shot.number).padStart(2, '0')}</strong></label>
        <label className="small muted row tight"><input key={shot.duration} type="number" className="shot-duration-input" min={0.5} max={30} step={0.5} defaultValue={shot.duration} aria-label={`第${shot.number}镜时长`} onBlur={event => {
          const value = event.currentTarget.valueAsNumber;
          if (!event.currentTarget.validity.valid || !Number.isFinite(value)) { event.currentTarget.value = String(shot.duration); return; }
          if (value !== shot.duration) onPatch(shot.id, { duration: value });
        }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /> 秒</label>
        {durationError && <span className="small" title={durationError}>需调整时长</span>}
        {shot.stale && <span className="tag warning" title={shot.staleReason}>待更新</span>}
        {running && <StatusChip tone="running">{taskLabels[shot.task!.status]}</StatusChip>}
      </div>
    </td>

    <td className="col-dialogue">
      <div className="stack-tight dialogue-cell">
        {shot.dialogues.length === 0
          ? <span className="small muted">无台词</span>
          : shot.dialogues.map(line => <div key={line.id} className="dialogue-line">
            <span className="dialogue-speaker">{speakerName(episode, line) || '旁白'}</span>
            <input className="dialogue-text" value={line.text} aria-label={`第${shot.number}镜台词`}
              placeholder="写这一句台词"
              onChange={event => onPatch(shot.id, { dialogues: shot.dialogues.map(item => item.id === line.id ? { ...item, text: event.target.value } : item) })} />
            <button className="icon-button dialogue-delete" aria-label={`删除台词 ${line.text.slice(0, 8)}`} onClick={() => onPatch(shot.id, { dialogues: shot.dialogues.filter(item => item.id !== line.id) })}><Trash2 size={12} /></button>
          </div>)}
        <button className="dialogue-add" onClick={() => onPatch(shot.id, { dialogues: [...shot.dialogues, { id: uid(), speakerId: '', speaker: '', text: '' }] })}>+ 添加台词</button>
      </div>
    </td>

    <td className="col-assets">
      <div className="stack-tight">
        {grid && plan.attached.length > 0 && <div className="row tight asset-mini-grid" aria-label="宫格图">{plan.attached.slice(0, 4).flatMap(item => { const asset = assetOf(episode, item.assetId); return asset ? [<AssetThumb key={item.assetId} asset={asset} />] : []; })}</div>}
        {plan.attached.length === 0 && plan.missing.length === 0
          ? <span className="small muted">未挂资产</span>
          : <>
            {plan.attached.map(item => {
              const asset = assetOf(episode, item.assetId);
              if (!asset) return null;
              return <div key={asset.id} className="asset-chip-row">
                <AssetThumb asset={asset} />
                <div className="min-w-0">
                  <div className="row tight">
                    {/* 序号就是提示词里的「图N」，也是请求里图片的顺序；三处同一个来源。 */}
                    <span className="tag subtle asset-order" title={`提示词里写作「图${item.order}」`}>图{item.order}</span>
                    <strong className="truncate small">{asset.name}</strong><span className="tag subtle">{assetKindLabel[asset.kind]}</span>
                  </div>
                  <p className="small muted asset-chip-desc">{asset.lock || asset.description || '未填固定描述'}</p>
                </div>
                <button className="icon-button asset-chip-copy" aria-label={`复制${asset.name}图片`} title="复制图片，可直接粘贴到第三方平台" onClick={() => void copyShotImage(asset)}><Copy size={12} /></button>
              </div>;
            })}
            {plan.missing.map(item => {
              const asset = assetOf(episode, item.assetId);
              if (!asset) return null;
              return <div key={asset.id} className="asset-chip-row is-missing">
                <AssetThumb asset={asset} />
                <div className="min-w-0">
                  <div className="row tight"><span className="tag warning">未附图</span><strong className="truncate small">{asset.name}</strong></div>
                  <p className="small muted asset-chip-desc">还没有设定图，本次不会作为附件发送</p>
                </div>
              </div>;
            })}
          </>}
        <button className="dialogue-add" onClick={onActive}>{active ? '收起附件' : `附件明细（${plan.attached.length}）`}</button>
        {active && <div className="attachment-list small">
          {plan.attached.map(item => <div key={item.assetId}>图{item.order} · {item.name}{item.subject ? ' · 主体' : ''}</div>)}
          {plan.missing.map(item => <div key={item.assetId} className="muted">未附图 · {item.name}（还没有设定图）</div>)}
          {plan.attached.length === 0 && <div className="muted">本镜没有附件图，画面完全按文字生成</div>}
        </div>}
        {blocking && shot.continuity && <details className="blocking-note"><summary>站位 / 连续性</summary><p className="small muted">{shot.continuity}</p></details>}
      </div>
    </td>

    <td className="col-prompt">
      <div className="stack-tight prompt-cell">
        <div className="row between tight">
          <span className="tag subtle">{shot.camera || '未设机位'}</span>
          <button className="icon-button" aria-label={`复制第${shot.number}镜提示词`} title="复制默认提示词" onClick={() => void copyText(promptText)}><Copy size={13} /></button>
        </div>
        <p className="prompt-text">{shot.visual || '未填画面描述'}</p>
        {shot.action && <p className="small muted prompt-action">动作：{shot.action}</p>}
        <div className="row tight wrap prompt-actions">
          <button className="text-button small" onClick={() => replaceVisual(shot, onPatch)}>替换</button>
          <button className="text-button small" onClick={() => toast('优化指令：按当前风格重写本镜画面描述，原描述会保留。')}>优化指令</button>
          <button className="text-button small" onClick={() => replaceVisual(shot, onPatch, true)}>转 H3</button>
          <span className="small muted" title="在模型配置里切换生成模型">{modelFor(settings, settings.videoProvider, 'video')}</span>
          <span className="small muted">{series.aspect} · {shot.duration}s</span>
          <button className="icon-button" aria-label="全屏查看本镜提示词" title="全屏查看提示词" onClick={() => setShowPrompt(true)}><Maximize2 size={12} /></button>
        </div>
        {/* 原来这个按钮名写「全屏查看」、行为却是复制，跟旁边的复制按钮重复。这里给它真的打开一份全文。 */}
        <Modal open={showPrompt} onClose={() => setShowPrompt(false)} wide title={`第${shot.number}镜 · 视频提示词`} description="这是本镜默认稿，可以复制到第三方平台。本次实际提交的版本在生成确认页核对。">
          <div className="stack">
            <p className="small muted">{sceneLayoutFor({ assets: episode.assets, sceneLayouts: series.sceneLayouts }, { shot }).hint ?? '已附带当前场景的空间布局。'}</p>
            <textarea rows={16} readOnly value={promptText} aria-label={`第${shot.number}镜视频提示词全文`} />
            <div className="row end">
              <Button variant="secondary" onClick={() => void copyText(promptText)}><Copy size={14} />复制提示词</Button>
              <Button variant="secondary" onClick={() => setShowPrompt(false)}>关闭</Button>
            </div>
          </div>
        </Modal>
        <Button size="sm" className="generate-video" disabled={running} onClick={() => generation.prepare('video', [shot.id])}>
          {running ? taskLabels[shot.task!.status] : shot.video ? '重新生成视频' : '生成视频'}
        </Button>
      </div>
    </td>

    <td className="col-video">
      <div className="stack-tight video-cell">
        {preview
          ? <video src={preview} muted preload="metadata" playsInline className="shot-video-thumb"
              onLoadedMetadata={event => { event.currentTarget.currentTime = 0.001; }}
              onError={() => toast.error(`第${shot.number}镜预览不可用，请重新导入。`)} />
          : <div className="video-empty"><Film size={20} strokeWidth={1.3} /><span className="small muted">{missingLocalVideo ? '本地视频未加载，请重新选择文件' : '暂无视频'}</span></div>}
        {/* 终态也必须看得见：提交中断、生成失败都要留在这一格，不能只活在任务托盘里。 */}
        {shot.task && !running && <StatusChip tone={shot.task.status === 'failed' ? 'danger' : shot.task.status === 'unknown' ? 'warning' : 'success'}>{taskLabels[shot.task.status]}</StatusChip>}
        <div className="row tight">
          <label className="text-button small row tight"><Upload size={12} /> 视频
            <input type="file" accept="video/mp4,video/webm,video/quicktime" hidden aria-label={`上传第${shot.number}镜视频`} onChange={event => { const picked = event.target.files?.[0]; event.target.value = ''; if (picked) void generation.uploadVideo(shot, picked); }} />
          </label>
          {/* 配音也要能手动导入：生成失败或已有成片时，这是唯一补救路径。 */}
          <label className="text-button small row tight dialogue-attach"><Mic size={12} /> 配音
            <input type="file" accept="audio/wav,audio/mpeg,audio/mp3,audio/aac,audio/m4a" hidden aria-label={`上传第${shot.number}镜配音`} onChange={event => { const picked = event.target.files?.[0]; event.target.value = ''; if (picked) void generation.uploadAudio(shot, picked); }} />
          </label>
          {shot.task?.status === 'succeeded' && !video && <button className="text-button small" onClick={() => void generation.retrieve(shot)}>取回</button>}
          {shot.video && <button className="text-button small" onClick={() => generation.removeVideo(shot)}>移除</button>}
        </div>
        {shot.audio && <div className="small muted">配音：{shot.audio.name} · {shot.audio.duration.toFixed(1)}s</div>}
        <div className="video-frames small muted">首帧 · 起始帧</div>
      </div>
    </td>
  </tr>;
}

/** 替换 / 转 H3：把本镜画面描述换成用户给的文本。转 H3 同时把模型偏好记在提示里。 */
function replaceVisual(shot: Shot, onPatch: (id: string, patch: Partial<Shot>) => void, h3 = false) {
  const next = window.prompt(h3 ? `把第${shot.number}镜改写为 MiniMax H3 更容易执行的构图` : `替换第${shot.number}镜的画面描述`, shot.visual);
  if (next === null) return;
  const value = next.trim();
  if (!value) return;
  onPatch(shot.id, { visual: value });
  toast.success(h3 ? '已改写为 H3 构图' : '画面描述已替换');
}

function AssetThumb({ asset }: { asset: Asset }) {
  const { url, missing } = useMediaUrl(asset.imageId);
  return <span className="asset-thumb-mini">{url ? <img src={url} alt={`${asset.name} 设定图`} /> : <span className={missing ? 'thumb-missing' : 'muted'} title={missing ? '本机没有这张图了：浏览器清理过本地存储' : undefined}>{missing ? '图丢失' : asset.name.slice(0, 1)}</span>}</span>;
}

/** 资产详情里的大图：没有设定图时给一块占位，别让左侧空成白洞。 */
function AssetImage({ asset }: { asset: Asset }) {
  const { url, missing } = useMediaUrl(asset.imageId);
  if (url) return <img className="asset-detail-image" src={url} alt={`${asset.name} 设定图`} />;
  // 有 id 却读不到，和「从来没生成过」是两件事：前者浏览器清过存储，得重新生成。
  return <div className="asset-detail-empty">
    <ImageIcon size={22} />
    <span className="small muted">{missing ? '这张图在本机丢失了' : '还没有设定图'}</span>
    {missing && <span className="small muted">浏览器清理过本地存储。点「补齐设定图」或「生成设定图」重做一张。</span>}
  </div>;
}

/**
 * 卡片的参考图区接收同类资产的设定图。
 * 挂载后显示来源资产当前的设定图；生成时会把它作为图生图参考发送。
 */
function AssetReference({ asset, source, onMount, onClear }: { asset: Asset; source?: Asset; onMount: (sourceId: string) => void; onClear: () => void }) {
  const { url, missing: sourceImageMissing } = useMediaUrl(source?.imageId);
  const [over, setOver] = useState(false);
  const hasReference = !!source || (asset.referenceAssetId !== undefined && asset.referenceAssetId !== '');
  // 来源资产有 id 但本机读不到图，和「来源被删了」一样都是挂不上——不能显示成挂好了。
  const missing = hasReference && (!source || !source.imageId || sourceImageMissing);
  const accepts = (event: DragEvent<HTMLDivElement>) => event.dataTransfer.types.includes(ASSET_DRAG_TYPE);
  return <div
    className={`asset-reference-drop ${url ? 'has-image' : 'is-empty'}${over ? ' is-over' : ''}`}
    role="group"
    aria-label={hasReference ? `${asset.name}的参考图${source ? `来自「${source.name}」` : '来源已删除'}` : `为${asset.name}挂载参考图`}
    title={hasReference ? source ? `参考图来自「${source.name}」` : '参考图来源资产已删除' : '未挂载参考图'}
    onDragOver={event => { if (accepts(event)) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setOver(true); } }}
    onDragLeave={event => { const related = event.relatedTarget; if (!(related instanceof Node) || !event.currentTarget.contains(related)) setOver(false); }}
    onDrop={event => {
      event.preventDefault();
      setOver(false);
      const sourceId = event.dataTransfer.getData(ASSET_DRAG_TYPE);
      if (sourceId) onMount(sourceId);
    }}
  >
    {url ? <img className="asset-reference-image" src={url} alt={`参考图：${source?.name ?? ''}`} /> : <span className="asset-reference-empty">{missing ? '参考图缺失' : <ImagePlus size={14} />}</span>}
    {hasReference && <button type="button" className="asset-reference-clear" aria-label={`清除${asset.name}的参考图`} onClick={event => { event.stopPropagation(); onClear(); }}><X size={12} /></button>}
  </div>;
}

function DialogueDialog({ open, episode, onClose }: { open: boolean; episode: Episode; onClose: () => void }) {
  const lines = episode.shots.flatMap(shot => shot.dialogues.map(line => ({ shot, line })));
  return <Modal open={open} onClose={onClose} wide title="本集所有台词" description="按镜号列出。改台词请回到分镜表对应那一镜。">
    {lines.length === 0 ? <p className="muted">这一集还没有台词。</p> : <table className="shot-table compact-dialogue-table">
      <thead><tr><th scope="col">镜</th><th scope="col">说话人</th><th scope="col">台词</th></tr></thead>
      <tbody>{lines.map(({ shot, line }) => <tr key={line.id}>
        <td>{shot.number}</td><td>{speakerName(episode, line) || '旁白'}</td><td>{line.text}</td>
      </tr>)}</tbody>
    </table>}
    <div className="row end"><Button variant="secondary" onClick={() => void copyText(lines.map(({ shot, line }) => `第${shot.number}镜 ${speakerName(episode, line) || '旁白'}：${line.text}`).join('\n'))}>复制全部台词</Button></div>
  </Modal>;
}

function PromptSettingsDialog({ open, onClose, navigate, seriesId, episodeId }: { open: boolean; onClose: () => void; navigate: (route: string) => void; seriesId: string; episodeId: string }) {
  return <Modal open={open} onClose={onClose} title="提示词设置" description="提示词模板与 Skill 库都在独立页面里，改完立刻生效。">
    <div className="stack">
      <p className="small muted">每一步的提示词由你自己写的块拼成，系统只固定附带作品数据。Skill 可以开关、编辑与恢复默认。</p>
      <div className="row end"><Button variant="secondary" onClick={onClose}>关闭</Button><Button onClick={() => { onClose(); navigate(`settings/templates?kind=video&scope=project&series=${seriesId}&episode=${episodeId}`); }}>打开提示词模板</Button></div>
    </div>
  </Modal>;
}

function AssetsDialog({ open, episode, onClose, onPatch, onAdd, onImport, initialKind, generation, navigate, series }: {
  open: boolean; episode: Episode; onClose: () => void; onPatch: (id: string, patch: Partial<Asset>) => void;
  onAdd: (asset: Asset) => void; onImport: () => void;
  initialKind: Asset['kind']; generation: ReturnType<typeof useEpisodeGeneration>;
  navigate: (route: string) => void; series: Series;
}) {
  const { settings } = useStudio();
  // 工具栏的「角色/场景/道具设置」要能直接落到对应分类，否则三个按钮长得一模一样。
  // Modal 是常驻挂载的，所以每次打开都要跟一次 initialKind，不能只靠 useState 初值。
  const [kind, setKind] = useState<Asset['kind']>(initialKind);
  const [focusedId, setFocusedId] = useState<string | undefined>(undefined);
  // 批量补齐设定图要先确认：一次可能扣好几张的钱，不能点一下就出去。
  const [batchConfirming, setBatchConfirming] = useState(false);
  // 删除形态要先确认：它会连带清掉分镜里的引用，撤销窗口之外就真没了。
  const [pendingDelete, setPendingDelete] = useState<Asset | undefined>(undefined);
  useEffect(() => { if (open) setKind(initialKind); }, [open, initialKind]);
  // 换分类或关窗时回列表：停在上一类的某张图上会让人以为点错了。
  useEffect(() => { setFocusedId(undefined); setBatchConfirming(false); }, [kind, open]);
  const assets = episode.assets.filter(asset => asset.kind === kind);
  // 图片是否丢失是异步读出来的，这里订阅一次，好让「缺 N」在读完图后重算。
  useMediaVersion();
  // 「缺图」包括「有 id 但本机丢了文件」：浏览器清过存储后就是这种状态。
  const missingImages = assets.filter(asset => !asset.imageId || isMediaMissing(asset.imageId)).length;
  // 资产图最常见的用途是拿去第三方平台图生视频：能直接粘贴就别让人先下载再选文件。
  const copyAssetImage = async (asset: Asset) => {
    if (!asset.imageId) { toast.error(`「${asset.name}」还没有设定图。`); return; }
    const blob = await getMedia(asset.imageId);
    if (!blob) { toast.error('这张图在本地存储里找不到了，请重新生成或上传。'); return; }
    await copyImage(blob, asset.name);
  };
  const saveAssetImage = async (asset: Asset) => {
    if (!asset.imageId) { toast.error(`「${asset.name}」还没有设定图。`); return; }
    const blob = await getMedia(asset.imageId);
    if (!blob) { toast.error('这张图在本地存储里找不到了，请重新生成或上传。'); return; }
    downloadBlob(blob, `${asset.name}.png`);
  };
  const focused = assets.find(asset => asset.id === focusedId);
  // 详情里显示/复制的图片提示词，必须跟真发出去的那份一致：挂了参考图就要把关系写进去。
  const focusedSource = focused && referenceAssetFor(focused, episode.assets);
  const { url: focusedSourceUrl } = useMediaUrl(open ? focusedSource?.imageId : undefined);
  const focusedMount = (() => {
    const source = focusedSource;
    if (!source || !focusedSourceUrl) return undefined;
    const form = splitFormName(source.name).form;
    return { name: source.name, ...(form ? { form } : {}) };
  })();
  const focusedPrompt = focused ? imagePrompt(withSeriesSetup(episode, series), focused, settings.promptTemplates, focusedMount) : '';
  const focusIndex = focused ? assets.indexOf(focused) : -1;
  // 左右键翻页，但输入框里按键不该翻。
  useEffect(() => {
    if (!focused) return;
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (event.key === 'ArrowLeft') setFocusedId(assets[(focusIndex - 1 + assets.length) % assets.length]?.id);
      if (event.key === 'ArrowRight') setFocusedId(assets[(focusIndex + 1) % assets.length]?.id);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [focused?.id, kind, assets.length]);

  const moveFocus = (step: number) => setFocusedId(assets[(focusIndex + step + assets.length) % assets.length]?.id);

  // 有形态的基础资产默认展开：形态本来就是想看的部分，默认收起等于没做。
  // 只在开窗/换分类时重置，用户手动折叠后不会被下一帧弹开。
  const [expandedForms, setExpandedForms] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!open) return;
    setExpandedForms(new Set(groupAssets(episode.assets.filter(asset => asset.kind === kind)).filter(group => group.forms.length > 0).map(group => group.key)));
  }, [open, kind]);
  const toggleForm = (key: string) => setExpandedForms(previous => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next; });

  /** 新增形态：沿用基础形态的描述与固定短语，默认挂它的当前设定图作参考。 */
  const addForm = (base: Asset) => {
    const { base: baseName } = splitFormName(base.name);
    const seed = base.description.trim();
    const prefix = seed ? (/[。！？.!?]$/.test(seed) ? seed : `${seed}。`) : '';
    onAdd({
      id: uid(), kind: base.kind,
      name: `${baseName} · 新形态`,
      description: `${prefix}新形态：保持五官、发型与配色一致，需要变化的部分：`,
      lock: base.lock || seed,
      ...(base.imageId ? { referenceAssetId: base.id } : {}),
    });
    // 刚建好的形态要当场看得见：这一组如果原本是收起的，顺手展开。
    setExpandedForms(previous => new Set(previous).add(base.id));
    toast.success(`已新增「${baseName} · 新形态」，改好名字和描述再生成设定图。`);
  };

  const deleteForm = (asset: Asset) => {
    const record = deleteAsset(series.id, episode.id, asset.id);
    if (!record) { toast.error('这个资产已经不在了。'); return; }
    // 图片延后删：撤销回来却发现图没了，比不能撤销更糟。先把清理排上，撤销时取消。
    // 同一张图若还被别的资产挂着，就别动它——形态继承的是基础形态的图，删错会连带毁掉别人的设定图。
    const imageId = record.imageId;
    const cancelCleanup = imageId && !hasMediaReference(imageId)
      ? scheduleRemoveMedia(imageId, undefined, () => !hasMediaReference(imageId)) : () => {};
    const baseName = splitFormName(asset.name).base;
    toast.success(`已删除「${asset.name}」，${record.shots.length} 个镜头已标为待更新。`, {
      duration: 8000,
      action: {
        label: '撤销',
        onClick: () => {
          cancelCleanup();
          restoreAssetDeletion(record);
          // 还原到它原来的那一组里，并且展开——否则不许人看见，等于没恢复。
          const restored = getStudio().series.find(item => item.id === series.id)?.episodes.find(item => item.id === episode.id);
          const base = restored?.assets.find(item => item.kind === asset.kind && !splitFormName(item.name).form && item.name.trim() === baseName.trim());
          if (base) setExpandedForms(previous => new Set(previous).add(base.id));
          toast.success(`已恢复「${asset.name}」`);
        },
      },
    });
  };

  const renderAssetCard = (asset: Asset, role: 'base' | 'form', formCount = 0) => {
    const { base, form } = splitFormName(asset.name);
    const source = referenceAssetFor(asset, assets);
    const draggable = !!asset.imageId && !isMediaMissing(asset.imageId);
    const expanded = expandedForms.has(asset.id);
    return <article key={asset.id} className={`episode-asset-card${role === 'form' ? ' is-form' : ''}`}>
      <button type="button" className="episode-asset-art" aria-label={`查看${asset.name}图片`} draggable={draggable}
        onDragStart={event => { if (!draggable) { event.preventDefault(); return; } event.dataTransfer.setData(ASSET_DRAG_TYPE, asset.id); event.dataTransfer.effectAllowed = 'copy'; }}
        onClick={() => setFocusedId(asset.id)}><AssetImagePreview key={asset.imageId} name={asset.name} imageId={asset.imageId} /></button>
      <div className="episode-asset-info">
        <div className="asset-name-cell">
          <button type="button" className="text-button asset-name" aria-label={`查看${asset.name}详情`} onClick={() => setFocusedId(asset.id)}>{base}</button>
          {asset.lock.trim() ? <span className="tag subtle">已锁定</span> : <span className="tag warning">未锁定</span>}
        </div>
        <div className="asset-form">
          <span className="tag subtle">{form || '基础形态'}</span>
          {formCount > 0 && <button type="button" className="form-toggle" aria-expanded={expanded} aria-label={`${expanded ? '收起' : '展开'}形态`} onClick={() => toggleForm(asset.id)}><ChevronRight size={14} />{formCount} 个形态</button>}
        </div>
        <p className="small muted episode-asset-shots">{currentShotNumbers(episode, asset.id).join('、') || '未被引用'}</p>
      </div>
      <div className="episode-asset-footer">
        <div className="episode-asset-reference"><span className="small muted">参考图</span><AssetReference asset={asset} source={source}
          onMount={sourceId => {
            const picked = assets.find(item => item.id === sourceId);
            if (!picked) return;
            if (picked.id === asset.id) { toast.error('不能把这个资产自己的图片作为参考图。'); return; }
            if (!picked.imageId || isMediaMissing(picked.imageId)) { toast.error(`「${picked.name}」没有可用的设定图，不能作为参考图。`); return; }
            onPatch(asset.id, { referenceAssetId: picked.id });
            toast.success(`已把「${picked.name}」的当前设定图挂为「${asset.name}」的参考图。`);
          }}
          onClear={() => { onPatch(asset.id, { referenceAssetId: '' }); toast.success('已清除参考图，之后按纯文本生成。'); }} /></div>
        <div className="episode-asset-actions">
          {asset.imageId && <Button variant="ghost" size="sm" aria-label={`复制${asset.name}图片`} title="复制图片，可直接粘贴到第三方平台" onClick={() => void copyAssetImage(asset)}><Copy size={14} /></Button>}
          <Button variant="ghost" size="sm" title="生成设定图" aria-label={`生成${asset.name}设定图`} onClick={() => void generation.generateAssetImage(asset.id)}><Sparkles size={14} /></Button>
          {role === 'base' && <Button variant="ghost" size="sm" title="新增形态" aria-label={`为${base}新增形态`} onClick={() => addForm(asset)}><Plus size={14} /></Button>}
          {role === 'form' && <Button variant="ghost" size="sm" aria-label={`删除「${asset.name}」`} title="删除这个形态" onClick={() => setPendingDelete(asset)}><Trash2 size={14} /></Button>}
        </div>
      </div>
    </article>;
  };

  return <>
    <Modal open={open} onClose={onClose} wide fixed title="角色 / 场景 / 道具设置"
    description="资产按集存放。固定描述会逐字进入提示词，改了要让相关镜头重新生成。">
    <div className="assets-kind-bar">
      <div className="row wrap tight" role="group" aria-label="资产分类">
        {(['character', 'scene', 'prop', 'voice'] as const).map(value => (value !== 'voice' || episode.assets.some(asset => asset.kind === 'voice')) && <button type="button" key={value} className={`chip${kind === value ? ' is-active' : ''}`}
          aria-pressed={kind === value} onClick={() => setKind(value)}>{value === 'character' ? '角色' : assetKindLabel[value]}</button>)}
      </div>
      <span className="small muted">{assets.length} 个{assetKindLabel[kind]}</span>
      {/* 一次补齐这一类里所有没图的资产；有图的不动，避免重复扣费。 */}
      <Button variant="secondary" size="sm" className="ml-auto" onClick={onImport}>从系列资产库导入</Button>
      {kind !== 'voice' && <Button variant="secondary" size="sm" disabled={!missingImages} onClick={() => setBatchConfirming(true)}>
        <Sparkles size={14} /> 补齐设定图{missingImages ? `（缺 ${missingImages}）` : ''}
      </Button>}
    </div>
    {assets.length === 0 ? <p className="muted">这一集还没有{assetKindLabel[kind]}资产。导入分镜时会自动建好。</p>
      : kind === 'voice' ? <div className="stack reuse-voices">{assets.map(voice => <section key={voice.id} className="panel stack">
        <h3>{voice.name}</h3>
        <Field label="音色 ID"><input value={voice.voiceId ?? ''} onChange={event => onPatch(voice.id, { voiceId: event.target.value })} /></Field>
        <Field label="语速"><input type="number" min="0.5" max="2" step="0.1" value={voice.speed ?? 1}
          onChange={event => { if (event.target.validity.valid && event.target.value) onPatch(voice.id, { speed: event.target.valueAsNumber }); }} /></Field>
      </section>)}</div>
      : !focused ? <>
        <p className="small muted episode-asset-drag-hint">把设定图拖到另一张卡片的「参考图」框，即可挂载。</p>
        <div className="episode-asset-grid">{groupAssets(assets).map(group => <Fragment key={group.key}>
          {renderAssetCard(group.base, 'base', group.forms.length)}
          {expandedForms.has(group.key) && group.forms.map(form => renderAssetCard(form, 'form'))}
        </Fragment>)}</div>
      </>
        : <div className="stack media-detail">
          <div className="row between">
            <span className="small muted">{focusIndex + 1} / {assets.length} · {assetKindLabel[focused.kind]}</span>
            <div className="row">
              <Button variant="ghost" aria-label="返回列表" onClick={() => setFocusedId(undefined)}><ChevronLeft size={16} />列表</Button>
              <Button variant="ghost" aria-label="上一张" disabled={assets.length < 2} onClick={() => moveFocus(-1)}><ChevronLeft size={16} />上一张</Button>
              <Button variant="ghost" aria-label="下一张" disabled={assets.length < 2} onClick={() => moveFocus(1)}>下一张<ChevronRight size={16} /></Button>
            </div>
          </div>
          <div className="lightbox">
            <div className="lightbox-media"><AssetImage asset={focused} /></div>
            <div className="stack lightbox-info">
              {focused.seriesSource && <p className="small muted">导入自第{focused.seriesSource.episodeNumber}集{focused.seriesSource.episodeTitle ? ` · ${focused.seriesSource.episodeTitle}` : ''}</p>}
              <Field label="资产名称"><input key={focused.id} defaultValue={focused.name} onBlur={event => {
                const name = event.target.value.trim();
                if (name && name !== focused.name) onPatch(focused.id, { name });
                else event.target.value = focused.name;
              }} /></Field>
              <div><h3>描述</h3><p className="media-detail-text">{focused.description || '尚未填写描述'}</p></div>
              <div className="panel"><h3>固定短语 · 逐字复用</h3><p className="media-detail-text">{fixedDescription(focused) || '尚未设置'}</p></div>
              <Field label="固定描述" hint="逐字复用，不随镜变化。改了要让相关镜头重新生成。">
                <textarea rows={3} value={focused.lock || focused.description} onChange={event => onPatch(focused.id, { lock: event.target.value, description: event.target.value })} />
              </Field>
              {focused.kind === 'scene' && <Field label="关联系列布局" hint={sceneLayoutFor({ assets: episode.assets, sceneLayouts: series.sceneLayouts }, { asset: focused }).hint ?? '已附带该场景的空间布局。'}>
                <select value={series.sceneLayouts?.some(item => item.id === focused.sceneLayoutId) ? focused.sceneLayoutId : ''}
                  onChange={event => onPatch(focused.id, { sceneLayoutId: event.target.value || undefined })}>
                  <option value="">未关联</option>
                  {series.sceneLayouts?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </Field>}
              {focused.kind === 'character' && episode.assets.some(asset => asset.kind === 'voice') && <Field label="关联音色">
                <select value={focused.voiceAssetId ?? ''} onChange={event => onPatch(focused.id, { voiceAssetId: event.target.value || undefined })}>
                  <option value="">未关联</option>
                  {episode.assets.filter(asset => asset.kind === 'voice').map(voice => <option key={voice.id} value={voice.id}>{voice.name}{voice.voiceId ? ` · ${voice.voiceId} · ${voice.speed ?? 1}×` : ''}</option>)}
                </select>
              </Field>}
              {!focused.lock.trim() && <span className="tag warning">未锁定 · 生成视频前必须补上</span>}
              <p className="muted">关联镜头：{currentShotNumbers(episode, focused.id).join('、') || '未被引用'}</p>
              <Field label="完整图片提示词" hint={focusedMount ? `已挂载参考图：${focusedMount.name}。生成时这张图会一起发送。` : undefined}><textarea rows={6} readOnly value={focusedPrompt} aria-label="完整图片提示词" /></Field>
              <div className="row wrap">
                <Button variant="secondary" size="sm" onClick={() => void copyText(fixedDescription(focused))}><Copy size={14} />复制固定短语</Button>
                <Button variant="secondary" size="sm" onClick={() => void copyText(focusedPrompt)}><Copy size={14} />复制图片提示词</Button>
                {focused.imageId && <Button variant="secondary" size="sm" onClick={() => void copyAssetImage(focused)}><Copy size={14} />复制图片</Button>}
                {focused.imageId && <Button variant="secondary" size="sm" onClick={() => void saveAssetImage(focused)}><ImageDown size={14} />下载图片</Button>}
              </div>
              <Field label="上传设定图（PNG / JPEG / WebP）">
                <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={`上传「${focused.name}」设定图`}
                  onChange={event => { const picked = event.target.files?.[0]; event.target.value = ''; if (picked) generation.uploadAssetImage(focused.id, picked); }} />
              </Field>
              <div className="row wrap">
                <Button variant="secondary" size="sm" onClick={() => void generation.generateAssetImage(focused.id)}><Sparkles size={14} />生成设定图</Button>
                <Button variant="secondary" size="sm" onClick={() => { onClose(); navigate(`settings/templates?kind=image&sub=${focused.kind === 'voice' ? 'character' : focused.kind}&scope=project&series=${series.id}&episode=${episode.id}`); }}><Wand2 size={14} />编辑模板</Button>
              </div>
            </div>
          </div>
        </div>}
    {/* 从这里直接进「生图」模板的对应品类段，省掉「设置 → 模板 → 找品类」三跳。 */}
    {!focused && <div className="row end">
      {kind !== 'voice' && <Button variant="secondary" onClick={() => { onClose(); navigate(`settings/templates?kind=image&sub=${kind}&scope=project&series=${series.id}&episode=${episode.id}`); }}>编辑{assetKindLabel[kind]}模板</Button>}
      <Button variant="secondary" onClick={onClose}>关闭</Button>
    </div>}
    {focused && <div className="row end"><Button variant="secondary" onClick={onClose}>关闭</Button></div>}
  </Modal>
    {/* 确认框自己是一个弹窗，必须与资产弹窗平级，不能嵌进去。 */}
    <AssetBatchConfirm open={batchConfirming} onClose={() => setBatchConfirming(false)} assets={assets} settings={settings}
      onStart={ids => void generation.generateAssetImages(ids)} />
    {pendingDelete && <AssetDeleteConfirm asset={pendingDelete} episode={episode}
      onClose={() => setPendingDelete(undefined)}
      onConfirm={() => { const target = pendingDelete; setPendingDelete(undefined); deleteForm(target); }} />}
  </>;
}

function ModelsDialog({ open, onClose, navigate }: { open: boolean; onClose: () => void; navigate: (route: string) => void }) {
  const { settings } = useStudio();
  return <Modal open={open} onClose={onClose} title="模型插件" description="模型与端点配置在设置页统一管理，这里只显示当前生效的一套。">
    <div className="stack small">
      <p>剧本：<strong>{settings.scriptProvider}</strong> · {modelFor(settings, settings.scriptProvider, 'script')}</p>
      <p>生图：<strong>{settings.imageProvider}</strong> · {modelFor(settings, settings.imageProvider, 'image')}</p>
      <p>视频：<strong>{settings.videoProvider}</strong> · {modelFor(settings, settings.videoProvider, 'video')}</p>
      <p>配音：{settings.speechModel}</p>
      <div className="row end"><Button variant="secondary" onClick={onClose}>关闭</Button><Button onClick={() => { onClose(); navigate('settings'); }}>打开模型配置</Button></div>
    </div>
  </Modal>;
}

/** 删除形态前的确认：把它会连带什么写清楚，别让人删完才发现分镜里少了一个人。 */
function AssetDeleteConfirm({ asset, episode, onClose, onConfirm }: {
  asset: Asset; episode: Episode; onClose: () => void; onConfirm: () => void;
}) {
  const shots = episode.shots.filter(shot =>
    shot.assetIds.includes(asset.id) || shot.references.some(ref => ref.assetId === asset.id) || shot.dialogues.some(line => line.speakerId === asset.id));
  const lines = episode.shots.flatMap(shot => shot.dialogues.filter(line => line.speakerId === asset.id));
  return <Modal open onClose={onClose} title="删除这个形态" description="删完提示里会留 8 秒「撤销」，过期才真删。">
    <div className="stack">
      <p className="small">将删除 <strong>{asset.name}</strong>（{assetKindLabel[asset.kind]}）。</p>
      <ul className="small muted batch-list">
        <li>关联 {shots.length} 个镜头：这些镜头会取消挂载它，并被标为「待更新」。</li>
        <li>{lines.length ? `${lines.length} 句台词用它说话：台词保留，说话人改成旁白。` : '没有台词用它说话。'}</li>
        {asset.imageId && <li>设定图会一并删除；在撤销窗口内撤回则不会删。</li>}
      </ul>
      <div className="row end"><Button variant="secondary" onClick={onClose}>取消</Button><Button onClick={onConfirm}>删除</Button></div>
    </div>
  </Modal>;
}

function SettingsDialog({ open, series, onClose, navigate }: { open: boolean; series: Series; onClose: () => void; navigate: (route: string) => void }) {
  return <Modal open={open} onClose={onClose} title="系统设置" description="画幅与分辨率跟着系列走，避免同一部作品一会儿竖一会儿横。">
    <div className="stack small">
      <p>当前系列画幅 <strong>{series.aspect}</strong>，分辨率 <strong>{series.resolution}</strong>。</p>
      <p className="muted">改这两项要到系列页。改了之后已生成的视频需要重新生成才会套用新画幅。</p>
      <div className="row end"><Button variant="secondary" onClick={onClose}>关闭</Button><Button onClick={() => { onClose(); navigate(`library/${series.id}`); }}>去系列页</Button></div>
    </div>
  </Modal>;
}

function MoreDialog({ open, onClose, navigate, episode }: { open: boolean; onClose: () => void; navigate: (route: string) => void; episode: Episode }) {
  return <Modal open={open} onClose={onClose} title="更多" description="不常用但有用的操作。">
    <div className="stack">
      <Button variant="outline" onClick={() => void copyText(episode.storyboardJson ?? '')} disabled={!episode.storyboardJson}>复制本集分镜原文</Button>
      <Button variant="outline" onClick={() => void copyText(episode.screenplay ?? '')} disabled={!episode.screenplay}>复制本集剧本</Button>
      <Button variant="outline" onClick={() => { onClose(); navigate('chat'); }}>去聊天室</Button>
      <div className="row end"><Button variant="secondary" onClick={onClose}>关闭</Button></div>
    </div>
  </Modal>;
}

/** 批量补齐设定图前的确认：说清几张、花谁的钱、哪些会被跳过。 */
function AssetBatchConfirm({ open, onClose, assets, settings, onStart }: {
  open: boolean; onClose: () => void; assets: Asset[]; settings: Settings; onStart: (ids: string[]) => void;
}) {
  // 「缺图」不能只看 imageId：浏览器清过本地存储后 id 还在、文件没了。
  // 打开时实际读一遍，否则按钮会对着空框说「都已经有图了」。
  const [scan, setScan] = useState<{ targets: Asset[]; skipping: number } | null>(null);
  useEffect(() => {
    if (!open) { setScan(null); return; }
    let active = true;
    void (async () => {
      const targets: Asset[] = [];
      for (const asset of assets) {
        if (!asset.imageId) { targets.push(asset); continue; }
        if (!(await getMedia(asset.imageId))) targets.push(asset);
      }
      if (!active) return;
      setScan({ targets, skipping: targets.filter(asset => !asset.lock.trim() && !asset.description.trim()).length });
    })();
    return () => { active = false; };
  }, [open, assets]);
  const targets = scan?.targets ?? [];
  const ready = targets.filter(asset => asset.lock.trim() || asset.description.trim());
  const skipped = scan?.skipping ?? 0;
  const endpoint = endpointById(settings, settings.imageProvider);
  const model = modelFor(settings, settings.imageProvider, 'image');
  return <Modal open={open} onClose={onClose} title="确认补齐设定图" description="确认后才会调用付费接口。一张一张来，可以随时在任务托盘里停下。">
    <div className="stack">
      {!scan ? <p className="small muted">正在核对哪些资产真的缺图…</p> : <>
        <p className="small">将生成 <strong>{ready.length}</strong> 张设定图，使用 {endpoint?.name ?? settings.imageProvider} · {model || '未选择模型'}。</p>
        {skipped > 0 && <p className="small muted">另有 {skipped} 个资产还没写固定描述，这次会跳过——先补描述再生成，否则出的图和后续镜头对不上。</p>}
        <p className="small muted">已经有图的资产不会被重做；本机丢失的图会重新生成。</p>
        <ul className="small muted batch-list">{ready.slice(0, 6).map(asset => <li key={asset.id}>{asset.name}</li>)}</ul>
        {ready.length > 6 && <p className="small muted">其余 {ready.length - 6} 个按各自描述生成。</p>}
      </>}
      <div className="row end">
        <Button variant="secondary" onClick={onClose}>取消</Button>
        {/* 传全部缺图的 id（而不是只传有描述的）：跳过几个要在跑完的汇总里说清，
            外层替它过滤掉的话，用户就永远不知道有几个被跳过了。 */}
        <Button disabled={!ready.length} onClick={() => { onClose(); onStart(targets.map(asset => asset.id)); }}>确认并开始生成</Button>
      </div>
    </div>
  </Modal>;
}
  function PreviewDialog({ open, episode, onClose }: { open: boolean; episode: Episode; onClose: () => void }) {
  return <Modal open={open} onClose={onClose} wide title="预览本集" description="按镜号顺序播放已导入或已生成的视频。">
    <div className="preview-strip">{episode.shots.map(shot => <ShotPreview key={shot.id} episode={episode} shot={shot} />)}</div>
  </Modal>;
}

function ShotPreview({ episode, shot }: { episode: Episode; shot: Shot }) {
  const video = useVideo(episode.id, shot.id);
  const src = video?.url ?? shot.video?.url;
  return <figure className="preview-item">
    {src ? <video src={src} controls playsInline muted /> : <div className="video-placeholder"><Film size={20} /><span className="small muted">第{shot.number}镜 暂无视频</span></div>}
    <figcaption className="small muted">第{shot.number}镜 · {shot.duration}s</figcaption>
  </figure>;
}

function BatchConfirm({ generation, episode, series }: { generation: ReturnType<typeof useEpisodeGeneration>; episode: Episode; series: Series }) {
  const { batch, checking, batchIssues } = generation;
  if (!batch) return null;
  const close = () => { if (!checking) generation.setBatch(undefined); };
  return <Modal open onClose={close} wide title={batch.kind === 'video' ? '确认生成视频' : '确认生成配音'} description="整批检查通过后才会调用付费接口。">
    <div className="stack">
      <p className="small muted">{series.name} · {episodeLabel(episode)} · {batch.model} · 共 {batch.ids.length} 镜</p>
      {batch.kind === 'video' && batch.drafts.map(draft => {
        const { shot, plan } = draft;
        const duration = videoDurationIssue(shot.duration, batch.model);
        return <section className="panel stack-tight" key={shot.id}>
          <strong>第{shot.number}镜 · {shot.duration} 秒</strong>
          {duration && <p className="small alert">{duration} 关闭确认页，在分镜表修改时长。</p>}
          {batchIssues[shot.id]?.filter(message => message !== duration).map(message => <p className="small alert" key={message}>{message}</p>)}
          {plan.attached.length > 0 ? <p className="small muted">{plan.attached.map(item => `图${item.order} ${item.name}（${attachmentRoleLabels[item.role]}）`).join(' · ')}</p>
            : <p className="small muted">不发送图片，本镜按文字生成。</p>}
          {!!plan.missing.length && <p className="small muted">未制作设定图：{plan.missing.map(item => item.name).join('、')}。</p>}
          {plan.candidates.length > MAX_ATTACHMENTS && <fieldset disabled={checking} className="stack-tight">
            <legend>选择本次附件（最多 {MAX_ATTACHMENTS} 张，不改资产关联）</legend>
            {plan.candidates.map(item => <label key={item.assetId} className="row small">
              <input type="checkbox" checked={draft.selection?.includes(item.assetId) ?? false} disabled={(draft.selection?.length ?? 0) >= MAX_ATTACHMENTS && !draft.selection?.includes(item.assetId)}
                onChange={event => { const checked = event.target.checked; generation.editDraft(shot.id, previous => ({ ...previous, selection: checked ? [...(previous.selection ?? []), item.assetId] : previous.selection?.filter(id => id !== item.assetId) })); }} />
              {item.name}
            </label>)}
          </fieldset>}
          <details>
            <summary className="small">查看本镜最终提示词</summary>
            <div className="stack-tight">
              <Field label="本次补充" hint="例如：抬眼前停半秒，镜头慢推。不会改写模板。"><textarea rows={2} disabled={checking} value={draft.note} onChange={event => { const note = event.target.value; generation.editDraft(shot.id, previous => ({ ...previous, note })); }} /></Field>
              <Field label="实际发送的提示词"><textarea rows={6} readOnly value={draft.prompt} /></Field>
              <Button variant="secondary" size="sm" onClick={() => void copyText(draft.prompt)}><Copy size={14} />复制最终提示词</Button>
            </div>
          </details>
        </section>;
      })}
      {batch.kind === 'speech' && batch.ids.map(id => <pre key={id}>{batch.speech[id].map(line => `${line.voiceId} · ${line.speed}×
${line.text}`).join('\n\n')}</pre>)}
      <div className="row end"><Button variant="secondary" disabled={checking} onClick={close}>取消</Button><Button disabled={checking || batch.drafts.some(draft => videoDurationIssue(draft.shot.duration, batch.model) || (draft.plan.candidates.length > MAX_ATTACHMENTS && draft.selection === undefined))} onClick={() => void generation.run()}>{checking ? '正在检查本批镜头…' : '确认并开始生成'}</Button></div>
    </div>
  </Modal>;
}
