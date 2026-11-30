import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button, Modal } from '../../components/Ui';
import type { Series } from '../../domain/series';
import type { PromptTemplateSet, StyleSpec } from '../../domain/types';
import { updateSeries, useStudio } from '../../store/studio';
import { effectiveStyle, overridesOf } from '../../lib/promptScope';
import { normalizeStyle, styleSummary } from '../../lib/styleLibrary';
import StyleLibrary from '../prompts/StyleLibrary';

/**
 * 分镜页的「风格设置」。
 *
 * 它以前只写 series.style 那一句话，和设置页的风格库是两套互不相干的东西：
 * 视频提示词里于是出现两种风格说法——「风格：<一句话>」和【风格块】（五个字段）。
 * 现在这里直接编辑同一份结构化风格（本系列覆盖层），选卡时顺带把一句话概述
 * 派生出来，两处说法就同源了。
 */
export default function StyleSetupDialog({ open, series, onClose }: { open: boolean; series: Series; onClose: () => void }) {
  const { settings } = useStudio();
  const global = settings.promptTemplates;
  const own = overridesOf(series);
  const follows = !(own && 'style' in own);
  const [draft, setDraft] = useState<StyleSpec>({});
  const [summary, setSummary] = useState(series.style ?? '');
  // 弹窗常驻挂载，state 不会自己复位：每次打开都重新读当前生效值。
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(normalizeStyle(effectiveStyle(series, global)));
    setSummary(series.style ?? '');
    setEditing(false);
  }, [open, series.id, series.updatedAt]);

  const save = () => {
    const next: PromptTemplateSet = { ...(own ?? { templates: {} }), style: normalizeStyle(draft) };
    updateSeries(series.id, { style: summary.trim(), promptConfig: { v: 3, overrides: next } });
    toast.success('风格已保存到本系列，下一镜的提示词立即使用。');
    onClose();
  };

  const followGlobal = () => {
    // 只摘掉 style 这个键：本系列自己管着的模板块不能被顺手清掉。
    const { style: _dropped, ...rest } = { ...(own ?? { templates: {} }) };
    updateSeries(series.id, {
      promptConfig: { v: 3, overrides: rest },
      // 全局那份没有名字，一句话概述只能清空：否则「风格：」还挂着上一张卡的名字，
      // 而字段已经是全局的了，读者会以为这两句说的是同一件事。
      style: '',
    });
    setDraft(normalizeStyle(effectiveStyle(series, global)));
    setEditing(false);
    toast.success('已恢复跟随全局风格。');
  };

  const disabled = follows && !editing;

  return <Modal fixed open={open} onClose={onClose} title="风格设置"
    description="选一张卡把五个字段填进表单，保存后写进本系列；提示词里的「风格：」一行由一句话概述给出。">
    <div className="stack style-setup">
      <div className="row wrap style-source">
        <span className={`tag${follows ? '' : ' is-on'}`}>{follows ? '跟随全局' : '本系列独立'}</span>
        {follows
          ? <Button variant="secondary" size="sm" onClick={() => setEditing(true)} disabled={editing}>改为独立编辑</Button>
          : <Button variant="ghost" size="sm" onClick={followGlobal}>恢复跟随全局</Button>}
        <span className="small muted">五个字段进【风格块】，名字与副标题进「风格：」那一行。</span>
      </div>
      <StyleLibrary
        compact
        title="风格库"
        value={draft}
        disabled={disabled}
        onPatch={patch => setDraft(previous => ({ ...previous, ...patch }))}
        onPick={(spec, source) => { setDraft(spec); setSummary(styleSummary(source)); }}
        onSave={save}
        onCancel={onClose}
      />
    </div>
  </Modal>;
}