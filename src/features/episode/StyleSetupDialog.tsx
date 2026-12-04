import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button, Field, Modal } from '../../components/Ui';
import type { SceneLayout, Series } from '../../domain/series';
import { uid, type StyleSpec } from '../../domain/types';
import { updateSeries, useStudio } from '../../store/studio';
import { effectiveStyle, overridesOf, ownsStyle } from '../../lib/promptScope';
import { normalizeStyle, styleSummary } from '../../lib/styleLibrary';
import StyleLibrary from '../prompts/StyleLibrary';

type VisualChoice = 'legacy' | 'global' | 'own';

const xianxiaPreset = {
  name: '国风 3D 修仙 · 清透电影动画',
  drama: '东方玄幻修仙，国风 3D 动画短剧。修炼、法术和法宝遵循本系列设定；文戏重人物反应与选择，斗法看得清出招、应对和结果。不预设主角、宗门或剧情套路。',
  summary: '国风 3D 修仙，半写实、清透的电影动画。',
  style: {
    medium: '半写实 3D，保留动画造型感；布料有织纹，玉石温润，旧金属保留磨损。',
    line: '不用粗黑描边；用造型、明暗和轮廓光分开人物与背景，动作轮廓清楚。',
    palette: '青灰与黛蓝打底，暖金留给灯火和关键法术。',
    face: '人物比例自然，肤质柔和、不油亮；保留眉眼和表情细节，不追求真人照片感。',
    light: '日光、灯火、灵光各有明确来源。薄雾只拉开远近；夜戏可暗，仍能读清脸部和动作。法术辉光不过曝、不遮人物。',
    forbidden: ['塑料感皮肤', '粗黑描边', '满屏粒子', '过曝辉光'],
  },
} satisfies { name: string; drama: string; summary: string; style: StyleSpec };

export default function StyleSetupDialog({ open, series, onClose }: { open: boolean; series: Series; onClose: () => void }) {
  const { settings } = useStudio();
  const global = settings.promptTemplates;
  const [drama, setDrama] = useState('');
  const [draft, setDraft] = useState<StyleSpec>({});
  const [summary, setSummary] = useState('');
  const [visual, setVisual] = useState<VisualChoice>('legacy');
  const [layouts, setLayouts] = useState<SceneLayout[]>([]);
  const [layoutId, setLayoutId] = useState('');
  const [deleting, setDeleting] = useState('');
  const layout = layouts.find(item => item.id === layoutId);
  const oldEpisodeVisual = series.episodes.some(episode => !!episode.style.trim() || ownsStyle(episode));

  useEffect(() => {
    if (!open) return;
    const choice = series.followGlobalVisual ? 'global' : ownsStyle(series) || series.style?.trim() ? 'own' : 'legacy';
    setVisual(choice);
    setDraft(normalizeStyle(choice === 'own' ? effectiveStyle(series, global) : global?.style ?? {}));
    setSummary(choice === 'own' ? series.style ?? '' : '');
    setDrama(series.dramaMode ?? '');
    setLayouts(series.sceneLayouts ?? []);
    setLayoutId(series.sceneLayouts?.[0]?.id ?? '');
    setDeleting('');
  }, [open, series.id]);

  function save() {
    const nextLayouts = layouts.map(item => ({ ...item, name: item.name.trim(), text: item.text.trim() }));
    if (nextLayouts.some(item => !item.name || !item.text)) { toast.error('请补齐每条布局的名称和固定空间关系。'); return; }
    updateSeries(series.id, current => {
      const { style: _style, ...rest } = overridesOf(current) ?? { templates: {} };
      const ids = new Set(nextLayouts.map(item => item.id));
      const removed = new Set(current.sceneLayouts?.filter(item => !ids.has(item.id)).map(item => item.id));
      return {
        ...current,
        dramaMode: drama.trim() || undefined,
        sceneLayouts: nextLayouts,
        ...(visual === 'legacy' ? {} : {
          style: visual === 'own' ? summary.trim() : '',
          followGlobalVisual: visual === 'global' ? true : undefined,
          promptConfig: { v: 3, overrides: visual === 'own' ? { ...rest, style: normalizeStyle(draft) } : rest },
        }),
        episodes: removed.size ? current.episodes.map(episode => {
          if (!episode.assets.some(asset => asset.sceneLayoutId && removed.has(asset.sceneLayoutId))) return episode;
          return { ...episode, assets: episode.assets.map(asset => asset.sceneLayoutId && removed.has(asset.sceneLayoutId) ? { ...asset, sceneLayoutId: undefined } : asset) };
        }) : current.episodes,
      };
    });
    toast.success('系列风格已保存，下次生成时生效。');
    onClose();
  }

  function followGlobal() {
    setVisual('global');
    setDraft(normalizeStyle(global?.style ?? {}));
    setSummary('');
  }

  function patchLayout(patch: Partial<SceneLayout>) {
    setLayouts(previous => previous.map(item => item.id === layoutId ? { ...item, ...patch } : item));
  }

  const boundCount = series.episodes.reduce((sum, episode) => sum + episode.assets.filter(asset => asset.kind === 'scene' && asset.sceneLayoutId === layoutId).length, 0);
  return <Modal fixed open={open} onClose={onClose} title="风格设置"
    description="在系列里设置一次，生成时按环节自动带入提示词。">
    <div className="stack style-setup">
      <section className="panel stack-tight" aria-label="系列预设">
        <div className="section-title"><h3>系列预设</h3></div>
        <div><Button variant="secondary" size="sm" aria-describedby="series-preset-hint" onClick={() => {
          setDrama(xianxiaPreset.drama);
          setVisual('own');
          setSummary(xianxiaPreset.summary);
          setDraft(xianxiaPreset.style);
        }}>{xianxiaPreset.name}</Button></div>
        <p className="small muted" id="series-preset-hint">替换戏种与模式、全局视觉与光影的草稿，保存后才生效。不会改动空间布局、画幅或分辨率。</p>
      </section>
      <Field label="戏种与模式" hint="适用于本系列所有生成提示词。">
        <textarea rows={3} value={drama} placeholder="例如：近未来悬疑 · 真人短剧" onChange={event => setDrama(event.target.value)} />
      </Field>
      <section className="stack-tight">
        <div className="section-title"><h3>全局视觉与光影</h3></div>
        <div className="row wrap style-source">
          <span className={`tag${visual === 'own' ? ' is-on' : ''}`}>{visual === 'own' ? '本系列独立' : visual === 'legacy' && oldEpisodeVisual ? '兼容旧集画风' : '跟随全局'}</span>
          {visual !== 'own' && <Button variant="secondary" size="sm" onClick={() => setVisual('own')}>改为独立编辑</Button>}
          {(visual === 'own' || (visual === 'legacy' && oldEpisodeVisual)) && <Button variant="ghost" size="sm" onClick={followGlobal}>恢复跟随全局</Button>}
          <span className="small muted">用于分镜、设定图和视频。</span>
        </div>
        <Field label="一句话画风" hint="可选卡自动填入，也可按本系列微调。">
          <input value={summary} disabled={visual !== 'own'} onChange={event => setSummary(event.target.value)} />
        </Field>
      </section>
      <StyleLibrary compact title="风格库" value={draft} disabled={visual !== 'own'} saveDisabled={false}
        onPatch={patch => setDraft(previous => ({ ...previous, ...patch }))}
        onPick={(spec, source) => { setDraft(spec); setSummary(styleSummary(source)); }}
        onSave={save} onCancel={onClose} beforeActions={<section className="panel stack-tight">
        <div className="section-title"><h3>全局空间布局</h3></div>
        <p className="small muted">分镜导入后，到「资产 → 场景」关联。生成场景设定图和视频时只带当前场景的布局。</p>
        <div className="row wrap">
          <Field label="编辑布局"><select value={layoutId} onChange={event => { setLayoutId(event.target.value); setDeleting(''); }}>
            <option value="">选择一条布局</option>
            {layouts.map(item => <option key={item.id} value={item.id}>{item.name.trim() || '未命名布局'}</option>)}
          </select></Field>
          <Button variant="secondary" size="sm" onClick={() => {
            const id = uid();
            setLayouts(previous => [...previous, { id, name: '', text: '' }]);
            setLayoutId(id);
            setDeleting('');
          }}>新增布局</Button>
        </div>
        {layout && <>
          <Field label="布局名称"><input value={layout.name} onChange={event => patchLayout({ name: event.target.value })} /></Field>
          <Field label="固定空间关系" hint="写清门、窗、家具等相对位置；人物走位和机位仍由分镜决定。">
            <textarea rows={3} value={layout.text} onChange={event => patchLayout({ text: event.target.value })} />
          </Field>
          {deleting === layout.id ? <div className="alert stack-tight">
            <p>保存后将删除此布局，并解除 {boundCount} 个场景的关联。不会修改已生成的图片或视频。</p>
            <div className="row wrap">
              <Button variant="secondary" size="sm" onClick={() => setDeleting('')}>保留布局</Button>
              <Button size="sm" onClick={() => { setLayouts(previous => previous.filter(item => item.id !== layout.id)); setLayoutId(''); setDeleting(''); }}>确认移除布局</Button>
            </div>
          </div> : <div><Button variant="ghost" size="sm" onClick={() => setDeleting(layout.id)}>删除此布局</Button></div>}
        </>}
      </section>} />
    </div>
  </Modal>;
}
