import { useEffect, useRef, useState } from 'react';
import type { Asset, Project, Shot, VideoTask } from '../../domain/types';
import { speakerName } from '../../domain/types';
import type { Episode, Series } from '../../domain/series';
import type { PromptTemplateSet } from '../../domain/types';
import { getStudio, setAssetImage, updateEpisode } from '../../store/studio';
import { releaseVideo, setVideo } from '../../store/media';
import { ApiError, callApi, callBinary, credentials, errorMessage, type ImageResult } from '../../lib/api';
import { videoPrompt, imagePrompt, fixedDescription } from '../../lib/prompts';
import { PROMPT_LIMITS } from '../../lib/promptSpec';
import { withSeriesSetup } from '../../lib/promptScope';
import { fixedHash, generatedImageBlob, validateImage } from '../../lib/imageFile';
import { modelFor } from '../../lib/endpoints';
import { shotAttachments, type AttachmentPlan } from '../../lib/shotAttachments';
import { preflightVideoBatch, type VideoDraft } from './videoBatch';
import { referenceAssetFor, splitFormName } from './assetForms';
import { joinSpeech } from '../../lib/dubbing';
import { putMedia, getMedia, blobDataUrl, mediaDuration } from '../../store/media';
import { finishJob, startJob, updateJob } from '../../store/jobs';
import { runPool } from '../../lib/pool';
import { toast } from 'sonner';

/** 一集被当作 Project 用：导出、校验、提示词拼装的函数都吃 Project。 */
export function asProject(episode: Episode): Project {
  return episode;
}

export function patchShot(seriesId: string, episodeId: string, shotId: string, patch: Partial<Shot>) {
  updateEpisode(seriesId, episodeId, episode => ({
    ...episode,
    shots: episode.shots.map(shot => shot.id === shotId ? { ...shot, ...patch } : shot),
  }));
}

/** 取最新的某一镜：轮询回来时旧引用可能已经过期。 */
function currentShot(episodeId: string, shotId: string, revision?: number, seriesId?: string) {
  const series = seriesId
    ? getStudio().series.find(item => item.id === seriesId)
    : getStudio().series.find(item => item.episodes.some(episode => episode.id === episodeId));
  const episode = series?.episodes.find(item => item.id === episodeId);
  if (!episode) return undefined;
  if (revision !== undefined && episode.revision !== revision) return undefined;
  return episode.shots.find(shot => shot.id === shotId);
}

export function speechLines(episode: Project, shot: Shot) {
  return shot.dialogues.filter(line => line.text.trim()).map(line => {
    const name = speakerName(episode, line);
    const bound = episode.assets.find(asset => asset.id === line.speakerId && asset.kind === 'character');
    const named = !bound && name ? episode.assets.filter(asset => asset.kind === 'character' && asset.name.trim() === name.trim()) : [];
    if (!bound && named.length > 1) throw new Error(`镜头 ${shot.number} 的「${name}」匹配多个角色，请核对本集资产。`);
    const speaker = bound ?? named[0];
    const voice = episode.assets.find(asset => asset.kind === 'voice' && asset.id === speaker?.voiceAssetId)
      ?? (!speaker ? episode.assets.find(asset => asset.kind === 'voice') : undefined);
    if (!voice?.voiceId) throw new Error(`镜头 ${shot.number} 的${speaker?.name || name || '旁白'}尚未绑定音色，请到剧集资产里选择。`);
    return { text: line.text, voiceId: voice.voiceId, speed: voice.speed || 1 };
  });
}

type Batch = {
  kind: 'video' | 'speech';
  ids: string[];
  revision: number;
  provider: string;
  model: string;
  drafts: VideoDraft[];
  templates?: PromptTemplateSet;
  style: Series['style'];
  dramaMode: Series['dramaMode'];
  followGlobalVisual: Series['followGlobalVisual'];
  sceneLayouts: Series['sceneLayouts'];
  config: Series['promptConfig'];
  assets: Episode['assets'];
  episodeConfig: Episode['promptConfig'];
  speech: Record<string, ReturnType<typeof speechLines>>;
};

export const taskLabels: Record<VideoTask['status'], string> = {
  submitting: '提交中', queued: '排队中', running: '生成中', succeeded: '已完成', failed: '生成失败', unknown: '结果未知 · 请检查原平台',
};

/**
 * 一集的视频/配音生成。
 *
 * 生成必须是非阻塞的：对话框随时可关，进度只出现在 JobTray，只有正在进行的那一镜禁用重生成。
 * 轮询在页面还在时继续；页面关掉后不再续，任务本身仍留在服务商那边，可用「取回视频」。
 */
export function useEpisodeGeneration(series: Series, episode: Episode) {
  const [batch, setBatch] = useState<Batch>();
  const [busy, setBusy] = useState(false);
  const [queryError, setQueryError] = useState('');
  const [checking, setChecking] = useState(false);
  const [batchIssues, setBatchIssues] = useState<Record<string, string[]>>({});
  const submitting = useRef(false);
  const stop = useRef(false);
  const pollRef = useRef(false);

  const seriesId = series.id;
  const episodeId = episode.id;
  const revision = episode.revision;

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (!active) return;
      if (!pollRef.current) {
        pollRef.current = true;
        try {
          const seriesNow = getStudio().series.find(item => item.id === seriesId);
          const episodeNow = seriesNow?.episodes.find(item => item.id === episodeId);
          const pendings = (episodeNow?.shots ?? []).filter(shot => {
            const task = shot.task;
            return !!task?.id && ['queued', 'running'].includes(task.status) && !!getStudio().keys[task.provider];
          });
          const generated: number[] = [];
          const lost: number[] = [];
          await runPool(pendings, async shot => {
            if (!active) return;
            const task = shot.task!;
            try {
              const result = await callApi<{ status: 'queued' | 'running' | 'succeeded' | 'failed'; url?: string; error?: string }>(
                'video-status', { ...credentials(task.provider, 'video'), taskId: task.id });
              if (active) setQueryError('');
              const latest = currentShot(episodeId, shot.id, undefined, seriesId);
              if (!latest || latest.task?.id !== task.id) return;
              patchShot(seriesId, episodeId, shot.id, {
                task: { ...task, status: result.status, ...(result.error ? { error: result.error } : {}) },
                ...(result.status === 'succeeded' && result.url ? {
                  video: { url: result.url, name: `镜头${shot.number}.mp4`, duration: shot.duration, origin: 'api' as const },
                  audioMode: shot.dialogues.some(line => line.text.trim()) ? 'dubbing' as const : 'silent' as const,
                  stale: latest.task?.revision !== undefined && latest.task.revision !== (episodeNow?.revision ?? 0),
                } : {}),
              });
              if (result.status === 'failed') lost.push(shot.number);
              if (result.status === 'succeeded') {
                generated.push(shot.number);
                try {
                  const blob = await callBinary('video-download', { ...credentials(task.provider, 'video'), taskId: task.id });
                  const duration = await mediaDuration(blob);
                  if (currentShot(episodeId, shot.id, undefined, seriesId)?.task?.id === task.id) {
                    setVideo(episodeId, shot.id, blob);
                    patchShot(seriesId, episodeId, shot.id, { video: { url: result.url, name: `镜头${shot.number}.mp4`, duration, origin: 'api' } });
                  }
                } catch {
                  toast(`镜头 ${shot.number} 已生成，可用「取回视频」下载；若失败请从原平台导入。`);
                }
              }
            } catch (error) {
              if (active) setQueryError(errorMessage(error));
            }
          }, { concurrency: 3 });
          if (active && generated.length) toast.success(`镜头 ${generated.join('、')} 已生成，可直接预览。`);
          if (active && lost.length) toast.error(`镜头 ${lost.join('、')} 生成失败：详情见分镜表。`);
        } finally {
          pollRef.current = false;
        }
      }
      if (active) timer = setTimeout(poll, 10000);
    }
    timer = setTimeout(poll, 1500);
    return () => { active = false; clearTimeout(timer); };
  }, [seriesId, episodeId]);

  function defaultPrompt(shot: Shot, templates?: PromptTemplateSet, plan?: AttachmentPlan) {
    return videoPrompt(withSeriesSetup(episode, series), { ...shot, audioMode: shot.dialogues.some(line => line.text.trim()) ? 'dubbing' : 'silent' }, templates, plan);
  }

  function videoDraft(shot: Shot, templates?: PromptTemplateSet, selection?: string[], note = ''): VideoDraft {
    const plan = shotAttachments(episode.assets, shot, selection);
    const prompt = [defaultPrompt(shot, templates, plan), note.trim() ? `本次补充：${note.trim()}` : ''].filter(Boolean).join('\n\n');
    return { shot, plan, prompt, selection, note };
  }

  function prepare(kind: 'video' | 'speech', ids: string[]) {
    if (submitting.current) { toast.error('上一批任务还在进行，请等它结束后再提交。'); return; }
    const { settings } = getStudio();
    try {
      const provider = settings.videoProvider;
      const shots = episode.shots.filter(shot => ids.includes(shot.id));
      if (!shots.length) throw new Error('请至少选择一个镜头。');
      const drafts = kind === 'video' ? shots.map(shot => videoDraft(shot, settings.promptTemplates)) : [];
      for (const { shot } of drafts) {
        const unlocked = [...new Set([...shot.assetIds, ...shot.references.map(ref => ref.assetId)])].flatMap(id => {
          const asset = episode.assets.find(item => item.id === id);
          return !asset || (asset.kind !== 'voice' && !asset.lock.trim()) ? [asset?.name ?? id] : [];
        });
        if (unlocked.length) throw new Error(`第${shot.number}镜这些资产还没写固定描述：${unlocked.join('、')}。请先在剧集资产里补上。`);
      }
      credentials(kind === 'video' ? provider : 'minimax', kind === 'video' ? 'video' : 'speech');
      setBatchIssues({});
      setBatch({ kind, ids: shots.map(shot => shot.id), revision, provider,
        model: kind === 'video' ? modelFor(settings, provider, 'video') : settings.speechModel,
        templates: settings.promptTemplates, style: series.style, dramaMode: series.dramaMode, followGlobalVisual: series.followGlobalVisual, sceneLayouts: series.sceneLayouts,
        config: series.promptConfig, assets: episode.assets, episodeConfig: episode.promptConfig, drafts,
        speech: kind === 'speech' ? Object.fromEntries(shots.map(shot => [shot.id, speechLines(episode, shot)])) : {},
      });
    } catch (error) { toast.error(errorMessage(error)); }
  }

  function editDraft(id: string, change: (draft: VideoDraft) => { selection?: string[]; note: string }) {
    setBatchIssues({});
    setBatch(previous => previous && { ...previous, drafts: previous.drafts.map(draft => {
      if (draft.shot.id !== id) return draft;
      const { selection, note } = change(draft);
      return videoDraft(draft.shot, previous.templates, selection, note);
    }) });
  }

  function batchStillCurrent(current: Batch) {
    const state = getStudio();
    const liveSeries = state.series.find(item => item.id === seriesId);
    const live = liveSeries?.episodes.find(item => item.id === episodeId);
    return live?.revision === current.revision && live.assets === current.assets && live.promptConfig === current.episodeConfig
      && current.ids.every(id => live.shots.some(shot => shot.id === id)) && liveSeries?.style === current.style && liveSeries?.promptConfig === current.config
      && liveSeries?.dramaMode === current.dramaMode && liveSeries?.followGlobalVisual === current.followGlobalVisual && liveSeries?.sceneLayouts === current.sceneLayouts
      && state.settings.promptTemplates === current.templates && state.settings.videoProvider === current.provider
      && modelFor(state.settings, current.provider, 'video') === current.model;
  }

  async function run() {
    if (!batch || submitting.current) return;
    const current = batch;
    submitting.current = true;
    let payloads: Awaited<ReturnType<typeof preflightVideoBatch>>['payloads'];
    if (current.kind === 'video') {
      setChecking(true);
      try {
        if (!batchStillCurrent(current)) throw new Error('分镜、素材或模型设置已更改，请关闭并重新确认。');
        const auth = credentials(current.provider, 'video');
        const preflight = await preflightVideoBatch(current.drafts, auth, async id => {
          const blob = await getMedia(id);
          return blob ? blobDataUrl(blob) : undefined;
        });
        if (!batchStillCurrent(current) || credentials(current.provider, 'video').key !== auth.key) throw new Error('分镜、素材或模型设置已更改，请关闭并重新确认。');
        setBatchIssues(preflight.issues);
        payloads = preflight.payloads;
        if (!payloads) return;
      } catch (error) { toast.error(errorMessage(error)); return; }
      finally { setChecking(false); submitting.current = false; }
    }
    submitting.current = true;
    setBatch(undefined);
    setBusy(true);
    stop.current = false;
    const jobId = startJob({
      kind: current.kind,
      label: current.kind === 'video' ? `生成视频（${current.ids.length} 镜）` : `生成配音（${current.ids.length} 镜）`,
      cancel: () => { stop.current = true; },
    });
    try {
      for (const id of current.ids) {
        if (stop.current) break;
        const shot = currentShot(episodeId, id, current.revision, seriesId);
        if (!shot) throw new Error('本集内容已发生变化，剩余任务未提交，请重新确认。');
        updateJob(jobId, { detail: `正在处理镜头 ${shot.number}` });
        if (current.kind === 'video') {
          if (!batchStillCurrent(current)) throw new Error('分镜、素材或模型设置已更改，剩余任务未提交。');
          if (shot.task && ['queued', 'running', 'submitting'].includes(shot.task.status)) continue;
          if (shot.task?.status === 'unknown') throw new Error(`第${shot.number}镜上次提交结果未知，请先到原平台核对。`);
          const payload = payloads!.get(id)!;
          if (credentials(current.provider, 'video').key !== payload.key) throw new Error('视频服务密钥已更改，剩余任务未提交。');
          const task: VideoTask = {
            provider: current.provider === 'minimax' ? 'minimax' : 'seedance',
            model: current.model, status: 'submitting', revision: current.revision, createdAt: new Date().toISOString(),
          };
          patchShot(seriesId, episodeId, id, { task });
          try {
            const result = await callApi<{ id: string; status: 'queued' }>('video-create', payload);
            if (currentShot(episodeId, id, undefined, seriesId)?.task?.createdAt === task.createdAt) {
              patchShot(seriesId, episodeId, id, { task: { ...task, id: result.id, status: 'queued' } });
            }
          } catch (error) {
            if (currentShot(episodeId, id, undefined, seriesId)?.task?.createdAt === task.createdAt) {
              patchShot(seriesId, episodeId, id, {
                task: { ...task, status: error instanceof ApiError && error.code === 'submission_unknown' ? 'unknown' : 'failed', error: errorMessage(error) },
              });
            }
            throw error;
          }
        } else {
          const lines = current.speech[id];
          const parts: Blob[] = [];
          for (const [index, line] of lines.entries()) {
            updateJob(jobId, { detail: `镜头 ${shot.number} · 第 ${index + 1} / ${lines.length} 句` });
            parts.push(await callBinary('speech', { ...credentials('minimax', 'speech'), model: current.model, ...line }));
          }
          if (!parts.length) continue;
          const joined = await joinSpeech(parts);
          const mediaId = await putMedia(joined.blob);
          if (currentShot(episodeId, id, current.revision, seriesId)) {
            patchShot(seriesId, episodeId, id, { audio: { mediaId, name: `镜头${shot.number}-配音.wav`, duration: joined.duration }, audioMode: 'dubbing' });
          }
        }
      }
      if (stop.current) {
        finishJob(jobId, 'canceled');
        toast('已停止后续任务，先前已受理的任务仍可查询。');
      } else {
        finishJob(jobId, 'done');
        toast.success(current.kind === 'video' ? '已提交本批任务，正在查询生成状态' : '本批配音已生成，请试听并检查时长');
      }
    } catch (error) {
      finishJob(jobId, 'failed', error instanceof ApiError ? error.code : undefined);
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  /** 导入本地视频：视频本体只存在于本次会话，存档只留文件名与时长。 */
  async function uploadVideo(shot: Shot, file: File) {
    if (file.size > 200 * 1024 * 1024) { toast.error('文件过大，请使用较短、较低码率的镜头素材。'); return; }
    if (!file.type.startsWith('video/')) { toast.error('请选择正确的视频文件。'); return; }
    try {
      const duration = await mediaDuration(file, 'video');
      setVideo(episodeId, shot.id, file);
      patchShot(seriesId, episodeId, shot.id, { video: { name: file.name, duration, origin: 'upload' }, task: undefined, stale: false });
      toast.success('视频已导入，刷新后需要重新选择');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function uploadAudio(shot: Shot, file: File) {
    if (file.size > 30 * 1024 * 1024) { toast.error('音频过大，请压缩后再导入。'); return; }
    if (!file.type.startsWith('audio/')) { toast.error('请选择正确的音频文件。'); return; }
    try {
      const duration = await mediaDuration(file, 'audio');
      const mediaId = await putMedia(file);
      patchShot(seriesId, episodeId, shot.id, { audio: { mediaId, name: file.name, duration }, audioMode: 'dubbing' });
      toast.success('配音已保存到本机');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  /** 取回已生成但没下载到本机的视频。 */
  async function retrieve(shot: Shot) {
    if (!shot.task?.id) return;
    try {
      const file = await callBinary('video-download', { ...credentials(shot.task.provider, 'video'), taskId: shot.task.id });
      const duration = await mediaDuration(file);
      if (currentShot(episodeId, shot.id, undefined, seriesId)?.task?.id === shot.task.id) {
        setVideo(episodeId, shot.id, file);
        patchShot(seriesId, episodeId, shot.id, { video: { ...shot.video!, name: `镜头${shot.number}.mp4`, origin: 'api', duration } });
      }
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  function removeVideo(shot: Shot) {
    releaseVideo(episodeId, shot.id);
    patchShot(seriesId, episodeId, shot.id, { video: undefined, task: undefined, stale: false });
  }

  /**
   * 给一个资产生设定图。跟视频一样先查内容再查 Key：
   * 固定描述为空时，生出来的图这一镜用不了，先说这件事。
   */
  /**
   * 生成一个资产的设定图。
   * quiet：批量调用时用——不自己弹提示、不另开任务窗，出错抛给外层汇总；
   * jobId/signal 由批量传入，好让一个任务窗管住整批、一次取消停掉全部。
   */
  async function generateAssetImage(assetId: string, settings?: { quiet?: boolean; signal?: AbortSignal; jobId?: string }) {
    const quiet = settings?.quiet === true;
    const ownJob = !settings?.jobId;
    const state = getStudio();
    const series = state.series.find(item => item.id === seriesId);
    const live = series?.episodes.find(item => item.id === episodeId);
    const asset = live?.assets.find(item => item.id === assetId);
    if (!asset) { if (quiet) throw new Error('资产已不存在'); toast.error('资产已不存在，本次不生成。'); return; }
    if (!asset.lock.trim() && !asset.description.trim()) {
      const message = `「${asset.name}」还没有固定描述，先生成会得到一张对不上后续镜头的图。请先补上。`;
      if (quiet) throw new Error(message);
      toast.error(message);
      return;
    }
    try {
      const provider = state.settings.imageProvider;
      const auth = credentials(provider, 'image');
      // 参考图先解析再拼提示词：只有图真的取到了，提示词里才写「参考图是某某」。
      // 反过来先写文字再取图，取不到就会留下一句指向不存在的图的话。
      const source = referenceAssetFor(asset, live!.assets);
      const sourceImage = source?.imageId ? await getMedia(source.imageId) : undefined;
      const reference = sourceImage ? await blobDataUrl(sourceImage) : undefined;
      const form = source ? splitFormName(source.name).form : '';
      const mount = sourceImage && source ? { name: source.name, ...(form ? { form } : {}) } : undefined;
      const prompt = imagePrompt(withSeriesSetup(live!, series!), asset, state.settings.promptTemplates, mount);
      if (!prompt.trim()) throw new Error('图片提示词不能为空：请在提示词设置里补充内容。');
      if (prompt.length > PROMPT_LIMITS['image-character']) throw new Error(`图片提示词超过 ${PROMPT_LIMITS['image-character']} 字，请精简设定或规则后再试。`);
      // 记下提交时的模型与固定描述：中途被改掉就把结果丢掉，不能悄悄写进存档。
      const hash = fixedHash(fixedDescription(asset));
      const model = auth.model;
      const controller = new AbortController();
      const jobId = settings?.jobId ?? startJob({ kind: 'image', label: `生成「${asset.name}」设定图`, cancel: () => controller.abort() });
      // 宿主的取消信号（批量那个「停止」）要能停掉当前这张。
      const relay = () => controller.abort();
      settings?.signal?.addEventListener('abort', relay, { once: true });
      try {
        if (!quiet) updateJob(jobId, { detail: '生成图片中' });
        const result = await callApi<ImageResult>('image', { provider: auth.provider, key: auth.key, model: auth.model, ...(auth.baseUrl ? { baseUrl: auth.baseUrl } : {}), prompt, ...(reference ? { reference } : {}) }, controller.signal);
        const after = getStudio().series.find(item => item.id === seriesId)?.episodes.find(item => item.id === episodeId);
        const nowAsset = after?.assets.find(item => item.id === assetId);
        if (!nowAsset) throw new Error('资产已删除，本次结果不写入。');
        if (fixedHash(fixedDescription(nowAsset)) !== hash) throw new Error('固定描述已修改，本次结果不写入。请重新生成。');
        if (getStudio().settings.imageProvider !== provider || modelFor(getStudio().settings, provider, 'image') !== model) throw new Error('图片模型设置已改变，请重新确认。');
        const imageId = await putMedia(await generatedImageBlob(result));
        setAssetImage(seriesId, episodeId, assetId, imageId);
        if (ownJob) finishJob(jobId, 'done');
        if (!quiet) toast.success(`「${asset.name}」的设定图已保存。`);
      } catch (error) {
        if (ownJob) finishJob(jobId, 'failed', error instanceof ApiError ? error.code : undefined);
        throw error;
      } finally {
        settings?.signal?.removeEventListener('abort', relay);
      }
    } catch (error) {
      if (quiet) throw error;
      toast.error(errorMessage(error));
    }
  }

  /**
   * 批量补齐设定图：只处理还没图的资产，逐个串行跑。
   * 串行不是为了慢，是为了钱和命：同时打十条很可能撞上并发限流，
   * 中途失败也说不清哪几张已经扣过费。一次一张，失败就记下来继续下一张。
   */
  async function generateAssetImages(assetIds: string[]) {
    const live = getStudio().series.find(item => item.id === seriesId)?.episodes.find(item => item.id === episodeId);
    if (!live) { toast.error('本集内容已不存在。'); return; }
    const candidates = assetIds
      .map(id => live.assets.find(asset => asset.id === id))
      .filter((asset): asset is Asset => Boolean(asset));
    // 有 imageId 不等于图还在：浏览器回收本地存储后 id 仍在、文件没了。
    // 这种也要重做，否则按钮会对着一堆空框说「都已经有设定图了」。
    const targets: Asset[] = [];
    for (const asset of candidates) {
      if (!asset.imageId) { targets.push(asset); continue; }
      if (!(await getMedia(asset.imageId))) targets.push(asset);
    }
    if (!targets.length) { toast.error('这批资产都已经有设定图了，不需要再生成。'); return; }
    const ready = targets.filter(asset => asset.lock.trim() || asset.description.trim());
    const skipped = targets.filter(asset => !asset.lock.trim() && !asset.description.trim());
    if (!ready.length) { toast.error('这些资产都还没有固定描述，先生成会得到对不上后续镜头的图。请先补齐描述。'); return; }
    let auth: ReturnType<typeof credentials>;
    try { auth = credentials(getStudio().settings.imageProvider, 'image'); }
    catch (error) { toast.error(errorMessage(error)); return; }
    // 描述被改动时 generateAssetImage 会自己丢结果并抛错，这里不再重复校验。
    const controller = new AbortController();
    const jobId = startJob({ kind: 'image', label: `补齐设定图（${ready.length} 个）`, cancel: () => controller.abort() });
    const failed: string[] = [];
    let done = 0;
    try {
      for (const [index, asset] of ready.entries()) {
        if (controller.signal.aborted) break;
        updateJob(jobId, { detail: `第 ${index + 1}/${ready.length} 张：${asset.name}` });
        try {
          await generateAssetImage(asset.id, { quiet: true, signal: controller.signal, jobId });
          done++;
        } catch (error) {
          if (controller.signal.aborted) break;
          failed.push(`${asset.name}：${errorMessage(error)}`);
        }
      }
      if (controller.signal.aborted) finishJob(jobId, 'failed', 'request_aborted');
      else finishJob(jobId, 'done');
    } finally {
      const parts = [`已生成 ${done} 张设定图`];
      if (skipped.length) parts.push(`跳过 ${skipped.length} 个没有描述的资产`);
      if (failed.length) parts.push(`失败 ${failed.length} 个：${failed.slice(0, 3).join('；')}${failed.length > 3 ? '……' : ''}`);
      if (done && !failed.length && !skipped.length) toast.success(parts.join('，'));
      else toast.error(parts.join('，'));
    }
  }

  function uploadAssetImage(assetId: string, file: File) {
    if (!file.type.startsWith('image/')) { toast.error('请选择图片文件。'); return; }
    void validateImage(file)
      .then(() => putMedia(file))
      .then(imageId => setAssetImage(seriesId, episodeId, assetId, imageId))
      .catch(error => toast.error(errorMessage(error)));
  }

  return {
    batch, busy, queryError,
    setBatch, prepare, run, uploadVideo, uploadAudio, retrieve, removeVideo,
    generateAssetImage, generateAssetImages, uploadAssetImage,
    checking, batchIssues, editDraft,
    defaultPrompt,
  };
}

export { setAssetImage };