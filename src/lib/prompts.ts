import type { AttachmentPlan } from './shotAttachments';
// 各生成步骤的提示词：用户排好的块在前，作品数据由系统固定附带在后。
// 系统不插入任何规则文案——规则由用户在模板编辑器里自己写。
// 模板分两层：全局模板是默认，作品可以覆盖其中某一步；global 就是那份全局模板。
import type { Asset, Project, PromptKindId, PromptTemplateSet, Shot } from '../domain/types';
import { renderPrompt, type PromptBlock, type PromptKind, type PromptSpec } from './promptSpec';
import { applyVariables, promptVariables } from './promptTemplates';
import { dataSourcesFor, findSkill, renderData, referenceText, videoAttachmentsText, type ReferenceMount, type RenderContext } from './promptBlocks';
import { effectiveImageCommon, effectivePlan, effectiveSkillId, effectiveStyle, effectiveTemplateSet, type SeriesPromptContext } from './promptScope';
import { seriesPromptBlocks } from './seriesPrompt';

type PromptProject = Project & SeriesPromptContext;

export { parseSceneHead, fixedDescription, assetSpecs, assetPromptGroups, assetText, fullAssetText, visualKinds, referenceText } from './promptBlocks';
export type { ExtractCategory, ReferenceMount } from './promptBlocks';

/**
 * 按块计划拼出一个 spec：
 * 图片编号说明永远在最前；用户写的块其次；这一步选中的 Skill 紧跟其后；作品数据由系统固定附带，排在最后。
 */
/**
 * 前置块：图片编号说明排第一，不管用户模板怎么写。
 * 这部分是「给模型看的图注」——图1是谁、图2是谁。排在画面描述后面时，
 * 模型往往已经先按文字把主体脑补完了，再看到图也只会当成补充。
 */
function leadBlocks(kind: PromptKind, project: PromptProject, ctx: Omit<RenderContext, 'project'>): PromptBlock[] {
  const lead: PromptBlock[] = [];
  if (kind === 'video' && ctx.shot) {
    // id 用 data.* 前缀：系统注入的数据块都是锁定块，跟模板块区分开。
    lead.push({ id: 'data.video.references', label: '附件顺序', locked: true, reason: '放在最前：告诉模型哪张图是谁', text: videoAttachmentsText(project, ctx.shot, ctx.attachments) });
  }
  if (kind.startsWith('image-') && ctx.reference) {
    lead.push({ id: 'data.image.reference', label: '参考图关系', locked: true, reason: '放在最前：告诉模型这张图代表谁', text: referenceText(ctx.reference) });
  }
  return lead.filter(block => block.text.trim());
}

function buildSpec(project: PromptProject, kind: PromptKind, ctx: Omit<RenderContext, 'project'> = {}, global?: PromptTemplateSet): PromptSpec {
  const style = effectiveStyle(project, global);
  const vars = promptVariables(project, style);
  const userBlocks: PromptBlock[] = effectivePlan(project, kind, global)
    // 停用的块不进提示词，但内容还留着，用户随时能再打开。
    .filter(plan => plan.enabled !== false)
    .map(plan => ({
      id: plan.id, label: plan.title, locked: false, text: applyVariables(plan.text.trim(), vars),
    }));
  // 这一步选中的 Skill：正文由用户在 Skill 库里写，选了就每次自动带上；空正文等于没写。
  const library = effectiveTemplateSet(project, global).skills;
  const skillIds = new Set([
    kind.startsWith('image-') ? effectiveImageCommon(project, global)?.skill : undefined,
    effectiveSkillId(project, kind, global),
  ]);
  const skillBlocks: PromptBlock[] = [...skillIds].flatMap(id => {
    const skill = findSkill(library, id);
    return skill?.template.trim()
      ? [{ id: `skill.${skill.id}`, label: `Skill · ${skill.name}`, locked: true, reason: '旧模板已绑定的 Skill', text: applyVariables(skill.template.trim(), vars) }]
      : [];
  });
  // 已绑定的正文和旧作品级附加 Skill 不重复发送。
  const hasBoundSkill = [...skillIds].some(id => findSkill(library, id));
  const dataBlocks: PromptBlock[] = dataSourcesFor(kind)
    .filter(def => !(hasBoundSkill && def.source.endsWith('.skills')))
    .map(def => ({
      id: `data.${def.source}`, label: def.title, locked: true, reason: '作品数据，由系统自动附带',
      text: applyVariables(renderData(def.source, { project, ...ctx, global }), vars),
    }));
  const setup = seriesPromptBlocks(project, kind, global, ctx.shot ? { shot: ctx.shot } : ctx.asset ? { asset: ctx.asset } : undefined);
  return { kind, blocks: [...leadBlocks(kind, project, ctx), ...setup, ...userBlocks, ...skillBlocks, ...dataBlocks] };
}

export function scriptSpec(project: PromptProject, global?: PromptTemplateSet): PromptSpec {
  return buildSpec(project, 'script', {}, global);
}
export function scriptPrompt(project: PromptProject, global?: PromptTemplateSet): string {
  return renderPrompt(scriptSpec(project, global));
}
export const screenplayPrompt = scriptPrompt;

export function extractCharactersSpec(project: PromptProject, global?: PromptTemplateSet): PromptSpec {
  return buildSpec(project, 'extract-characters', {}, global);
}
export function extractScenesSpec(project: PromptProject, global?: PromptTemplateSet): PromptSpec {
  return buildSpec(project, 'extract-scenes', {}, global);
}
export function extractPropsSpec(project: PromptProject, global?: PromptTemplateSet): PromptSpec {
  return buildSpec(project, 'extract-props', {}, global);
}
export function extractCharactersPrompt(project: PromptProject, global?: PromptTemplateSet): string {
  return renderPrompt(extractCharactersSpec(project, global));
}
export function extractScenesPrompt(project: PromptProject, global?: PromptTemplateSet): string {
  return renderPrompt(extractScenesSpec(project, global));
}
export function extractPropsPrompt(project: PromptProject, global?: PromptTemplateSet): string {
  return renderPrompt(extractPropsSpec(project, global));
}

export function directorSpec(project: PromptProject, global?: PromptTemplateSet): PromptSpec {
  return buildSpec(project, 'director', {}, global);
}
export function directorPrompt(project: PromptProject, global?: PromptTemplateSet): string {
  return renderPrompt(directorSpec(project, global));
}

/**
 * 设定图按品类选模板：人物 / 场景 / 道具各用各的提示词，互不混用。
 * 音色不出图，落到人物那一档。
 */
export function imageKindFor(asset: Asset): PromptKindId {
  if (asset.kind === 'scene') return 'image-scene';
  if (asset.kind === 'prop') return 'image-prop';
  return 'image-character';
}

/**
 * 参考图不只是一张附件：挂上去就必须在提示词里说清它代表谁。
 * 参考图来源资产没有图时传 undefined——不能写一句指向不存在的图。
 */
export function imageSpec(project: PromptProject, asset: Asset, global?: PromptTemplateSet, reference?: ReferenceMount): PromptSpec {
  return buildSpec(project, imageKindFor(asset), { asset, ...(reference ? { reference } : {}) }, global);
}
export function imagePrompt(project: PromptProject, asset: Asset, global?: PromptTemplateSet, reference?: ReferenceMount): string {
  return renderPrompt(imageSpec(project, asset, global, reference));
}

export function videoSpec(project: PromptProject, shot: Shot, global?: PromptTemplateSet, attachments?: AttachmentPlan): PromptSpec {
  return buildSpec(project, 'video', { shot, attachments }, global);
}
export function videoPrompt(project: PromptProject, shot: Shot, global?: PromptTemplateSet, attachments?: AttachmentPlan): string {
  return renderPrompt(videoSpec(project, shot, global, attachments));
}
