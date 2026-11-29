import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, ErrorNote, Field, Fold } from '../../components/Ui';
import StyleLibrary from './StyleLibrary';
import { PROMPT_LIMITS, renderPrompt, validatePromptSpec } from '../../lib/promptSpec';
import { findUnknownVariables } from '../../lib/promptTemplates';
import { KIND_LABELS, PROMPT_KINDS, builtinBlocksFor, dataSourcesFor, factoryBlockText, findSkill, skillsForKind, type ExtractCategory } from '../../lib/promptBlocks';
import { builtinSkillText, skills as builtinSkillList } from '../../lib/skills';
import { directorSpec, extractCharactersSpec, extractPropsSpec, extractScenesSpec, imageSpec, scriptSpec, videoSpec } from '../../lib/prompts';
import { overridesOf, type PromptOwner } from '../../lib/promptScope';
import { setSettings, updateSeries, useStudio } from '../../store/studio';
import { makeShot, uid, defaultPromptTemplates, type Asset, type Project, type PromptBlockPlan, type PromptKindId, type PromptTemplatePlan, type PromptTemplateSet, type SkillSpec, type StyleSpec } from '../../domain/types';
import type { Series } from '../../domain/series';

const TEMPLATE_TABS = [
  { id: 'script', title: '剧本', description: '把主题或原文写成一份完整的漫剧剧本。' },
  { id: 'assets', title: '资产', description: '人物、场景、道具分三类识别，各用各的提示词。' },
  { id: 'director', title: '导演', description: '把剧本拆成逐镜分镜脚本，不改剧情与时长。' },
  { id: 'image', title: '图片', description: '人物、场景、道具的设定图各用各的提示词。' },
  { id: 'video', title: '视频', description: '按分镜生成镜头视频，固定外观与附件顺序。' },
] as const;
export type TemplateTab = typeof TEMPLATE_TABS[number]['id'];
export type TemplateScope = 'global' | 'project';

/** 栏内再分三类的：资产提取与设定图，人物/场景/道具各自独立。 */
const SUB_TABS: Partial<Record<TemplateTab, { id: string; label: string; kind: PromptKindId }[]>> = {
  assets: [
    { id: 'character', label: '人物', kind: 'extract-characters' },
    { id: 'scene', label: '场景', kind: 'extract-scenes' },
    { id: 'prop', label: '道具', kind: 'extract-props' },
  ],
  image: [
    { id: 'character', label: '人物', kind: 'image-character' },
    { id: 'scene', label: '场景', kind: 'image-scene' },
    { id: 'prop', label: '道具', kind: 'image-prop' },
  ],
};

/** 只有文本类 action 有后端固定契约；图片与视频不发送 system_instruction。 */
const CONTRACT_TARGETS: Partial<Record<PromptKindId, string>> = {
  script: 'screenplay',
  'extract-characters': 'extract-characters',
  'extract-scenes': 'extract-scenes',
  'extract-props': 'extract-props',
  director: 'director',
};

/** 设定图的三份模板：人物 / 场景 / 道具，各自独立。 */
const IMAGE_TEMPLATE_KINDS: PromptKindId[] = ['image-character', 'image-scene', 'image-prop'];

/** 设定图预览用的示例资产：没有真实资产时按品类各给一个。 */
const IMAGE_SAMPLES: Record<'character' | 'scene' | 'prop', Asset> = {
  character: { id: 'preview-character', kind: 'character', name: '示例人物', description: '示例描述', lock: '示例固定短语：灰白旧衣，背空剑鞘', imageId: 'preview-image' },
  scene: { id: 'preview-scene', kind: 'scene', name: '示例场景', description: '示例描述', lock: '示例固定短语：青灰石阶九十九级，晨雾低垂', imageId: 'preview-image' },
  prop: { id: 'preview-prop', kind: 'prop', name: '示例道具', description: '示例描述', lock: '示例固定短语：红绳缠绕的剑柄，断口有微弱金色灵光', imageId: 'preview-image' },
};

function cleanStyle(style: StyleSpec | undefined): StyleSpec {
  const result: StyleSpec = {};
  for (const key of ['medium', 'line', 'palette', 'face', 'light'] as const) {
    const value = style?.[key]?.trim();
    if (value) result[key] = value;
  }
  const forbidden = (style?.forbidden ?? []).map(item => item.trim()).filter(Boolean);
  if (forbidden.length) result.forbidden = forbidden;
  return result;
}

const cloneTemplates = (templates: PromptTemplateSet['templates']): PromptTemplateSet['templates'] => {
  const result: NonNullable<PromptTemplateSet['templates']> = {};
  for (const kind of PROMPT_KINDS) {
    const plan = templates?.[kind];
    if (plan) result[kind] = { blocks: plan.blocks.map(block => ({ ...block })), ...(plan.skill ? { skill: plan.skill } : {}) };
  }
  return result;
};

/** Skill 库是全局的：抄一份进草稿，改完存回全局模板。 */
const cloneSkills = (skills: SkillSpec[] | undefined): SkillSpec[] => (skills ?? []).map(skill => ({ ...skill, kinds: [...skill.kinds] }));

/**
 * 提示词模板整页编辑器。
 *
 * 模板分两层：全局模板是默认，所有作品跟随；单部作品可以只覆盖其中某一步。
 * 作品覆盖层里「键存在」就归作品管（块可以为空），没有的键跟随全局。
 * 模板里只有用户写的块，作品数据由系统在渲染时固定附带，不在这里编辑。
 */
export default function TemplateEditorPage({ project, initialScope = 'global', initialKind = 'script', initialSub }: {
  /** 系列（作品）才是模板覆盖层的归属者：一个系列的所有集共用一份覆盖。 */
  project?: Series; initialScope?: TemplateScope; initialKind?: TemplateTab; initialSub?: string;
}) {
  const state = useStudio();
  const settings = state.settings;
  const savedGlobal = settings.promptTemplates;
  const [scope, setScope] = useState<TemplateScope>(project ? initialScope : 'global');
  const [tab, setTab] = useState<TemplateTab>(initialKind);
  const [sub, setSub] = useState<Record<string, string>>({ assets: initialSub ?? 'character', image: initialSub ?? 'character' });
  const [mode, setMode] = useState<'blocks' | 'style' | 'skills'>('blocks');
  const [builtinChoice, setBuiltinChoice] = useState('');
  const [contract, setContract] = useState<{ instruction: string; schema: unknown } | undefined>();
  const [globalDraft, setGlobalDraft] = useState<PromptTemplateSet>({ templates: {} });
  const [projectDraft, setProjectDraft] = useState<PromptTemplateSet>({ templates: {} });
  // 取消风格改动时递增：风格库组件靠这个 key 重挂，把选中的卡片一起清掉。
  const [styleReset, setStyleReset] = useState(0);

  const draft = scope === 'global' ? globalDraft : projectDraft;
  const setDraft = scope === 'global' ? setGlobalDraft : setProjectDraft;

  // 全局草稿跟着已保存的全局模板走；作品草稿只装这部作品自己管的那几步。
  const reloadDrafts = () => {
    setGlobalDraft({ style: cleanStyle(savedGlobal?.style), templates: cloneTemplates(savedGlobal?.templates), skills: cloneSkills(savedGlobal?.skills), builtinSkills: { ...(savedGlobal?.builtinSkills ?? {}) } });
    if (!project) { setProjectDraft({ templates: {} }); return; }
    const overrides = overridesOf(project);
    setProjectDraft({
      style: overrides && 'style' in overrides ? cleanStyle(overrides.style) : undefined,
      templates: cloneTemplates(overrides?.templates),
    });
  };
  useEffect(reloadDrafts, [savedGlobal, project?.id, project?.updatedAt]);

  const subs = SUB_TABS[tab];
  const subId = subs ? (subs.some(item => item.id === sub[tab]) ? sub[tab] : subs[0].id) : '';
  const kind: PromptKindId = subs ? subs.find(item => item.id === subId)!.kind : (tab as PromptKindId);
  const globalBlocks = savedGlobal?.templates?.[kind]?.blocks ?? [];
  // 草稿就是这一层的真相：覆盖层里有这一步 = 归本作品管。
  const kindIsOwned = scope === 'global' || draft.templates?.[kind] !== undefined;
  const blocks: PromptBlockPlan[] = scope === 'global'
    ? (draft.templates?.[kind]?.blocks ?? [])
    : (draft.templates?.[kind]?.blocks ?? globalBlocks);
  const editable = kindIsOwned;
  const ownsStyleSpec = scope === 'global' || draft.style !== undefined;
  const styleValue = scope === 'global' ? cleanStyle(draft.style) : (ownsStyleSpec ? cleanStyle(draft.style) : cleanStyle(savedGlobal?.style));
  // Skill 库是全局的，两个作用域读的都是同一份草稿。
  const library = globalDraft.skills ?? [];
  // 这一步选中的 Skill：作品自己管这一步就用作品选的，否则跟随全局。
  const globalSkillId = savedGlobal?.templates?.[kind]?.skill ?? '';
  const selectedSkillId = kindIsOwned ? (draft.templates?.[kind]?.skill ?? '') : globalSkillId;
  const skillOptions = skillsForKind(library, kind);
  const selectedSkill = findSkill(library, selectedSkillId);
  const missingSkill = !!selectedSkillId && !selectedSkill;
  // 旧模板共用过的块：只留在人物那份，编辑器里说明它从哪儿来。
  const sharedBlockCount = useMemo(() => {
    if (tab !== 'image') return 0;
    let count = 0;
    for (const imageKind of IMAGE_TEMPLATE_KINDS) {
      const own = scope === 'global'
        ? globalDraft.templates?.[imageKind]?.blocks
        : (projectDraft.templates?.[imageKind]?.blocks ?? savedGlobal?.templates?.[imageKind]?.blocks ?? []);
      count += (own ?? []).filter(block => block.shared).length;
    }
    return count;
  }, [tab, scope, globalDraft, projectDraft, savedGlobal]);

  // 预览样本：系列本身没有镜头与资产，取它的第一集来拼预览；
  // 覆盖层仍然来自系列（这才是保存的落点）。
  const sampleProject = useMemo<Project>(() => {
    const first = project?.episodes[0];
    return {
      id: project?.id ?? 'preview-project',
      name: project?.name ?? '示例作品',
      theme: first?.theme || '示例主题',
      style: project?.style || '东方玄幻水墨风，冷灰 + 金色灵光',
      createdAt: project?.createdAt ?? '', updatedAt: project?.updatedAt ?? '', revision: first?.revision ?? 0,
      skills: first?.skills ?? ['script'], shots: first?.shots ?? [], assets: first?.assets ?? [],
      source: first?.source ?? 'empty', storyboardReady: first?.storyboardReady ?? false,
    };
  }, [project]);
  const previewProject = useMemo<Project>(() => {
    if (scope === 'global') return { ...sampleProject, promptConfig: undefined };
    const overrides: PromptTemplateSet = { templates: cloneTemplates(projectDraft.templates) };
    if (projectDraft.style) overrides.style = projectDraft.style;
    return { ...sampleProject, promptConfig: { v: 3, overrides } };
  }, [scope, sampleProject, projectDraft]);
  const previewGlobal = scope === 'global' ? globalDraft : savedGlobal;
  const imageCategory = (tab === 'image' ? subId : 'character') as 'character' | 'scene' | 'prop';
  // 只有看「系列级覆盖」时才用这个系列的真实资产；全局模板的预览必须用示例资产，
  // 否则在 A 系列里编辑全局模板，看到的是 A 的资产，会让人以为全局模板绑了具体作品。
  const sampleAssets = scope === 'project' ? project?.episodes[0]?.assets : undefined;
  const sampleShots = scope === 'project' ? project?.episodes[0]?.shots : undefined;
  const imageAsset = useMemo<Asset>(() => sampleAssets?.find(asset => asset.kind === imageCategory) ?? IMAGE_SAMPLES[imageCategory], [sampleAssets, imageCategory]);
  const previewShot = useMemo(() => sampleShots?.[0] ?? { ...makeShot(1), visual: '示例画面：人物走上石阶', start: '示例开场', action: '示例动作', end: '示例终点' }, [sampleShots]);

  const previewSpecs = useMemo(() => {
    // 资产三类与设定图三类各看各的：当前在看哪个板块，就只预览那一个
    if (tab === 'assets') {
      const item = subs!.find(entry => entry.id === subId)!;
      const spec = item.kind === 'extract-characters' ? extractCharactersSpec(previewProject, previewGlobal) : item.kind === 'extract-scenes' ? extractScenesSpec(previewProject, previewGlobal) : extractPropsSpec(previewProject, previewGlobal);
      return [{ label: item.label, spec }];
    }
    if (tab === 'script') return [{ label: '', spec: scriptSpec(previewProject, previewGlobal) }];
    if (tab === 'director') return [{ label: '', spec: directorSpec(previewProject, previewGlobal) }];
    if (tab === 'image') return [{ label: subs!.find(entry => entry.id === subId)!.label, spec: imageSpec(previewProject, imageAsset, previewGlobal) }];
    return [{ label: '', spec: videoSpec(previewProject, previewShot, previewGlobal) }];
  }, [tab, subId, subs, previewProject, previewGlobal, imageAsset, previewShot]);

  const previews = previewSpecs.map(item => {
    const text = renderPrompt(item.spec);
    const limit = PROMPT_LIMITS[item.spec.kind];
    const warningAt = item.spec.kind === 'video' ? 6000 : Math.floor(limit * 0.9);
    return { ...item, text, limit, warningAt, over: text.length > limit, issues: validatePromptSpec(item.spec) };
  });
  const overLimit = previews.some(item => item.over);
  const unknown = blocks.flatMap(block => findUnknownVariables(block.text).map(variable => `「${block.title}」使用了未知变量 {{${variable}}}`));
  // Skill 正文里的未知变量同样拦下来：在 Skill 库里查全部，在模板块里只看这一步选中的那一份。
  const skillVariables = (mode === 'skills' ? library : (selectedSkill ? [selectedSkill] : []))
    .flatMap(skill => findUnknownVariables(skill.template).map(variable => `Skill「${skill.name}」使用了未知变量 {{${variable}}}`));
  // 在 Skill 库里改的是全局内容，不该被当前这一步模板块的问题拦住。
  const blockingIssues = mode === 'skills' ? skillVariables : [...unknown, ...skillVariables];

  useEffect(() => {
    let cancelled = false;
    const target = CONTRACT_TARGETS[kind];
    if (!target) { setContract(undefined); return; }
    void fetch('/functions/v1/app?action=contracts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ for: target }) })
      .then(response => response.json())
      .then(result => { if (!cancelled) setContract(result?.ok ? result.data : undefined); })
      .catch(() => { if (!cancelled) setContract(undefined); });
    return () => { cancelled = true; };
  }, [kind]);

  const setKindBlocks = (next: PromptBlockPlan[]) => setDraft(previous => ({ ...previous, templates: { ...previous.templates, [kind]: { blocks: next } } }));
  const updateBlock = (id: string, patch: Partial<PromptBlockPlan>) => setKindBlocks(blocks.map(block => block.id === id ? { ...block, ...patch } : block));
  const removeBlock = (id: string) => setKindBlocks(blocks.filter(block => block.id !== id));
  const moveBlock = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    [next[index], next[target]] = [next[target], next[index]];
    setKindBlocks(next);
  };
  const addBlock = () => setKindBlocks([...blocks, { id: uid(), title: '新块', text: '' }]);
  /** 选中的 Skill 记在这一步的模板计划里；不选就把它摘掉。 */
  const setKindSkill = (id: string) => {
    setDraft(previous => {
      const templates = { ...previous.templates };
      const plan = templates[kind];
      if (!id) {
        // 取消选择不该凭空造出这一步的模板计划：否则这一步会被当成「用户自己管的空模板」。
        if (plan?.skill) { const { skill, ...rest } = plan; templates[kind] = rest; }
        return { ...previous, templates };
      }
      templates[kind] = { ...(plan ?? { blocks: [] }), skill: id };
      return { ...previous, templates };
    });
  };
  // ── Skill 库（全局，所有作品共用） ──
  const setLibrary = (next: SkillSpec[]) => setGlobalDraft(previous => ({ ...previous, skills: next }));
  const addSkill = () => setLibrary([...library, { id: uid(), name: '新 Skill', template: '', kinds: [kind] }]);
  const updateSkill = (id: string, patch: Partial<SkillSpec>) => setLibrary(library.map(skill => skill.id === id ? { ...skill, ...patch } : skill));
  const removeSkill = (id: string) => {
    const target = library.find(skill => skill.id === id);
    if (!target) return;
    if (!window.confirm(`删除 Skill「${target.name}」？引用它的步骤会自动变成「不启用」。`)) return;
    setLibrary(library.filter(skill => skill.id !== id));
  };
  const toggleSkillKind = (id: string, target: PromptKindId) => {
    const skill = library.find(item => item.id === id);
    if (!skill) return;
    const kinds = skill.kinds.includes(target) ? skill.kinds.filter(item => item !== target) : [...skill.kinds, target];
    updateSkill(id, { kinds });
  };
  // ── 内置 Skill：正文可改副本，改坏了能恢复出厂文案；也能临时关掉（不删除） ──
  const builtinOverrides = globalDraft.builtinSkills ?? {};
  const disabledBuiltins = globalDraft.disabledBuiltinSkills ?? [];
  const updateBuiltinSkill = (id: string, text: string | undefined) => setGlobalDraft(previous => {
    const builtinSkills = { ...(previous.builtinSkills ?? {}) };
    if (text === undefined) delete builtinSkills[id];
    else builtinSkills[id] = text;
    return { ...previous, builtinSkills };
  });
  const toggleBuiltinSkill = (id: string) => setGlobalDraft(previous => {
    const disabled = previous.disabledBuiltinSkills ?? [];
    return { ...previous, disabledBuiltinSkills: disabled.includes(id) ? disabled.filter(item => item !== id) : [...disabled, id] };
  });
  const insertBuiltin = () => {
    const found = builtinBlocksFor(kind).find(item => item.id === builtinChoice);
    if (!found) return;
    if (blocks.some(block => block.id === found.id)) { toast.error(`「${found.title}」已经在模板里了。`); return; }
    setKindBlocks([...blocks, { id: found.id, title: found.title, text: '', builtin: found.id }]);
    setBuiltinChoice('');
  };
  const clearKind = () => {
    if (!window.confirm(`清空「${TEMPLATE_TABS.find(item => item.id === tab)?.title}」模板的全部块？清空后该步骤就没有任何提示词了。`)) return;
    setKindBlocks([]);
  };
  /**
   * 出厂默认块：存档里缺这一步、或者这一步的出厂块被清掉时，一键补回来。
   * 已经有正文的老块不动，只补缺失的块、把空着的同名块填上出厂正文。
   */
  const factoryBlocks = defaultPromptTemplates.templates?.[kind]?.blocks ?? [];
  const insertFactory = () => {
    if (!factoryBlocks.length) return;
    const next = [...blocks];
    let added = 0; let filled = 0;
    for (const item of factoryBlocks) {
      const index = next.findIndex(block => block.id === item.id);
      if (index < 0) { next.push({ ...item }); added += 1; continue; }
      if (!next[index].text.trim()) { next[index] = { ...next[index], text: item.text }; filled += 1; }
    }
    if (!added && !filled) { toast.info('这一步的出厂默认块都在，没有要补的。'); return; }
    setKindBlocks(next);
    toast.success(added ? `已补入 ${added} 条出厂默认块。` : `已填好 ${filled} 条出厂默认块的正文。`);
  };

  /** 作品这一步改为独立编辑：以全局模板当前内容为起点。 */
  const makeIndependent = () => {
    setProjectDraft(previous => ({ ...previous, templates: { ...previous.templates, [kind]: { blocks: globalBlocks.map(block => ({ ...block })) } } }));
    toast.success('这一步现在由本作品独立管理，改动不再跟随全局模板。');
  };
  /** 作品这一步恢复跟随全局：删掉自己的覆盖层。 */
  const followGlobal = () => {
    setProjectDraft(previous => {
      const templates = { ...previous.templates };
      delete templates[kind];
      return { ...previous, templates };
    });
    toast.success('这一步已恢复跟随全局模板。');
  };
  const makeStyleIndependent = () => {
    setProjectDraft(previous => ({ ...previous, style: cleanStyle(savedGlobal?.style) }));
    toast.success('风格设定现在由本作品独立管理。');
  };
  const followGlobalStyle = () => {
    setProjectDraft(previous => { const next = { ...previous }; delete next.style; return next; });
    toast.success('风格设定已恢复跟随全局模板。');
  };
  /** 把本系列自己管的模板一次性提到全局，方便从旧作品迁到新结构。 */
  const promoteToGlobal = () => {
    if (!project) return;
    const own = overridesOf(project);
    if (!own || (!own.templates && !own.style)) { toast.error('本系列还没有独立管理的模板。'); return; }
    if (!window.confirm('把本系列独立管理的模板复制为全局默认？全局改动会影响所有跟随全局的系列，本系列已有的覆盖层不受影响。')) return;
    setSettings({
      ...settings,
      promptTemplates: {
        // 只覆盖「这一步归本系列管」的部分，全局的 Skill 库、内置 Skill 正文与开关原样留住。
        style: own.style ?? savedGlobal?.style,
        templates: { ...(savedGlobal?.templates ?? {}), ...cloneTemplates(own.templates) },
        skills: savedGlobal?.skills,
        builtinSkills: savedGlobal?.builtinSkills,
        disabledBuiltinSkills: savedGlobal?.disabledBuiltinSkills,
      },
    });
    toast.success('已复制为全局默认模板。');
  };

  /**
   * 只存风格：这个按钮说的是「保存风格」，就不能顺手把没校验过的模板块也写进去。
   * 模板块仍用页面底部那个「保存」。
   */
  const saveStyle = () => {
    if (scope === 'global') {
      setSettings({ ...settings, promptTemplates: { ...(savedGlobal ?? { templates: {} }), style: cleanStyle(draft.style) } });
      toast.success('风格设定已保存，跟随全局的作品立即生效。');
      return;
    }
    if (!project) return;
    const own = overridesOf(project) ?? { templates: {} };
    updateSeries(project.id, { promptConfig: { v: 3, overrides: { ...own, ...(draft.style ? { style: cleanStyle(draft.style) } : {}) } } });
    toast.success('本作品的风格设定已保存。');
  };

  const save = () => {
    if (blockingIssues.length || overLimit) return;
    if (scope === 'global') {
      setSettings({ ...settings, promptTemplates: { style: cleanStyle(draft.style), templates: cloneTemplates(draft.templates), skills: cloneSkills(globalDraft.skills), builtinSkills: { ...(globalDraft.builtinSkills ?? {}) }, disabledBuiltinSkills: [...(globalDraft.disabledBuiltinSkills ?? [])] } });
      toast.success('全局模板、Skill 库与内置 Skill 已保存，所有跟随全局的作品立即生效。');
      return;
    }
    if (!project) return;
    const overrides: PromptTemplateSet = { templates: cloneTemplates(draft.templates) };
    if (draft.style) overrides.style = draft.style;
    updateSeries(project.id, { promptConfig: { v: 3, overrides } });
    toast.success('本系列的模板覆盖已保存。');
  };

  const builtinOptions = builtinBlocksFor(kind).filter(item => !blocks.some(block => block.id === item.id));
  const injectedSources = dataSourcesFor(kind);
  const scopeLabel = scope === 'global' ? '全局模板（默认）' : `当前作品 · ${project?.name ?? '未选择作品'}`;

  return <div className="stack">
    <div className="tabs-row" role="tablist" aria-label="模板作用域">
      <button type="button" role="tab" aria-selected={scope === 'global'} className={scope === 'global' ? 'active' : ''} onClick={() => setScope('global')}>全局模板（默认）</button>
      <button type="button" role="tab" aria-selected={scope === 'project'} className={scope === 'project' ? 'active' : ''} onClick={() => setScope('project')} disabled={!project}>当前作品 · {project?.name ?? '未选择作品'}</button>
    </div>
    <div className={`template-editor ${mode === 'skills' ? 'is-single' : ''}`}>
      {mode !== 'skills' && <nav className="template-tabs" aria-label="模板选择">{TEMPLATE_TABS.map(item => <button key={item.id} type="button" className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}><strong>{item.title}</strong></button>)}</nav>}
      <div className="template-body stack">
        <div className="toolbar"><div className="tabs-row"><button className={mode === 'blocks' ? 'active' : ''} onClick={() => setMode('blocks')}>模板块</button><button className={mode === 'style' ? 'active' : ''} onClick={() => setMode('style')}>风格设定</button><button className={mode === 'skills' ? 'active' : ''} onClick={() => setMode('skills')}>Skill 库</button></div></div>
        {mode === 'style' && <section className="panel stack">
          {scope === 'project' && !ownsStyleSpec && <div className="alert" role="alert">本作品的风格设定正在跟随全局。<Button variant="secondary" size="sm" onClick={makeStyleIndependent}>改为独立编辑</Button></div>}
          {scope === 'project' && ownsStyleSpec && <div className="toolbar"><span className="tag">本作品独立</span><Button variant="ghost" size="sm" onClick={followGlobalStyle}>恢复跟随全局</Button></div>}
          <StyleLibrary
            key={styleReset}
            value={styleValue}
            disabled={scope === 'project' && !ownsStyleSpec}
            onPatch={patch => setDraft(previous => ({ ...previous, style: { ...previous.style, ...patch } }))}
            onPick={spec => setDraft(previous => ({ ...previous, style: cleanStyle(spec) }))}
            onSave={saveStyle}
            onCancel={() => { reloadDrafts(); setStyleReset(previous => previous + 1); toast.info('已丢弃本次未保存的风格改动。'); }}
            hint="风格内容由你填写；提示词里用 {{style.medium}} 这类变量引用"
          />
        </section>}
        {mode === 'blocks' && <section className="stack">
          <div className="section-title"><h3>{TEMPLATE_TABS.find(item => item.id === tab)?.title}模板</h3><span className="small muted">{TEMPLATE_TABS.find(item => item.id === tab)?.description}</span></div>
          {subs && <div className="tabs-row" role="tablist" aria-label="品类">{subs.map(item => <button key={item.id} role="tab" aria-selected={subId === item.id} className={subId === item.id ? 'active' : ''} onClick={() => setSub(previous => ({ ...previous, [tab]: item.id }))}>{item.label}</button>)}</div>}
          {tab === 'image' && sharedBlockCount > 0 && <p className="small muted">旧模板曾让人物、场景、道具共用同一段文字。拆分后这段只留在「人物」那份，场景与道具不再自动带上它；需要同样的约束时，在对应那段里新建一条照抄即可。</p>}
          {scope === 'project' && (kindIsOwned
            ? <div className="toolbar"><span className="tag">本作品独立</span><Button variant="ghost" size="sm" onClick={followGlobal}>恢复跟随全局</Button></div>
            : <div className="alert" role="alert">这一步正在跟随全局模板，下面显示的是全局的内容。<Button variant="secondary" size="sm" onClick={makeIndependent}>改为独立编辑</Button></div>)}
          <div className="row wrap skill-row">
            <select aria-label={`选择 Skill · ${KIND_LABELS[kind]}`} style={{ maxWidth: 280 }} value={selectedSkillId} disabled={!editable} onChange={event => setKindSkill(event.target.value)}>
              <option value="">不启用 Skill</option>
              {missingSkill && <option value={selectedSkillId}>（这份 Skill 已从库里删除）</option>}
              {skillOptions.map(skill => <option key={skill.id} value={skill.id}>{skill.name}{skill.template.trim() ? '' : '（还没有正文）'}</option>)}
            </select>
            <span className="small muted">{selectedSkill ? (selectedSkill.template.trim() ? `「${selectedSkill.name}」正文随提示词发送` : `「${selectedSkill.name}」还没有正文`) : '未启用 Skill'}</span>
            <Button variant="ghost" size="sm" onClick={() => setMode('skills')}>Skill 库</Button>
          </div>
          <div className="toolbar">
            <Button variant="secondary" size="sm" onClick={addBlock} disabled={!editable}><Plus size={14} />新增块</Button>
            <select aria-label="选择内置块" style={{ maxWidth: 240 }} value={builtinChoice} onChange={event => setBuiltinChoice(event.target.value)} disabled={!editable}>
              <option value="">插入内置块…</option>
              {builtinOptions.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
            <Button variant="outline" size="sm" onClick={insertBuiltin} disabled={!builtinChoice || !editable}>插入</Button>
            {scope === 'global' && factoryBlocks.length > 0 && <Button variant="ghost" size="sm" onClick={insertFactory}>补入出厂默认块</Button>}
            <Button variant="ghost" size="sm" onClick={clearKind} disabled={!editable}>清空模板</Button>
          </div>
          {blocks.length === 0 && <p className="muted">这个模板还没有块。用「新增块」写自己的提示词，或「插入内置块」取一个空标题再填。</p>}
          {blocks.map((block, index) => {
            const disabled = block.enabled === false;
            const factoryText = factoryBlockText(kind, block.id);
            return <section className="panel stack" key={block.id} style={disabled ? { opacity: 0.62 } : undefined}>
              <div className="section-title">
                <input aria-label={`块标题 ${index + 1}`} value={block.title} disabled={!editable} onChange={event => updateBlock(block.id, { title: event.target.value })} />
                <span className="small muted">{block.text.length} 字</span>
                {block.shared && <span className="tag">旧模板</span>}
                {block.note && <span className="tag">新增</span>}
                {disabled && <span className="tag">已停用</span>}
                <div className="row">
                  <label className="row small muted" style={{ gap: 4 }}><input type="checkbox" aria-label={`启用 ${block.title}`} checked={!disabled} disabled={!editable} onChange={event => updateBlock(block.id, { enabled: event.target.checked ? undefined : false })} />启用</label>
                  <Button variant="ghost" size="sm" aria-label={`上移 ${block.title}`} onClick={() => moveBlock(index, -1)} disabled={index === 0 || !editable}><ChevronUp size={14} /></Button>
                  <Button variant="ghost" size="sm" aria-label={`下移 ${block.title}`} onClick={() => moveBlock(index, 1)} disabled={index === blocks.length - 1 || !editable}><ChevronDown size={14} /></Button>
                  {factoryText !== undefined && <Button variant="ghost" size="sm" aria-label={`恢复默认 ${block.title}`} disabled={!editable || block.text === factoryText} onClick={() => updateBlock(block.id, { text: factoryText })}>恢复默认</Button>}
                  <Button variant="ghost" size="sm" aria-label={`删除 ${block.title}`} onClick={() => removeBlock(block.id)} disabled={!editable}><Trash2 size={14} /></Button>
                </div>
              </div>
              {block.note && <p className="small muted">{block.note}</p>}
              <Field label="正文" hint="支持变量：{{project.theme}}、{{project.style}}、{{style.medium}} 等；未知变量会阻止保存。停用的块不进提示词，但内容还留着。">
                <textarea rows={4} value={block.text} disabled={!editable} onChange={event => updateBlock(block.id, { text: event.target.value })} />
              </Field>
              {findUnknownVariables(block.text).length > 0 && <small className="text-[#e88b93]">未知变量：{findUnknownVariables(block.text).map(item => `{{${item}}}`).join('、')}</small>}
            </section>;
          })}
        </section>}
        {mode === 'skills' && <section className="stack">
          <div className="section-title"><h3>Skill 库</h3><span className="small muted">一份 Skill 写一次，可以被多个步骤引用；正文留空就等于没写，不会进提示词</span></div>
          {scope === 'project' && <div className="alert" role="alert">Skill 库是全局的，所有作品共用。切到「全局模板（默认）」里管理。</div>}
          <div className="toolbar">
            <Button variant="secondary" size="sm" onClick={addSkill} disabled={scope !== 'global'}><Plus size={14} />新增 Skill</Button>
            <span className="small muted">共 {library.length} 份</span>
          </div>
          {library.length === 0 && <p className="muted">库里还没有 Skill。点「新增 Skill」建一份，再勾它适用哪几步。</p>}
          {library.map((skill, index) => <section className="panel stack" key={skill.id}>
            <div className="section-title skill-head">
              <input aria-label={`Skill 名称 ${index + 1}`} value={skill.name} disabled={scope !== 'global'} onChange={event => updateSkill(skill.id, { name: event.target.value })} />
              <span className="small muted">{skill.template.length} 字</span>
              {!skill.kinds.length && <span className="tag">适用所有步骤</span>}
              <Button variant="ghost" size="sm" aria-label={`删除 ${skill.name}`} onClick={() => removeSkill(skill.id)} disabled={scope !== 'global'}><Trash2 size={14} /></Button>
            </div>
            <Field label="适用步骤" hint="勾哪几步，哪几步的下拉里就能选它；一个都不勾 = 所有步骤都能选">
              <div className="row wrap">{PROMPT_KINDS.map(item => <label className="row" key={item} style={{ gap: 6, fontSize: 13 }}><input type="checkbox" checked={skill.kinds.includes(item)} disabled={scope !== 'global'} onChange={() => toggleSkillKind(skill.id, item)} />{KIND_LABELS[item]}</label>)}</div>
            </Field>
            <Field label="正文" hint="支持变量：{{project.theme}}、{{project.style}}、{{style.medium}} 等；未知变量会阻止保存。">
              <textarea rows={5} value={skill.template} disabled={scope !== 'global'} onChange={event => updateSkill(skill.id, { template: event.target.value })} />
            </Field>
            {findUnknownVariables(skill.template).length > 0 && <small className="text-[#e88b93]">未知变量：{findUnknownVariables(skill.template).map(item => `{{${item}}}`).join('、')}</small>}
          </section>)}
          <section className="panel stack">
            <div className="section-title"><h3>内置 Skill</h3><span className="small muted">系统自带的 {builtinSkillList.length} 份配方，正文可以直接改；改坏了能一键恢复出厂文案，也能临时关掉（不删除）</span></div>
            {scope === 'project' && <p className="small muted">内置 Skill 是全局的，所有作品共用。切到「全局模板（默认）」里管理。</p>}
            {builtinSkillList.map(skill => {
              const override = builtinOverrides[skill.id];
              const current = override ?? builtinSkillText(skill.id);
              const changed = override !== undefined && override !== builtinSkillText(skill.id);
              const off = disabledBuiltins.includes(skill.id);
              return <section className={`panel stack${off ? ' is-off' : ''}`} key={skill.id}>
                <div className="section-title skill-head">
                  <strong>{skill.name}</strong>
                  <span className="small muted">{skill.description}</span>
                  {skill.required && <span className="tag">必需 · 影响分镜 JSON 导入</span>}
                  {changed && <span className="tag">已修改</span>}
                  {off && <span className="tag subtle">已关闭</span>}
                  <Button variant="ghost" size="sm" aria-label={`恢复默认 ${skill.name}`} disabled={scope !== 'global' || !changed} onClick={() => updateBuiltinSkill(skill.id, undefined)}>恢复默认</Button>
                  <Button
                    variant="ghost" size="sm"
                    aria-label={`${off ? '重新启用' : '关闭'} ${skill.name}`}
                    disabled={scope !== 'global' || skill.required}
                    title={skill.required ? '这份 Skill 决定分镜 JSON 能不能导进来，不能关闭' : undefined}
                    onClick={() => toggleBuiltinSkill(skill.id)}
                  >{off ? '重新启用' : '关闭'}</Button>
                </div>
                <Field label="正文" hint={skill.required ? '聊天室里选它时，这段正文会一起发给模型；关闭会破坏导入格式，所以不允许关闭。' : '在聊天室里选它时，这段正文会一起发给模型。'}>
                  <textarea rows={5} value={current} disabled={scope !== 'global'} onChange={event => updateBuiltinSkill(skill.id, event.target.value)} />
                </Field>
              </section>;
            })}
          </section>
          {blockingIssues.length > 0 && <ErrorNote message={`${blockingIssues.join('；')}。请修正后再保存。`} />}
        </section>}
        {mode !== 'skills' && previews.map(item => <section className="panel stack" key={item.spec.kind}>
          <div className="section-title"><h3>{item.label ? `实时预览 · ${item.label}` : '实时预览'}</h3><span className={`small ${item.over ? 'text-[#e88b93]' : item.text.length > item.warningAt ? 'text-[#d8b26a]' : 'muted'}`}>{item.text.length} / {item.limit} 字</span></div>
          {injectedSources.length > 0 && <p className="small muted">下面是你写的块，后面由系统自动附带作品数据：{injectedSources.map(source => source.title).join('、')}。数据不在模板里，不能增删调序。</p>}
          <textarea readOnly rows={14} aria-label={item.label ? `模板预览 · ${item.label}` : '模板预览'} value={item.text} />
          {item.over && <ErrorNote message={`提示词 ${item.text.length} 字，超过上限 ${item.limit} 字，请精简后可保存。`} />}
          {!item.over && blockingIssues.length > 0 && <ErrorNote message={`${blockingIssues.join('；')}。请修正未知变量后再保存。`} />}
        </section>)}
        {mode !== 'skills' && contract && <Fold title="接口固定契约" meta="后端固定 · 不可编辑"><pre>{contract.instruction}</pre><pre>{JSON.stringify(contract.schema, null, 2)}</pre></Fold>}
        {/* 风格模式有自己的底部操作行（取消 / 保存风格），别在这里再来一个「保存」。 */}
        {mode !== 'style' && <div className="toolbar sticky-actions">
          <Button onClick={save} disabled={blockingIssues.length > 0 || overLimit || (scope === 'project' && !project)}>保存</Button>
          {scope === 'project' && <Button variant="outline" onClick={promoteToGlobal}>把本作品的模板复制为全局默认</Button>}
          <span className="small muted">{scopeLabel}</span>
        </div>}
      </div>
    </div>
  </div>;
}
