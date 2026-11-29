// 一镜到底挂了哪些图：提示词、提交请求、界面序号三处都从这里取，别各算各的。
// 之前 shot.references 恒为空，视频请求一张图都没发过，而提示词又在别处按 assets 列表
// 自己编号——两边口径不同，图序永远对不上。
import type { Asset, Shot } from '../domain/types';

/** 后端只认这三种 role；参考图与首尾帧不能混用（见 functions/handler.ts 的校验）。 */
export type AttachmentRole = 'reference_image' | 'first_frame' | 'last_frame';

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
}

export const MAX_ATTACHMENTS = 9;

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

export function shotAttachments(all: Asset[], shot: Shot): AttachmentPlan {
  const byId = new Map(all.map(asset => [asset.id, asset]));
  const seen = new Set<string>();
  // assetIds 是分镜挂载的权威列表；references 里可能有 assetIds 之外的旧数据，一并收进来。
  const candidates: Asset[] = [];
  for (const id of [...shot.assetIds, ...shot.references.map(item => item.assetId)]) {
    if (seen.has(id)) continue;
    seen.add(id);
    const asset = byId.get(id);
    // 音色不出图，挂上去也没有图可发。
    if (asset && asset.kind !== 'voice') candidates.push(asset);
  }
  candidates.sort((a, b) => rankOf(shot, a) - rankOf(shot, b));
  const attached: Attachment[] = [];
  const missing: { assetId: string; name: string }[] = [];
  const dropped: string[] = [];
  for (const asset of candidates) {
    if (!asset.imageId) { missing.push({ assetId: asset.id, name: asset.name }); continue; }
    if (attached.length >= MAX_ATTACHMENTS) { dropped.push(asset.name); continue; }
    attached.push({ assetId: asset.id, name: asset.name, role: 'reference_image', imageId: asset.imageId, order: attached.length + 1, subject: false });
  }
  // 没人标主体时，第一张（排序后最靠前的角色）就是主体：提示词总得有个「以谁为准」。
  const subjects = shot.subjects?.length ? new Set(shot.subjects) : new Set(attached.length ? [attached[0].assetId] : []);
  for (const attachment of attached) attachment.subject = subjects.has(attachment.assetId);
  return { attached, missing, dropped };
}

/** 图片在请求里和提示词里必须同序，所以这里只负责把「图N」翻译成一句话。 */
export function attachmentLine(attachment: Attachment): string {
  return `图${attachment.order}：参考图 · ${attachment.name}${attachment.subject ? '（本镜主体，脸型 / 发型 / 服装以此为准）' : ''}`;
}