import type { Asset, Project, PromptTemplateSet, Shot } from '../domain/types';
import { effectiveStyle, type SeriesPromptContext } from './promptScope';
import { styleBlockText } from './promptTemplates';
import type { PromptBlock, PromptKind } from './promptSpec';

export function sceneLayoutFor(project: Pick<Project, 'assets'> & SeriesPromptContext, target: { asset: Asset } | { shot: Shot }) {
  let scene: Asset | undefined;
  if ('asset' in target) {
    scene = target.asset.kind === 'scene' ? target.asset : undefined;
  } else {
    const { shot } = target;
    if (shot.sceneAssetId !== undefined) {
      scene = project.assets.find(asset => asset.kind === 'scene' && asset.id === shot.sceneAssetId && shot.assetIds.includes(asset.id));
      if (!scene) return { hint: '本镜指定的场景已失效，不发送空间布局。' };
    } else {
      const scenes = project.assets.filter(asset => asset.kind === 'scene' && shot.assetIds.includes(asset.id));
      if (scenes.length !== 1) return { hint: scenes.length ? '本镜引用了多个场景，无法确定当前场景，不发送空间布局。' : '本镜未引用场景，不发送空间布局。' };
      scene = scenes[0];
    }
  }
  if (!scene) return {};
  const layout = project.sceneLayouts?.find(item => item.id === scene.sceneLayoutId && item.text.trim());
  return layout ? { layout } : { hint: `「${scene.name}」未关联有效布局，不发送空间布局。` };
}

export function seriesPromptBlocks(project: Pick<Project, 'style' | 'promptConfig' | 'assets'> & SeriesPromptContext, kind: PromptKind | 'chat', global?: PromptTemplateSet, target?: { asset: Asset } | { shot: Shot }): PromptBlock[] {
  const blocks: PromptBlock[] = [];
  const add = (id: string, label: string, text?: string) => {
    if (text?.trim()) blocks.push({ id: `data.series.${id}`, label, locked: true, reason: '系列设定，由系统自动附带', text: `【${label}】\n${text.trim()}` });
  };
  add('drama', '戏种与模式', project.dramaMode);
  if (kind === 'director' || kind === 'video' || kind.startsWith('image-')) {
    add('visual', '全局视觉与光影', [project.style.trim(), styleBlockText(effectiveStyle(project, global))].filter(Boolean).join('\n'));
  }
  if (target && (kind === 'image-scene' || kind === 'video')) {
    const { layout } = sceneLayoutFor(project, target);
    if (layout) add('layout', '全局空间布局', `${layout.name}\n${layout.text}`);
  }
  return blocks;
}
