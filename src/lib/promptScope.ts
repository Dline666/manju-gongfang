// 提示词模板的作用域解析：全局模板是默认，作品可以覆盖其中某一步。
// 规则只有一条：作品覆盖层里「键存在」就归作品管（块可以是空的），
// 没有的键跟随全局模板，两边都没有就是空（只剩系统自动附带的作品数据）。
import type { PromptBlockPlan, PromptConfigV3, PromptKindId, PromptTemplateSet, Project, StyleSpec } from '../domain/types';

/** 只要求「能提供提示词覆盖层」：旧的作品与新的系列都满足。 */
export type PromptOwner = { promptConfig?: Project['promptConfig'] };

/** 作品（现在可以是系列）自己的覆盖层（只有 v3 才有覆盖层）。 */
export function overridesOf(owner: PromptOwner): PromptTemplateSet | undefined {
  const config = owner.promptConfig;
  return config?.v === 3 ? config.overrides : undefined;
}

/**
 * 旧存档里保存过的数据块不再属于模板：把它从模板里剔除，
 * 但用户当年写在数据块里的补充说明保留成普通块，一个字都不丢。
 */
export function visibleBlocks(blocks: PromptBlockPlan[]): PromptBlockPlan[] {
  return blocks.flatMap(block => {
    if (!block.source) return [block];
    const text = (block.text || '').trim();
    if (!text) return [];
    const { source, ...rest } = block;
    return [{ ...rest, id: `legacy.${source}` }];
  });
}

/** 本作品在这一步是不是自己管的。 */
export function ownsKind(project: PromptOwner, kind: PromptKindId): boolean {
  return overridesOf(project)?.templates?.[kind] !== undefined;
}

/** 本作品的风格是不是自己管的。 */
export function ownsStyle(project: PromptOwner): boolean {
  const overrides = overridesOf(project);
  return !!overrides && 'style' in overrides;
}

/** 生效的块计划：作品覆盖优先，其次全局，最后空。 */
export function effectivePlan(project: PromptOwner, kind: PromptKindId, global?: PromptTemplateSet): PromptBlockPlan[] {
  const own = overridesOf(project)?.templates?.[kind];
  if (own) return visibleBlocks(own.blocks ?? []);
  const shared = global?.templates?.[kind];
  if (shared) return visibleBlocks(shared.blocks ?? []);
  return [];
}

/** 生效的风格：作品覆盖优先，其次全局，最后空（系统不预置任何画风文案）。 */
export function effectiveStyle(project: PromptOwner, global?: PromptTemplateSet): StyleSpec {
  const overrides = overridesOf(project);
  if (overrides && 'style' in overrides) return overrides.style ?? {};
  if (global?.style) return global.style;
  return {};
}

/**
 * 这一步生效的 Skill id。
 * 规则跟块计划一样：作品覆盖层里有这一步就归作品管（选没选 Skill 都算作品的意思），
 * 没有的键跟随全局模板，两边都没选就没有 Skill。
 */
export function effectiveSkillId(project: PromptOwner, kind: PromptKindId, global?: PromptTemplateSet): string | undefined {
  const own = overridesOf(project)?.templates?.[kind];
  if (own) return own.skill;
  const shared = global?.templates?.[kind];
  if (shared) return shared.skill;
  return undefined;
}

/** 整份生效的模板：作品覆盖的 kind 盖住全局，其余沿用全局。 */
export function effectiveTemplateSet(project: PromptOwner, global?: PromptTemplateSet): PromptTemplateSet {
  const overrides = overridesOf(project);
  return {
    style: effectiveStyle(project, global),
    templates: { ...(global?.templates ?? {}), ...(overrides?.templates ?? {}) },
  };
}

/**
 * 分镜页拿到的是「集」，但模板覆盖与风格是「系列」级设置。
 * 集上没有覆盖时不能就这么空着——否则在系列里设的风格和模板，到这一页等于没设，
 * 用户在设置里改完回头看不见任何变化。
 * 集自己的覆盖仍然优先（将来若开放集级覆盖，这条语义不用改）。
 */
export function withSeriesSetup<T extends PromptOwner & { style: string }>(episode: T, series: PromptOwner & { style?: string }): T {
  const shared = overridesOf(series);
  const own = overridesOf(episode);
  const oneLine = (series.style ?? '').trim();
  if (!shared && !oneLine) return episode;
  const overrides: PromptTemplateSet = {
    ...(shared?.templates || own?.templates ? { templates: { ...(shared?.templates ?? {}), ...(own?.templates ?? {}) } } : {}),
    // 风格整块替换，不做字段级合并：半套系列风格混半套全局字段，出来的画风两边都不像。
    ...(own && 'style' in own ? { style: own.style } : shared && 'style' in shared ? { style: shared.style } : {}),
    ...(shared?.skills ? { skills: shared.skills } : {}),
    ...(shared?.builtinSkills ? { builtinSkills: shared.builtinSkills } : {}),
  };
  return { ...episode, style: oneLine || episode.style, promptConfig: { v: 3, overrides } };
}
