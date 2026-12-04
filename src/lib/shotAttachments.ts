// 一镜到底挂了哪些图：提示词、提交请求、界面序号三处都从这里取，别各算各的。
// 之前 shot.references 恒为空，视频请求一张图都没发过，而提示词又在别处按 assets 列表
// 自己编号——两边口径不同，图序永远对不上。
import type { Asset, Shot } from '../domain/types';
import { VIDEO_ATTACHMENT_LIMIT, type VideoImageRole } from '../../functions/generationRules';

/** 后端只认这三种 role；参考图与首尾帧不能混用（见 functions/handler.ts 的校验）。 */
export type AttachmentRole = VideoImageRole;

export interface Attachment {
  assetId: string;
  name: string;
  role: AttachmentRole;
  imageId: string;
  /** 从 1 开始，就是提示词里的「图N」，也是请求里 content 的顺序。 */
  order: number;
  /** 本镜主体：提示词要专门说明「以这张为准」。 */
  subject: boolean;
}

export interface AttachmentPlan {
  attached: Attachment[];
  /** 本镜挂了、但那个资产还没有设定图。照常生成，但要在提示词里说清少发了什么。 */
  missing: { assetId: string; name: string }[];
  /** 超出上限被丢掉的（后端一次最多收 9 张）。 */
  dropped: string[];
  candidates: Attachment[];
}

export const MAX_ATTACHMENTS = VIDEO_ATTACHMENT_LIMIT;
export const attachmentRoleLabels: Record<AttachmentRole, string> = { reference_image: '参考图', first_frame: '首帧', last_frame: '尾帧' };

/**
 * 排序规则要可预测：主体 → 其余角色 → 场景 → 道具，同组按 assetIds 顺序。
 * 不看名字猜，也不看挂载先后——用户调整资产顺序就能调整图序。
 */
function rankOf(shot: Shot, asset: Asset): number {
  if (shot.subjects?.includes(asset.id)) return 0;
  if (asset.kind === 'character') return 1;
  if (asset.kind === 'scene') return 2;
  return 3;
}

export function shotAttachments(all: Asset[], shot: Shot, chosen?: readonly string[]): AttachmentPlan {
  const byId = new Map(all.map(asset => [asset.id, asset]));
  const explicit = new Map(shot.references.map(item => [item.assetId, item.role]));
  const frames = shot.references.some(item => item.role !== 'reference_image');
  const ids = frames ? [...explicit.keys()] : [...new Set([...shot.assetIds, ...explicit.keys()])];
  const assets = ids.flatMap(id => {
    const asset = byId.get(id);
    return asset && asset.kind !== 'voice' ? [asset] : [];
  });
  if (frames) assets.sort((a, b) => Number(explicit.get(a.id) === 'last_frame') - Number(explicit.get(b.id) === 'last_frame'));
  else assets.sort((a, b) => rankOf(shot, a) - rankOf(shot, b));
  const missing: AttachmentPlan['missing'] = [];
  const candidates: Attachment[] = [];
  for (const { id, name, imageId } of assets) {
    if (!imageId) { missing.push({ assetId: id, name }); continue; }
    candidates.push({ assetId: id, name, role: explicit.get(id) ?? 'reference_image', imageId, order: candidates.length + 1, subject: false });
  }
  const requested = chosen ? candidates.filter(item => chosen.includes(item.assetId)) : candidates;
  const attached = requested.slice(0, MAX_ATTACHMENTS).map((item, index) => ({
    ...item, order: index + 1,
    subject: item.role === 'reference_image' && (shot.subjects?.length ? shot.subjects.includes(item.assetId) : index === 0),
  }));
  const used = new Set(attached.map(item => item.assetId));
  return { attached, missing, dropped: candidates.filter(item => !used.has(item.assetId)).map(item => item.name), candidates };
}

/** 图片在请求里和提示词里必须同序，所以这里只负责把「图N」翻译成一句话。 */
export function attachmentLine(attachment: Attachment): string {
  return `图${attachment.order}：${attachmentRoleLabels[attachment.role]} · ${attachment.name}${attachment.subject ? '（本镜主体，脸型 / 发型 / 服装以此为准）' : ''}`;
}
