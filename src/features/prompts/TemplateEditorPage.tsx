import { useState } from 'react';
import { ChevronDown, ChevronUp, Download, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, ErrorNote, Field, Fold, downloadBlob } from '../../components/Ui';
import { makeShot, uid, type Asset, type Project, type PromptBlockPlan, type PromptTemplatePlan, type PromptTemplateSet } from '../../domain/types';
import type { Series } from '../../domain/series';
import { modelFor } from '../../lib/endpoints';
import { overridesOf, ownsStyle, visibleBlocks, withSeriesSetup } from '../../lib/promptScope';
import { seriesPromptBlocks } from '../../lib/seriesPrompt';
import { PROMPT_LIMITS, renderPrompt } from '../../lib/promptSpec';
import { findUnknownVariables } from '../../lib/promptTemplates';
import { imageSpec, videoSpec } from '../../lib/prompts';
import { STORYBOARD_CHAT_SKILL, builtinSkillText, chatSkillBlock, chatSkills, storyboardOutputContract } from '../../lib/skills';
import { normalizeStyle } from '../../lib/styleLibrary';
import { setSettings, updateSeries, useStudio } from '../../store/studio';
import { CHAT_PROMPT_LIMIT, VIDEO_ATTACHMENT_LIMIT, videoDurationRange } from '../../../functions/generationRules';
import { chatPromptLength } from '../../../functions/storyboardContract';
import StyleSetupDialog from '../episode/StyleSetupDialog';
import StyleLibrary from './StyleLibrary';

const IMAGE_TABS = [
  { id: 'common', label: '共同正文' },
  { id: 'character', label: '人物' },
  { id: 'scene', label: '场景' },
  { id: 'prop', label: '道具' },
] as const;
const TABS = [...chatSkills.map(skill => ({ id: skill.id, label: skill.name })), { id: 'image', label: '设定图' }, { id: 'video', label: '视频' }, { id: 'style', label: '风格设定' }] as const;
export type TemplateTab = typeof TABS[number]['id'];
export type TemplateScope = 'global' | 'project';
type ImageTab = typeof IMAGE_TABS[number]['id'];
type GenerationRule = `image-${Exclude<ImageTab, 'common'>}` | 'imageCommon' | 'video';

export function templateTab(value: string | null): TemplateTab {
  return TABS.find(tab => tab.id === value)?.id ?? 'novel';
}

function planOf(set: PromptTemplateSet | undefined, kind: GenerationRule) {
  return kind === 'imageCommon' ? set?.imageCommon : set?.templates?.[kind];
}
function withPlan(set: PromptTemplateSet, kind: GenerationRule, plan: PromptTemplatePlan | undefined): PromptTemplateSet {
  if (kind === 'imageCommon') {
    const { imageCommon, ...rest } = set;
    return plan ? { ...rest, imageCommon: plan } : rest;
  }
  const templates = { ...set.templates };
  if (plan) templates[kind] = plan;
  else delete templates[kind];
  return { ...set, templates };
}

/** 只编辑当前规则；保存时原样保留存档中其它规则、旧条目和 Skill。 */
export default function TemplateEditorPage({ project, episodeId, initialScope = 'global', initialKind = 'novel', initialSub }: {
  project?: Series; episodeId?: string; initialScope?: TemplateScope; initialKind?: TemplateTab; initialSub?: string;
}) {
  const { settings, series } = useStudio();
  const [scope, setScope] = useState<TemplateScope>(project ? initialScope : 'global');
  const [tab, setTab] = useState<TemplateTab>(initialKind);
  const [sub, setSub] = useState<ImageTab>(() => IMAGE_TABS.find(item => item.id === initialSub)?.id ?? 'common');
  const global = settings.promptTemplates;
  const selected = scope === 'project' ? project : undefined;
  const own = selected ? overridesOf(selected) : global;
  const save = (patch: (set: PromptTemplateSet) => PromptTemplateSet) => {
    if (selected) {
      updateSeries(selected.id, current => ({ ...current, promptConfig: { v: 3, overrides: patch(overridesOf(current) ?? {}) } }));
    } else {
      setSettings({ ...settings, promptTemplates: patch(global ?? {}) });
    }
    toast.success(selected ? '已保存，下一次生成使用本系列规则。' : '已保存，下一次生成使用全局规则。');
  };
  const backup = () => {
    const payload = {
      global,
      series: series.map(({ id, name, style, dramaMode, followGlobalVisual, sceneLayouts, promptConfig, skillOverrides, episodes }) => ({
        id, name, style, dramaMode, followGlobalVisual, sceneLayouts, promptConfig, skillOverrides,
        episodes: episodes.map(episode => ({
          id: episode.id, title: episode.title, style: episode.style, promptConfig: episode.promptConfig,
          sceneBindings: episode.assets.filter(asset => asset.kind === 'scene' && asset.sceneLayoutId).map(asset => ({ id: asset.id, sceneLayoutId: asset.sceneLayoutId })),
        })),
      })),
    };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), '提示词规则备份.json');
  };
  const chat = chatSkills.find(skill => skill.id === tab);
  const generation: GenerationRule = tab === 'video' ? 'video' : sub === 'common' ? 'imageCommon' : `image-${sub}`;
  const scopeProps = { inSeries: !!selected, own, global, save };
  return <div className="stack">
    <div className="tabs-row" role="tablist" aria-label="模板作用域">
      <button type="button" role="tab" aria-selected={scope === 'global'} className={scope === 'global' ? 'active' : ''} onClick={() => setScope('global')}>全局模板（默认）</button>
      <button type="button" role="tab" aria-selected={scope === 'project'} className={scope === 'project' ? 'active' : ''} onClick={() => setScope('project')} disabled={!project}>当前系列 · {project?.name ?? '未选择系列'}</button>
    </div>
    <div className="template-editor">
      <nav className="template-tabs" aria-label="规则选择">
        {TABS.map(item => <button key={item.id} type="button" className={tab === item.id ? 'active' : ''} aria-current={tab === item.id ? 'true' : undefined} onClick={() => setTab(item.id)}><strong>{item.label}</strong></button>)}
      </nav>
      <div className="template-body stack">
        {tab === 'image' && <div className="tabs-row" role="tablist" aria-label="设定图品类">
          {IMAGE_TABS.map(item => <button key={item.id} type="button" role="tab" className={sub === item.id ? 'active' : ''} aria-selected={sub === item.id} onClick={() => setSub(item.id)}>{item.label}</button>)}
        </div>}
        {chat && <ChatRule key={`${scope}:${selected?.id}:${chat.id}`} {...scopeProps} skill={chat} series={selected} episodeId={episodeId} />}
        {(tab === 'image' || tab === 'video') && <GenerationRuleEditor key={`${scope}:${selected?.id}:${generation}`} {...scopeProps} kind={generation} series={selected} episodeId={episodeId} model={modelFor(settings, settings.videoProvider, 'video')} />}
        {tab === 'style' && <StyleRules key={`${scope}:${selected?.id}`} {...scopeProps} series={selected} />}
        <Fold title="旧模板备份" meta="不参与新流程配置">
          <p className="small muted">旧模板与旧 Skill 不再单独显示。备份包含已保存的正文、系列覆盖及旧剧集里的模板。</p>
          <Button variant="outline" size="sm" onClick={backup}><Download size={14} />下载提示词备份</Button>
        </Fold>
      </div>
    </div>
  </div>;
}

type ScopeProps = { inSeries: boolean; own?: PromptTemplateSet; global?: PromptTemplateSet; save: (patch: (set: PromptTemplateSet) => PromptTemplateSet) => void };

function ScopeControl({ owned, onOverride, onFollow }: { owned: boolean; onOverride: () => void; onFollow: () => void }) {
  return owned
    ? <div className="toolbar"><span className="tag">本系列独立</span><Button variant="ghost" size="sm" onClick={onFollow}>恢复跟随全局</Button></div>
    : <div className="alert">这条规则正在跟随全局。<Button variant="secondary" size="sm" onClick={onOverride}>改为独立编辑</Button></div>;
}

function ChatRule({ inSeries, own, global, save, skill, series, episodeId }: ScopeProps & { skill: typeof chatSkills[number]; series?: Series; episodeId?: string }) {
  const { id } = skill;
  const inherited = global?.builtinSkills?.[id] ?? builtinSkillText(id);
  const [draft, setDraft] = useState(own?.builtinSkills?.[id]);
  const editable = !inSeries || draft !== undefined;
  const body = draft ?? inherited;
  const ruleText = chatSkillBlock(id, { [id]: body });
  const episode = series?.episodes.find(item => item.id === episodeId) ?? series?.episodes[0];
  const setup = series ? withSeriesSetup(episode ?? sample, series) : sample;
  const constraints = seriesPromptBlocks(setup, id === STORYBOARD_CHAT_SKILL ? 'director' : 'chat', global);
  const prompt = [...constraints.map(block => block.text), ruleText].filter(Boolean).join('\n\n---\n\n');
  const tooLong = chatPromptLength(prompt, id) > CHAT_PROMPT_LIMIT;
  const onSave = () => save(set => {
    const builtinSkills = { ...set.builtinSkills };
    if (draft === undefined || (!inSeries && draft === builtinSkillText(id))) delete builtinSkills[id];
    else builtinSkills[id] = draft;
    return { ...set, builtinSkills };
  });
  return <section className="panel stack">
    <div className="section-title"><h3>{skill.name}</h3><span className="small muted">聊天室选择此规则时发送</span></div>
    <p className="muted">{skill.description}</p>
    {inSeries && <ScopeControl owned={editable} onOverride={() => setDraft(inherited)} onFollow={() => setDraft(undefined)} />}
    {id === STORYBOARD_CHAT_SKILL && <Fold title="固定输出契约" meta="作为系统指令发送 · 不可编辑"><textarea readOnly aria-label="固定输出契约" rows={12} value={storyboardOutputContract} /></Fold>}
    <Field label={id === STORYBOARD_CHAT_SKILL ? '创作正文' : '规则正文'} hint={id === STORYBOARD_CHAT_SKILL ? '只调整创作要求。固定 JSON 契约仍会随请求发送。' : '这里的正文会在选中本规则时随聊天请求发送。'}>
      <textarea rows={12} value={body} disabled={!editable} onChange={event => setDraft(event.target.value)} />
    </Field>
    {constraints.length > 0 && <Fold title="生成时自动附带" meta="来自风格设置"><textarea readOnly rows={6} aria-label="自动附带的风格设置" value={constraints.map(block => block.text).join('\n\n')} /></Fold>}
    {tooLong && <ErrorNote message={`规则和自动附带的设定超过 ${CHAT_PROMPT_LIMIT} 字，请精简后再保存。`} />}
    <div className="toolbar">
      <Button onClick={onSave} disabled={tooLong && editable}>保存规则</Button>
      <Button variant="ghost" onClick={() => setDraft(builtinSkillText(id))} disabled={!editable || body === builtinSkillText(id)}>恢复出厂正文</Button>
    </div>
  </section>;
}

const sample: Project = {
  id: 'preview-project', name: '示例系列', theme: '示例主题', style: '', createdAt: '', updatedAt: '', revision: 0,
  skills: [], shots: [], assets: [], source: 'empty', storyboardReady: false,
};
const imageSamples: Record<Exclude<ImageTab, 'common'>, Asset> = {
  character: { id: 'sample-character', kind: 'character', name: '示例人物', description: '', lock: '灰白旧衣，背空剑鞘' },
  scene: { id: 'sample-scene', kind: 'scene', name: '示例场景', description: '', lock: '青灰石阶，晨雾低垂' },
  prop: { id: 'sample-prop', kind: 'prop', name: '示例道具', description: '', lock: '缠着红绳的旧剑柄' },
};

function GenerationRuleEditor({ inSeries, own, global, save, kind, series, episodeId, model }: ScopeProps & { kind: GenerationRule; series?: Series; episodeId?: string; model: string }) {
  const inherited = planOf(global, kind);
  const [draft, setDraft] = useState(() => planOf(own, kind));
  const [sampleShot] = useState(() => ({ ...makeShot(1), visual: '示例画面：人物走上石阶', start: '示例开场', action: '示例动作', end: '示例终点' }));
  const editable = !inSeries || draft !== undefined;
  const plan = draft ?? inherited;
  const blocks = visibleBlocks(plan?.blocks ?? []);
  const setBlocks = (next: PromptBlockPlan[]) => setDraft({ ...plan, blocks: next });
  const patchBlock = (index: number, patch: Partial<PromptBlockPlan>) => setBlocks(blocks.map((block, i) => i === index ? { ...block, ...patch } : block));
  const moveBlock = (index: number, delta: number) => {
    const next = [...blocks];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    setBlocks(next);
  };
  const previewSet = withPlan(own ?? {}, kind, draft);
  const previewSeries = series ? { ...series, promptConfig: { v: 3 as const, overrides: previewSet } } : undefined;
  const episode = series?.episodes.find(item => item.id === episodeId) ?? series?.episodes[0];
  const preview = previewSeries ? withSeriesSetup(episode ?? sample, previewSeries) : sample;
  const previewGlobal = inSeries ? global : previewSet;
  const categories = IMAGE_TABS.filter((item): item is typeof IMAGE_TABS[1 | 2 | 3] => item.id !== 'common' && (kind === 'imageCommon' || kind === `image-${item.id}`));
  const specs = kind === 'video' ? [{ label: '', spec: videoSpec(preview, episode?.shots[0] ?? sampleShot, previewGlobal) }]
    : categories.map(({ id, label }) => ({ label, spec: imageSpec(preview, episode?.assets.find(asset => asset.kind === id) ?? imageSamples[id], previewGlobal) }));
  const renders = specs.map(({ label, spec }) => ({ label, kind: spec.kind, text: renderPrompt(spec), limit: PROMPT_LIMITS[spec.kind] }));
  const over = renders.some(item => item.text.length > item.limit);
  const unknown = [...new Set(blocks.filter(block => block.enabled !== false).flatMap(block => findUnknownVariables(block.text)))];
  const range = videoDurationRange(model);
  const legacySkill = global?.skills?.find(item => item.id === plan?.skill && item.template.trim());
  return <section className="stack">
    <div className="section-title"><h3>{kind === 'video' ? '镜头视频' : kind === 'imageCommon' ? '设定图共同正文' : `${categories[0]?.label}设定图差异`}</h3></div>
    {inSeries && <ScopeControl owned={editable} onOverride={() => setDraft({ ...inherited, blocks: [...blocks] })} onFollow={() => setDraft(undefined)} />}
    {kind === 'video' ? <Fold title="生成时固定附带" meta="不可编辑">
      <p className="small muted">{model || '当前模型'}接受 {range.min}–{range.max} 秒整数时长，最多 {VIDEO_ATTACHMENT_LIMIT} 张图片。参考图模式与首尾帧模式不能混用；尾帧需要首帧。附件顺序放在最前，镜头数据和画风由系统自动附带。</p>
    </Fold> : <p className="small muted">{kind === 'imageCommon' ? '三类设定图都会先发送这份正文，再发送各自的品类差异。' : '共同正文自动附带，这里只写该品类独有的要求。'} 主体、画风和参考图关系由系统自动附带。</p>}
    {legacySkill && <Fold title={`已绑定的旧正文 · ${legacySkill.name}`} meta="仍随该模板发送">
      <textarea readOnly rows={4} aria-label="已绑定的旧正文" value={legacySkill.template} />
      <Button variant="ghost" size="sm" disabled={!editable} onClick={() => setDraft({ blocks })}>解除绑定</Button>
    </Fold>}
    {blocks.map((block, index) => <section className="panel stack" key={`${block.id}:${index}`}>
      <div className="section-title">
        <input aria-label={`块标题 ${index + 1}`} value={block.title} disabled={!editable} onChange={event => patchBlock(index, { title: event.target.value })} />
        <div className="row">
          <label className="row small muted"><input type="checkbox" aria-label={`启用 ${block.title}`} checked={block.enabled !== false} disabled={!editable} onChange={event => patchBlock(index, { enabled: event.target.checked ? undefined : false })} />启用</label>
          <Button variant="ghost" size="sm" aria-label={`上移 ${block.title}`} disabled={!editable || index === 0} onClick={() => moveBlock(index, -1)}><ChevronUp size={14} /></Button>
          <Button variant="ghost" size="sm" aria-label={`下移 ${block.title}`} disabled={!editable || index === blocks.length - 1} onClick={() => moveBlock(index, 1)}><ChevronDown size={14} /></Button>
          <Button variant="ghost" size="sm" aria-label={`删除 ${block.title}`} disabled={!editable} onClick={() => setBlocks(blocks.filter((_, i) => i !== index))}><Trash2 size={14} /></Button>
        </div>
      </div>
      <Field label="正文" hint="支持 {{project.theme}}、{{project.style}}、{{style.medium}} 等变量。">
        <textarea rows={5} value={block.text} disabled={!editable} onChange={event => patchBlock(index, { text: event.target.value })} />
      </Field>
    </section>)}
    {!blocks.length && <p className="muted">还没有自定义正文。{editable ? '可以新增一块写自己的要求。' : '改为独立编辑后即可新增。'}</p>}
    <div className="toolbar"><Button variant="secondary" size="sm" disabled={!editable} onClick={() => setBlocks([...blocks, { id: uid(), title: '新块', text: '' }])}><Plus size={14} />新增块</Button></div>
    {renders.map(item => <Fold key={item.kind} title={`提示词预览${item.label ? ` · ${item.label}` : ''}`} meta={`${episode ? `第${episode.number}集` : '示例'} · ${item.text.length} / ${item.limit} 字`}>
      <textarea readOnly rows={10} aria-label={`提示词预览${item.label ? ` · ${item.label}` : ''}`} value={item.text} />
    </Fold>)}
    {unknown.length > 0 && <ErrorNote message={`请修正未知变量：${unknown.map(name => `{{${name}}}`).join('、')}。`} />}
    {over && <ErrorNote message="预览提示词超过上限，请精简正文再保存。" />}
    <div className="toolbar"><Button disabled={(unknown.length > 0 || over) && editable} onClick={() => save(set => withPlan(set, kind, draft))}>保存规则</Button></div>
  </section>;
}

function StyleRules({ own, global, save, series }: ScopeProps & { series?: Series }) {
  const [draft, setDraft] = useState(own?.style ?? {});
  const [open, setOpen] = useState(false);
  const [reset, setReset] = useState(0);
  if (series) return <section className="panel stack">
    <div className="section-title"><h3>系列风格设置</h3><span className="tag">{ownsStyle(series) || series.style?.trim() ? '本系列独立' : !series.followGlobalVisual && series.episodes.some(item => item.style.trim() || ownsStyle(item)) ? '兼容旧集画风' : '跟随全局'}</span></div>
    <p className="small muted">编辑本系列的戏种与模式、全局视觉与光影、全局空间布局。</p>
    <div className="toolbar"><Button variant="secondary" onClick={() => setOpen(true)}>打开风格设置</Button></div>
    <StyleSetupDialog open={open} series={series} onClose={() => setOpen(false)} />
  </section>;
  return <section className="panel stack"><StyleLibrary key={reset} value={draft} disabled={false}
    onPatch={patch => setDraft(previous => ({ ...previous, ...patch }))}
    onPick={setDraft}
    onSave={() => save(set => ({ ...set, style: normalizeStyle(draft) }))}
    onCancel={() => { setDraft(global?.style ?? {}); setReset(value => value + 1); }}
    hint="保存后，未独立设置风格的系列会使用这份画风。"
  /></section>;
}
