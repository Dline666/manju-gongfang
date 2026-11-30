// 风格库的本地状态与本文件格式。
// 内置风格是常量，收藏和自建风格才落在 localStorage：
// 用户改了哪一条，改的是自己那份，出厂那份不会被写脏。
import { BUILTIN_STYLES, STYLE_ERAS, STYLE_FORMS, STYLE_GENRES, type LibraryStyle } from './builtinStyles';
import type { StyleSpec } from '../domain/types';

const KEY = 'manju-style-library-v1';
const FORMAT = 1;
const FIELDS = ['medium', 'line', 'palette', 'face', 'light'] as const;

export interface StoredLibrary { favorites: string[]; custom: LibraryStyle[] }

export function loadLibrary(): StoredLibrary {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { favorites: [], custom: [] };
    const parsed = JSON.parse(raw) as Partial<StoredLibrary>;
    const favorites = Array.isArray(parsed.favorites) ? parsed.favorites.filter(id => typeof id === 'string') : [];
    // 自建风格也要过一遍校验：改了 localStorage 或换了版本，坏数据不能带进界面。
    const custom = Array.isArray(parsed.custom) ? parsed.custom.filter(isLibraryStyle) : [];
    return { favorites, custom };
  } catch { return { favorites: [], custom: [] }; }
}

export function saveLibrary(next: StoredLibrary) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...next })); } catch { /* 存不下就只在本次会话生效，不阻塞编辑 */ }
}

/** 内置在前、自建在后：库里看到的顺序就是「出厂那批 → 自己攒的」。 */
export function allStyles(stored: StoredLibrary): LibraryStyle[] {
  const seen = new Set(BUILTIN_STYLES.map(style => style.id));
  return [...BUILTIN_STYLES, ...stored.custom.filter(style => !seen.has(style.id))];
}

/** 存之前把空字段摘掉：存档里留一堆空字符串，下次读出来会当成「写过了」。 */
export function normalizeStyle(spec: StyleSpec): StyleSpec {
  const next: StyleSpec = {};
  for (const field of FIELDS) {
    const value = spec[field]?.trim();
    if (value) next[field] = value;
  }
  const forbidden = (spec.forbidden ?? []).map(line => line.trim()).filter(Boolean);
  if (forbidden.length) next.forbidden = forbidden;
  return next;
}

/** 一句话概述：进「风格：」那一行，让旧提示词块也能跟着卡片走。 */
export function styleSummary(style: { name: string; subtitle?: string }): string {
  const name = style.name.trim();
  const subtitle = (style.subtitle ?? '').trim();
  return subtitle ? `${name}，${subtitle}` : name;
}

function isLibraryStyle(value: unknown): value is LibraryStyle {
  const item = value as LibraryStyle | null;
  return !!item && typeof item.id === 'string' && typeof item.name === 'string'
    && typeof item.style === 'object' && item.style !== null
    && FIELDS.every(field => typeof item.style[field] === 'string');
}

export function exportLibrary(styles: LibraryStyle[], favorites: string[]): string {
  return JSON.stringify({
    format: FORMAT,
    exportedAt: new Date().toISOString(),
    favorites,
    styles: styles.map(style => ({ ...style, style: { ...style.style, forbidden: [...style.style.forbidden] } })),
  }, null, 2);
}

export type ImportResult = { ok: true; styles: LibraryStyle[] } | { ok: false; message: string };

/**
 * 严格校验整份文件：有一条不合格就整份拒绝。
 * 静默跳过坏条目最伤人——用户会以为导入成功，回头发现少了几条，
 * 却不知道是自己文件写错还是程序吃掉了。
 */
export function parseImport(text: string): ImportResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, message: '文件不是合法的 JSON：请确认导出的是风格库文件。' }; }
  const list = Array.isArray(raw) ? raw
    : (raw && typeof raw === 'object' && Array.isArray((raw as { styles?: unknown }).styles)) ? (raw as { styles: unknown[] }).styles
      : undefined;
  if (!list) return { ok: false, message: '结构不对：顶层需要一个 styles 数组（或直接是一个数组）。' };
  if (!list.length) return { ok: false, message: '文件里没有任何风格。' };
  const styles: LibraryStyle[] = [];
  for (const [index, entry] of list.entries()) {
    const at = `第 ${index + 1} 条`;
    if (!entry || typeof entry !== 'object') return { ok: false, message: `${at}不是一个对象。` };
    const item = entry as Partial<LibraryStyle> & { style?: unknown };
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!id) return { ok: false, message: `${at}缺少 id（必填，用于去重）。` };
    if (!name) return { ok: false, message: `${at}（${id}）缺少名字 name。` };
    if (typeof item.form !== 'string' || !(STYLE_FORMS as readonly string[]).includes(item.form)) {
      return { ok: false, message: `${at}（${id}）的形式「${String(item.form ?? '空')}」不在枚举内（${STYLE_FORMS.join(' / ')}）。` };
    }
    const style = item.style;
    if (!style || typeof style !== 'object') return { ok: false, message: `${at}（${id}）缺少 style 对象（五个风格字段）。` };
    const five: Record<string, string> = {};
    for (const field of FIELDS) {
      const value = (style as Record<string, unknown>)[field];
      if (typeof value !== 'string' || !value.trim()) {
        return { ok: false, message: `${at}（${id}）的 style.${field} 缺失或不是非空字符串。` };
      }
      five[field] = value;
    }
    const forbiddenRaw = (style as { forbidden?: unknown }).forbidden;
    if (forbiddenRaw !== undefined && (!Array.isArray(forbiddenRaw) || forbiddenRaw.some(line => typeof line !== 'string'))) {
      return { ok: false, message: `${at}（${id}）的 style.forbidden 必须是字符串数组。` };
    }
    for (const [key, allowed] of [['genre', STYLE_GENRES], ['era', STYLE_ERAS]] as const) {
      const value = (item as Record<string, unknown>)[key];
      if (value !== undefined && (typeof value !== 'string' || !(allowed as readonly string[]).includes(value))) {
        return { ok: false, message: `${at}（${id}）的 ${key}「${String(value)}」不在枚举内（${allowed.join(' / ')}）。` };
      }
    }
    styles.push({
      id, name,
      subtitle: typeof item.subtitle === 'string' ? item.subtitle.trim() : '',
      form: item.form as LibraryStyle['form'],
      ...(typeof item.genre === 'string' ? { genre: item.genre as LibraryStyle['genre'] } : {}),
      ...(typeof item.era === 'string' ? { era: item.era as LibraryStyle['era'] } : {}),
      ...(typeof item.other === 'string' && item.other.trim() ? { other: item.other.trim() } : {}),
      style: {
        medium: five.medium, line: five.line, palette: five.palette, face: five.face, light: five.light,
        forbidden: Array.isArray(forbiddenRaw) ? forbiddenRaw.map(line => String(line).trim()).filter(Boolean) : [],
      },
    });
  }
  return { ok: true, styles };
}

/** 导入落库前先算清楚：几条是新的、几条 id 已存在会被跳过。 */
export function importPlan(existing: LibraryStyle[], incoming: LibraryStyle[]) {
  const taken = new Set(existing.map(style => style.id));
  const fresh: LibraryStyle[] = [];
  const duplicates: string[] = [];
  for (const style of incoming) {
    if (taken.has(style.id)) { duplicates.push(style.id); continue; }
    taken.add(style.id);
    fresh.push(style);
  }
  return { fresh, duplicates };
}