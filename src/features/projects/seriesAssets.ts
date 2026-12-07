import { shotAssetIds } from '../../domain/assetUsage';
import { sortedEpisodes, type Series } from '../../domain/series';
import type { Asset } from '../../domain/types';
import { splitFormName } from '../episode/assetForms';

interface AssetVersion {
  episodeId: string;
  episodeNumber: number;
  episodeTitle: string;
  asset: Asset;
  shotNumbers: number[];
}

export function collectSeriesAssets(series: Series) {
  const groups = new Map<string, AssetVersion[]>();
  for (const episode of sortedEpisodes(series)) {
    const usage = new Map<string, Set<number>>();
    for (const shot of episode.shots) {
      for (const id of shotAssetIds(shot)) {
        const numbers = usage.get(id) ?? new Set<number>();
        numbers.add(shot.number);
        usage.set(id, numbers);
      }
    }
    for (const asset of episode.assets) {
      // 导入 ID 只在集内保证唯一。不同名的同 ID 不能被展示为同一素材。
      const key = JSON.stringify([asset.kind, asset.id, asset.name.trim()]);
      const versions = groups.get(key) ?? [];
      versions.push({
        episodeId: episode.id, episodeNumber: episode.number, episodeTitle: episode.title, asset,
        shotNumbers: [...(usage.get(asset.id) ?? [])].sort((a, b) => a - b),
      });
      groups.set(key, versions);
    }
  }
  return [...groups].map(([key, versions]) => summarizeVersions(key, versions));
}

function summarizeVersions(key: string, versions: AssetVersion[]) {
  const cover = versions.find(version => version.asset.imageId) ?? versions[0];
  return {
    key, name: cover.asset.name, kind: cover.asset.kind, versions, cover,
    imageVersionCount: new Set(versions.flatMap(({ asset }) => asset.imageId ? [asset.imageId] : [])).size,
  };
}

export type SeriesAsset = ReturnType<typeof collectSeriesAssets>[number];

type GalleryForm = SeriesAsset & { label: string };
export type GalleryAsset = { key: string; name: string; kind: Asset['kind']; forms: GalleryForm[] };

/** 只改变图库的分组。各形态下仍保留原始资产、来源集和镜头。 */
export function groupSeriesAssets(assets: SeriesAsset[]): GalleryAsset[] {
  const families = new Set(assets.flatMap(asset => {
    const { base, form } = splitFormName(asset.name);
    return asset.kind === 'character' && base && form ? [base] : [];
  }));
  const groups = new Map<string, GalleryAsset>();
  for (const asset of assets) {
    const { base, form } = splitFormName(asset.name);
    if (asset.kind !== 'character' || !families.has(base)) {
      groups.set(asset.key, { key: asset.key, name: asset.name, kind: asset.kind, forms: [{ ...asset, label: asset.name }] });
      continue;
    }
    const key = `character-forms:${base}`;
    const group: GalleryAsset = groups.get(key) ?? { key, name: base, kind: asset.kind, forms: [] };
    groups.set(key, group);
    const current = group.forms.find(item => item.key === form);
    if (current) current.versions.push(...asset.versions);
    else {
      const entry = { ...asset, key: form, label: form || '基础形态', versions: [...asset.versions] };
      if (form) group.forms.push(entry);
      else group.forms.unshift(entry);
    }
  }
  return [...groups.values()].map(group => ({
    ...group,
    forms: group.forms.map(({ key, label, versions }) => ({
      ...summarizeVersions(key, [...versions].sort((a, b) => a.episodeNumber - b.episodeNumber)), label,
    })),
  }));
}

export function seriesAssetsRoute(seriesId: string) {
  return `assets/${encodeURIComponent(seriesId)}`;
}

export function defaultAssetSeries(series: Series[], activeSeriesId: string | null) {
  return series.find(item => item.id === activeSeriesId)
    ?? [...series].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}
