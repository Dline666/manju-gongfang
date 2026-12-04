import { shotAssetIds } from '../../domain/assetUsage';
import { sortedEpisodes, type Series } from '../../domain/series';
import type { Asset } from '../../domain/types';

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
  return [...groups].map(([key, versions]) => {
    const cover = versions.find(version => version.asset.imageId) ?? versions[0];
    return {
      key, name: cover.asset.name, kind: cover.asset.kind, versions, cover,
      imageVersionCount: new Set(versions.flatMap(({ asset }) => asset.imageId ? [asset.imageId] : [])).size,
    };
  });
}

export type SeriesAsset = ReturnType<typeof collectSeriesAssets>[number];

export function seriesAssetsRoute(seriesId: string) {
  return `assets/${encodeURIComponent(seriesId)}`;
}

export function defaultAssetSeries(series: Series[], activeSeriesId: string | null) {
  return series.find(item => item.id === activeSeriesId)
    ?? [...series].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}
