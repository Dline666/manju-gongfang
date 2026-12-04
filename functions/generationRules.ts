/** 浏览器预检与 Function 使用同一份请求限制。 */
export const GENERATION_BODY_LIMIT = 16 * 1024 * 1024;
export const CHAT_PROMPT_LIMIT = 64_000;
export const VIDEO_PROMPT_LIMIT = 7_000;
export const VIDEO_ATTACHMENT_LIMIT = 9;
export const VIDEO_IMAGE_MIME = /^image\/(png|jpeg|jpg|webp|heic|heif)$/;
export type VideoImageRole = 'reference_image' | 'first_frame' | 'last_frame';

export function videoDurationRange(model: string) {
  return { min: model === 'MiniMax-H3-Max' ? 5 : 4, max: 15 };
}
export function validVideoDuration(duration: unknown, model: string): duration is number {
  const { min, max } = videoDurationRange(model);
  return typeof duration === 'number' && Number.isInteger(duration) && duration >= min && duration <= max;
}
export function validVideoImageRole(role: unknown): role is VideoImageRole {
  return role === 'reference_image' || role === 'first_frame' || role === 'last_frame';
}
export function validVideoImageRoles(roles: readonly VideoImageRole[]) {
  const first = roles.filter(role => role === 'first_frame').length;
  const last = roles.filter(role => role === 'last_frame').length;
  return roles.length <= VIDEO_ATTACHMENT_LIMIT && first <= 1 && last <= 1 && (!last || first === 1)
    && (!(first || last) || first + last === roles.length);
}
