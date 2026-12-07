import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { CircleHelp } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, errorMessage } from '../lib/api';
export { Button };
/**
 * fixed：固定尺寸（宽高都不随内容跳），内容区自己滚。
 * 用在会来回切分类/翻页的弹窗上——否则每换一次内容窗子就长高一截，手一直在抖。
 */
export function Modal({ open, onClose, title, description, children, wide, fixed }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; wide?: boolean; fixed?: boolean }) {
  return <Dialog open={open} onOpenChange={value => { if (!value) onClose(); }}><DialogContent
    // 提示条不是「弹窗外面的别处」：点它上面的「撤销」不该把弹窗一起关掉。
    onPointerDownOutside={event => { if (event.target instanceof Element && event.target.closest('[data-sonner-toast]')) event.preventDefault(); }}
    className={`studio-dialog ${wide ? 'wide-dialog' : ''} ${fixed ? 'fixed-dialog' : ''}`.trim().replace(/\s+/g, ' ')}><DialogTitle>{title}</DialogTitle><DialogDescription>{description || '确认后保存，关闭不会提交更改。'}</DialogDescription>{fixed ? <div className="dialog-body">{children}</div> : children}</DialogContent></Dialog>;
}
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) { return <label className="field"><span>{label}</span>{children}{hint && <small className="muted">{hint}</small>}</label>; }
export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) { return <div className="empty"><div className="empty-symbol">◇</div><h3>{title}</h3><p className="muted">{text}</p>{children}</div>; }
// 标题旁的「?」：把说明收进气泡，不占创作区。
export function HelpPopover({ title, children, label = '查看说明' }: { title?: string; children: ReactNode; label?: string }) {
  return <Popover><PopoverTrigger asChild><button type="button" className="icon-button" aria-label={label}><CircleHelp size={16} /></button></PopoverTrigger><PopoverContent align="start" sideOffset={6} className="w-80 text-[12px] leading-relaxed">{title && <h3 className="mb-2 text-[13px] font-semibold">{title}</h3>}<div className="muted">{children}</div></PopoverContent></Popover>;
}

// 默认折叠的次要内容：原生 details，零状态，键盘可直接展开。
export function Fold({ title, meta, tone = 'panel', children }: { title: ReactNode; meta?: ReactNode; tone?: 'panel' | 'alert'; children: ReactNode }) {
  return <details className={`${tone} fold`}>
    <summary><span className="fold-title">{title}</span>{meta && <span className="small muted">{meta}</span>}</summary>
    <div className="fold-body">{children}</div>
  </details>;
}

export type StatusTone = 'neutral' | 'running' | 'success' | 'warning' | 'danger';
const statusTones: Record<StatusTone, string> = {
  neutral: '',
  running: 'border-[#286058] bg-[#22cbb810] text-[#6fd8c8]',
  success: 'success',
  warning: 'border-[#6b5430] bg-[#bc9c6314] text-[#d8b26a]',
  danger: 'border-[#7c3a41] bg-[#dc546114] text-[#e88b93]',
};
export function StatusChip({ tone = 'neutral', children }: { tone?: StatusTone; children: ReactNode }) {
  return <span className={`tag ${statusTones[tone]}`.trim()}>{children}</span>;
}

// 失败提示：message 保持原文，下面补一句只读 hint，右侧放动作按钮。
export function ErrorNote({ error, message, hint, action }: { error?: unknown; message?: string; hint?: string; action?: ReactNode }) {
  const detail = hint ?? (error instanceof ApiError ? error.hint : undefined);
  const upstream = error instanceof ApiError ? error.detail : undefined;
  return <div role="alert" className="alert flex items-start justify-between gap-3 text-[12px]"><div className="min-w-0"><p>{message ?? errorMessage(error)}</p>{detail && <small className="mt-1 block opacity-80">{detail}</small>}{upstream && upstream !== detail && <small className="mt-1 block opacity-70">服务商原文：{upstream}</small>}</div>{action && <div className="shrink-0">{action}</div>}</div>;
}
export function formatElapsed(milliseconds: number) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes ? `${minutes}:${String(seconds).padStart(2, '0')}` : `${seconds}s`;
}
export async function copyText(text: string) { try { await navigator.clipboard.writeText(text); toast.success('已复制，可以直接粘贴使用'); } catch { toast.error('浏览器未允许复制，请选择文本手动复制。'); } }
async function clipboardPng(blob: Blob): Promise<Blob> {
  const image = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d'); if (!context) throw new Error('图片无法转换');
    context.drawImage(image, 0, 0);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('图片无法转换')), 'image/png'));
  } finally { image.close(); }
}
export async function copyImage(blob: Blob, name: string) {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') { toast.error('当前浏览器不支持复制图片，请下载图片后上传到目标平台。'); return; }
  try {
    const png = clipboardPng(blob); void png.catch(() => {});
    // Keep the clipboard write in the click gesture while image decoding resolves.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    toast.success(`已复制「${name}」图片，请先粘贴到目标平台，再复制下一张。`);
  } catch { toast.error('图片复制失败或权限被拒绝，请下载图片后上传到目标平台。'); }
}
export function downloadBlob(blob: Blob, name: string) { const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = name.replace(/[\\/:*?"<>|]/g, '_'); link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 10000); }
