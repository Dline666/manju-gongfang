import { useEffect, useState } from 'react';
const videos = new Map<string, { blob: Blob; url: string }>();
const listeners = new Set<() => void>();
export const videoKey = (projectId: string, shotId: string) => `${projectId}:${shotId}`;
export function setVideo(projectId: string, shotId: string, blob: Blob) {
  const key = videoKey(projectId, shotId); const previous = videos.get(key);
  if (previous) URL.revokeObjectURL(previous.url);
  videos.set(key, { blob, url: URL.createObjectURL(blob) }); listeners.forEach(fn => fn());
}
export function releaseVideo(projectId: string, shotId: string) {
  const key = videoKey(projectId, shotId); const previous = videos.get(key);
  if (previous) { URL.revokeObjectURL(previous.url); videos.delete(key); listeners.forEach(fn => fn()); }
}
export const getVideo = (projectId: string, shotId: string) => videos.get(videoKey(projectId, shotId));
export function releaseVideos(projectId: string) { for (const [key, value] of videos) if (key.startsWith(projectId + ':')) { URL.revokeObjectURL(value.url); videos.delete(key); } listeners.forEach(fn => fn()); }
export function useVideo(projectId: string, shotId: string) { const [, update] = useState(0); useEffect(() => { const listener = () => update(n => n + 1); listeners.add(listener); return () => { listeners.delete(listener); }; }, []); return getVideo(projectId, shotId); }
let dbPromise: Promise<IDBDatabase> | undefined;
// 图片以 Blob 存在 IndexedDB 里，而 IndexedDB 属于「best-effort」存储：
// 磁盘紧张或浏览器清理站点数据时会被整块回收，localStorage 里的存档却还在。
// 结果就是「资产还在、图全没了」。persist() 能把这份数据要成持久存储，别再被回收。
let persisted: boolean | undefined;
export async function ensurePersistentStorage(): Promise<boolean> {
  if (persisted !== undefined) return persisted;
  try {
    persisted = (await navigator.storage?.persisted?.()) ?? false;
    if (!persisted && navigator.storage?.persist) persisted = await navigator.storage.persist();
  } catch { persisted = false; }
  return persisted;
}
export const storagePersisted = () => persisted;
/** 记录哪些图片 id 在本机已经读不到：界面要据此说「图丢了」，而不是留一个空框。 */
const missingMedia = new Set<string>();
export const isMediaMissing = (id?: string) => Boolean(id) && missingMedia.has(id!);
export const missingMediaCount = () => missingMedia.size;
// 「丢了」是异步读出来的，外层统计（比如「补齐设定图（缺 N）」）也得跟着重算，
// 否则按钮会一直显示打开那一刻的旧数字。
let mediaVersion = 0;
const mediaListeners = new Set<() => void>();
function bumpMedia() { mediaVersion++; mediaListeners.forEach(listener => listener()); }
export function useMediaVersion() {
  const [, update] = useState(0);
  useEffect(() => { const listener = () => update(n => n + 1); mediaListeners.add(listener); return () => { mediaListeners.delete(listener); }; }, []);
  return mediaVersion;
}
function openDb() {
  return dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('manju-media-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('media');
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(new Error('无法访问本地素材存储。'));
  });
}
export async function putMedia(blob: Blob, id = crypto.randomUUID()) {
  if (blob.type.startsWith('video/')) throw new Error('视频仅可保存在当前会话。');
  void ensurePersistentStorage();
  const db = await openDb();
  await new Promise<void>((resolve, reject) => { const tx = db.transaction('media', 'readwrite'); tx.objectStore('media').put(blob, id); tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error('本地素材保存失败，请检查存储空间。')); tx.onabort = () => reject(new Error('素材保存被中断。')); });
  missingMedia.delete(id); bumpMedia();
  return id;
}
/** 立刻从本地存储里删掉一份素材。找不到也算成功——目的就是「它不在」。 */
export async function removeMedia(id: string, stillUnused = () => true) {
  const db = await openDb();
  if (!stillUnused()) return;
  await new Promise<void>((resolve, reject) => { const tx = db.transaction('media', 'readwrite'); tx.objectStore('media').delete(id); tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error('本地素材删除失败。')); tx.onabort = () => reject(new Error('素材删除被中断。')); });
  missingMedia.delete(id); bumpMedia();
}

/**
 * 延后删除：删除资产要能撤销，撤销回来却找不到图，比不能撤销更糟。
 * 所以先排一个定时清理，撤销时取消它。
 * 定时器挂在模块作用域，弹窗关掉也不会丢——不然关窗就把垃圾永久留在存储里。
 */
const scheduledMedia = new Map<string, ReturnType<typeof setTimeout>>();
export function scheduleRemoveMedia(id: string, delayMs = 8_000, stillUnused?: () => boolean) {
  const existing = scheduledMedia.get(id);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => { scheduledMedia.delete(id); void removeMedia(id, stillUnused).catch(() => {}); }, delayMs);
  scheduledMedia.set(id, timer);
  return () => cancelRemoveMedia(id);
}
export function cancelRemoveMedia(id: string) {
  const timer = scheduledMedia.get(id);
  if (timer) clearTimeout(timer);
  scheduledMedia.delete(id);
}
export function isMediaScheduledForRemoval(id: string) { return scheduledMedia.has(id); }

export async function getMedia(id: string): Promise<Blob | undefined> {
  const db = await openDb(); return new Promise((resolve, reject) => { const req = db.transaction('media').objectStore('media').get(id); req.onsuccess = () => { const blob = req.result as Blob | undefined; const wasMissing = missingMedia.has(id); if (blob) missingMedia.delete(id); else missingMedia.add(id); if (wasMissing !== !blob) bumpMedia(); resolve(blob); }; req.onerror = () => reject(new Error('素材读取失败。')); });
}
export function useMediaUrl(id?: string) {
  const [state, setState] = useState<{ url?: string; missing: boolean }>({ missing: false });
  useEffect(() => {
    let active = true; let objectUrl: string | undefined;
    setState({ url: undefined, missing: false });
    if (!id) return () => { /* 没有 id 就没有东西要读 */ };
    getMedia(id).then(blob => {
      if (!active) return;
      if (blob) { objectUrl = URL.createObjectURL(blob); setState({ url: objectUrl, missing: false }); }
      else setState({ url: undefined, missing: true });
    }).catch(() => { if (active) setState({ url: undefined, missing: true }); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id]);
  return state;
}
export async function mediaDuration(blob: Blob, kind: 'video' | 'audio' = 'video'): Promise<number> {
  const url = URL.createObjectURL(blob);
  try { return await new Promise((resolve, reject) => { const media = document.createElement(kind); const timer = window.setTimeout(() => finish(new Error('读取素材超时。')), 15000); function finish(error?: Error) { clearTimeout(timer); media.removeAttribute('src'); media.load(); if (error) reject(error); } media.onloadedmetadata = () => { const duration = media.duration; finish(); Number.isFinite(duration) && duration > 0 ? resolve(duration) : reject(new Error('素材时长无效。')); }; media.onerror = () => finish(new Error('浏览器无法读取此文件，请使用 MP4/H.264 视频或 WAV/MP3 音频。')); media.preload = 'metadata'; media.src = url; }); } finally { URL.revokeObjectURL(url); }
}
export async function blobDataUrl(blob: Blob): Promise<string> { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob); }); }
