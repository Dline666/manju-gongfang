import { GENERATION_BODY_LIMIT, VIDEO_ATTACHMENT_LIMIT, VIDEO_IMAGE_MIME, VIDEO_PROMPT_LIMIT, validVideoDuration, validVideoImageRoles, videoDurationRange } from '../../../functions/generationRules';
import { estimateSpeechSeconds, DIALOGUE_TAIL } from '../../lib/storyboardJson';
import type { Shot } from '../../domain/types';
import { encodeApiBody, type credentials } from '../../lib/api';
import type { AttachmentPlan, AttachmentRole } from '../../lib/shotAttachments';

export function videoDurationIssue(duration: number, model: string) {
  const { min, max } = videoDurationRange(model);
  return validVideoDuration(duration, model) ? undefined : `当前模型只接收 ${min}–${max} 的整数秒，当前 ${duration} 秒。`;
}

export type VideoDraft = { shot: Shot; plan: AttachmentPlan; prompt: string; selection?: string[]; note: string };
type VideoPayload = ReturnType<typeof credentials> & { prompt: string; duration: number; images: { url: string; role: AttachmentRole }[] };

/** 整批先核对并冻结请求；只有全部可用后，调用方才可以开始提交。 */
export async function preflightVideoBatch(drafts: VideoDraft[], auth: ReturnType<typeof credentials>, loadImage: (id: string) => Promise<string | undefined>) {
  const issues: Record<string, string[]> = {};
  const payloads = new Map<string, VideoPayload>();
  const cache = new Map<string, Promise<string | undefined>>();
  for (const { shot, plan, prompt, selection } of drafts) {
    const errors: string[] = [];
    const duration = videoDurationIssue(shot.duration, auth.model);
    if (duration) errors.push(duration);
    const speech = shot.dialogues.reduce((seconds, line) => seconds + estimateSpeechSeconds(line.text.trim()), 0);
    if (speech > 0 && speech + DIALOGUE_TAIL > shot.duration) errors.push(`台词约需 ${speech.toFixed(1)} 秒，另留 ${DIALOGUE_TAIL} 秒收尾；请延长镜头或调整台词。`);
    if (shot.task?.status === 'unknown') errors.push('上次提交结果未知，请先到原平台核对。');
    if (!prompt.trim() || prompt.length > VIDEO_PROMPT_LIMIT) errors.push(`提示词不能为空或超过 ${VIDEO_PROMPT_LIMIT.toLocaleString()} 字符。`);
    if ((!selection && plan.dropped.length) || (selection && selection.length > VIDEO_ATTACHMENT_LIMIT)) errors.push('图片超过 9 张，请选择本次要发送的附件。');
    if (!validVideoImageRoles(plan.attached.map(item => item.role))) errors.push('首尾帧不能与参考图混用，使用尾帧时必须有首帧。');
    if (shot.references.some(ref => ref.role !== 'reference_image' && !plan.attached.some(item => item.assetId === ref.assetId && item.role === ref.role))) errors.push('已指定的首尾帧缺失，请补齐原资产图片。');
    const images: VideoPayload['images'] = [];
    if (!errors.length) for (const attachment of plan.attached) {
      const id = attachment.imageId;
      if (!cache.has(id)) cache.set(id, loadImage(id).catch(() => undefined));
      const url = await cache.get(id);
      if (!url) errors.push(`「${attachment.name}」的图不在本机，请重新上传或生成。`);
      else if (!VIDEO_IMAGE_MIME.test(/^data:([^;]+);base64,/.exec(url)?.[1] ?? '')) errors.push(`「${attachment.name}」的格式不受视频接口支持，请换成 PNG、JPEG 或 WebP。`);
      else images.push({ url, role: attachment.role });
    }
    if (!errors.length) {
      const payload = { ...auth, duration: shot.duration, prompt, images };
      if (new Blob([encodeApiBody('video-create', payload)]).size > GENERATION_BODY_LIMIT) errors.push('这镜的请求超过 16 MB，请减少附件或压缩图片。');
      else payloads.set(shot.id, payload);
    }
    if (errors.length) issues[shot.id] = errors;
  }
  return Object.keys(issues).length ? { issues, payloads: undefined } : { issues, payloads };
}
