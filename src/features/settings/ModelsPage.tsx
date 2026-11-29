import { useEffect, useState } from 'react';
import { ExternalLink, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, HelpPopover } from '../../components/Ui';
import { PageHeader } from '../../components/PageHeader';
import { clearKeys, useStudio } from '../../store/studio';
import { ensurePersistentStorage } from '../../store/media';
import ProviderGroups from './ProviderGroups';

/**
 * 本机素材存储的状态。
 * 资产图存在 IndexedDB 里，属于「best-effort」：磁盘紧张或清理站点数据时会被整块回收，
 * 而 localStorage 里的系列、分镜、描述都还在——用户看到的就是「图全没了」。
 * 这行字的价值在于：让这件事在丢图之前就是可见的。
 */
function StorageNote() {
  const [info, setInfo] = useState<{ persisted: boolean; usage: number; quota: number }>();
  useEffect(() => {
    let active = true;
    void (async () => {
      const persisted = await ensurePersistentStorage();
      const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
      if (active) setInfo({ persisted, usage: estimate?.usage ?? 0, quota: estimate?.quota ?? 0 });
    })();
    return () => { active = false; };
  }, []);
  if (!info) return null;
  const size = (bytes: number) => bytes > 0 ? `${Math.max(1, Math.round(bytes / 1048576))} MB` : '未知';
  return <div className="panel stack-tight">
    <h3>本机素材存储</h3>
    <p className="small muted">角色 / 场景 / 道具的图片只存在这个浏览器里，不上传服务器。当前占用约 {size(info.usage)}{info.quota ? `（浏览器上限约 ${size(info.quota)}）` : ''}。</p>
    {info.persisted
      ? <p className="small muted">已取得持久存储：浏览器不会因为磁盘紧张自动清掉这些图片。</p>
      : <p className="small warning">尚未取得持久存储：浏览器清理站点数据或磁盘紧张时，图片可能被整块删掉，而系列和分镜还在。建议定期用「导出素材包」备份成片与资产图。</p>}
  </div>;
}

/**
 * 模型配置页（#/settings）。
 * 只放模型相关内容：哪家服务商、Key 填了没有、当前用哪个模型。
 * 提示词模板在另一页（#/settings/templates），这里不出现任何模板内容。
 */
export default function ModelsPage() {
  const state = useStudio();
  return <div className="stack compact-page">
    <PageHeader title="连接你的创作能力" help={<HelpPopover label="模型配置说明" title="模型配置"><p>每家服务商默认只占一行：名字、用途、Key 状态与当前模型。点「设置」才展开 Key 与模型 ID。</p><p className="mt-2">Key 只留在当前页面内存，刷新后需要重新填写；端点名称、Base URL 与模型 ID 只保存在本机浏览器。</p><p className="mt-2">每次生成都会先确认任务；产生的费用由对应模型平台计收。没有 Key 也能编辑、演练与手动制作。</p></HelpPopover>} actions={<Button variant="secondary" size="sm" onClick={() => { clearKeys(); toast.success('所有 Key 已从当前页面清除'); }}><Trash2 size={15} />清除全部 Key</Button>} />
    <p className="small muted row"><ShieldCheck size={14} />Key 只在当前页面内存，刷新后需重填；Base URL 与模型 ID 只存在本机。</p>
    <ProviderGroups state={state} />
    <StorageNote />
    <p className="small muted row"><ExternalLink size={13} />每次生成都会先确认；费用由对应模型平台计收。</p>
  </div>;
}