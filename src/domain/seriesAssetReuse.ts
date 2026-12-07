import { shotAssetIds } from './assetUsage';
import { sortedEpisodes, type Episode, type Series } from './series';
import { uid, type Asset, type AssetKind, type Shot } from './types';
import { referenceAssetFor } from '../features/episode/assetForms';

export const assetMatchKey = (asset: Pick<Asset, 'kind' | 'name'>) => JSON.stringify([asset.kind, asset.name.trim()]);
export const NEW_ASSET = 'new';

interface Source {
  episode: Episode;
  asset: Asset;
}

export interface AssetCandidate extends Source {
  key: string;
  version: string;
  voice?: Asset;
}

function voiceFor({ episode, asset }: Source) {
  return asset.kind === 'character' && asset.voiceAssetId
    ? episode.assets.find(item => item.kind === 'voice' && item.id === asset.voiceAssetId)
    : undefined;
}

function settings(asset: Asset) {
  return [assetMatchKey(asset), asset.description, asset.lock, asset.imageId, asset.voiceId, asset.speed,
    asset.locked, asset.sceneLayoutId, asset.aliases];
}

function versionOf(source: Source) {
  const voice = voiceFor(source);
  const reference = referenceAssetFor(source.asset, source.episode.assets);
  return JSON.stringify([settings(source.asset), voice && settings(voice), reference && settings(reference)]);
}

export function assetCandidate(episode: Episode, asset: Asset): AssetCandidate {
  const source = { episode, asset };
  const version = versionOf(source);
  return { ...source, version, voice: voiceFor(source), key: JSON.stringify([episode.id, asset.id, version]) };
}

export function seriesAssetCandidates(series: Series, episodeId: string): AssetCandidate[] {
  return sortedEpisodes(series).filter(episode => episode.id !== episodeId && episode.assets.length)
    .flatMap(episode => episode.assets.map(asset => assetCandidate(episode, asset)));
}

function sameOrigin(asset: Asset, source: AssetCandidate) {
  return asset.seriesSource?.episodeId === source.episode.id && asset.seriesSource.assetId === source.asset.id
    && asset.seriesSource.version === source.version;
}

interface Assignment {
  id: string;
  source?: Source;
  name?: string;
  asset: Asset;
}

function assign(asset: Asset, id = asset.id, source?: Source, name?: string): Assignment {
  return { asset, id, source, name };
}

function materialize(series: Series, episode: Episode, assignments: Assignment[], allocate: (preferred?: string) => string, keepLocal = false) {
  const layouts = new Set(series.sceneLayouts?.map(layout => layout.id));
  const sourceIds = new Map<string, string[]>();
  const sourceKey = ({ episode, asset }: Source) => JSON.stringify([episode.id, asset.id]);
  for (const { id, source } of assignments) if (source) {
    const key = sourceKey(source);
    const ids = sourceIds.get(key) ?? [];
    ids.push(id);
    sourceIds.set(key, ids);
  }
  const missingReferences: string[] = [];
  const additions: Assignment[] = [];
  const assets = assignments.map(({ id, asset, source, name }) => {
    if (!source) return asset;
    const external = source.episode.id !== episode.id;
    if (!external && keepLocal) return asset;
    const voice = voiceFor(source);
    let voiceAssetId: string | undefined;
    if (voice) {
      const dependency = { episode: source.episode, asset: voice };
      const key = sourceKey(dependency);
      if (!sourceIds.has(key)) {
        const existing = [...assignments, ...additions].find(item => item.asset.kind === 'voice'
          && JSON.stringify(settings(item.asset)) === JSON.stringify(settings(voice)));
        if (existing) sourceIds.set(key, [existing.id]);
        else {
          const newId = allocate(external ? undefined : voice.id);
          sourceIds.set(key, [newId]);
          additions.push(assign(voice, newId, dependency));
        }
      }
      voiceAssetId = sourceIds.get(key)?.[0];
    }
    const originalReference = referenceAssetFor(source.asset, source.episode.assets);
    let referenceAssetId = asset.referenceAssetId;
    if (originalReference) {
      const candidate = assetCandidate(source.episode, originalReference);
      const direct = sourceIds.get(sourceKey(candidate)) ?? [];
      const equivalent = assignments.filter(item => sameOrigin(item.asset, candidate)
        && item.source?.episode.id === episode.id && versionOf(item.source) === candidate.version);
      referenceAssetId = direct.length === 1 ? direct[0] : !direct.length && equivalent.length === 1 ? equivalent[0].id : '';
      if (!referenceAssetId || referenceAssetId === id) { referenceAssetId = ''; missingReferences.push(name ?? asset.name); }
    } else if (external || referenceAssetId) {
      if (referenceAssetId) missingReferences.push(name ?? asset.name);
      referenceAssetId = '';
    }
    return {
      ...asset, id, name: name ?? asset.name, voiceAssetId, referenceAssetId,
      sceneLayoutId: asset.sceneLayoutId && layouts.has(asset.sceneLayoutId) ? asset.sceneLayoutId : undefined,
      ...(external ? { seriesSource: originOf(source) } : {}),
    };
  });
  for (const { asset, id, source } of additions) assets.push({ ...asset, id, seriesSource: source && source.episode.id !== episode.id ? originOf(source) : asset.seriesSource });
  return { assets, missingReferences };
}

function originOf(source: Source): NonNullable<Asset['seriesSource']> {
  return { episodeId: source.episode.id, episodeNumber: source.episode.number, episodeTitle: source.episode.title,
    assetId: source.asset.id, version: versionOf(source) };
}

function allocateIds(ids: Iterable<string>) {
  const used = new Set(ids);
  return (preferred?: string) => {
    let id = preferred ?? uid();
    while (used.has(id)) id = uid();
    used.add(id);
    return id;
  };
}

export function planManualAssetImport(series: Series, episode: Episode, selected: AssetCandidate[]) {
  const allocate = allocateIds(episode.assets.map(asset => asset.id));
  const updates = new Map<string, AssetCandidate>();
  const additions: Assignment[] = [];
  const ambiguous: string[] = [];
  const seen = new Set<string>();
  for (const candidate of selected) {
    const key = assetMatchKey(candidate.asset);
    if (seen.has(key)) continue;
    seen.add(key);
    const existing = episode.assets.filter(asset => assetMatchKey(asset) === key);
    if (existing.some(asset => sameOrigin(asset, candidate))) continue;
    if (existing.length > 1) { ambiguous.push(candidate.asset.name); continue; }
    if (existing.length === 1) updates.set(existing[0].id, candidate);
    else additions.push(assign(candidate.asset, allocate(), candidate));
  }
  const assignments = episode.assets.map(asset => {
    const source = updates.get(asset.id);
    return source ? assign(source.asset, asset.id, source) : assign(asset, asset.id, { episode, asset });
  });
  const { assets, missingReferences } = materialize(series, episode, assignments.concat(additions), allocate, true);
  const affected = new Set(updates.keys());
  for (const asset of episode.assets) if (asset.voiceAssetId && updates.has(asset.voiceAssetId)) affected.add(asset.id);
  return {
    assets, added: additions.length, replaced: [...updates.values()].map(item => item.asset.name), ambiguous,
    missingReferences,
    shotIds: episode.shots.filter(shot => [...shotAssetIds(shot)].some(id => affected.has(id))).map(shot => shot.id),
  };
}

export interface StoryboardAssetMatch {
  asset: Asset;
  status: 'local' | 'reuse' | 'choose' | 'new';
  candidates: AssetCandidate[];
  selected?: AssetCandidate;
}

export function planStoryboardAssetImport(series: Series, episode: Episode, input: { assets: Asset[]; shots: Shot[]; filledAssets: string[] }, choices: ReadonlyMap<string, string>) {
  const library = seriesAssetCandidates(series, episode.id);
  const inputNames = new Map<string, number>();
  for (const asset of input.assets) {
    const key = assetMatchKey(asset);
    inputNames.set(key, (inputNames.get(key) ?? 0) + 1);
  }
  const inferred = new Set(input.filledAssets);
  const usedLocal = new Set<string>();
  const matches: StoryboardAssetMatch[] = input.assets.map(asset => {
    const key = assetMatchKey(asset);
    const local = episode.assets.filter(item => assetMatchKey(item) === key).map(item => assetCandidate(episode, item));
    const guessed = inferred.has(asset.id);
    const duplicate = (inputNames.get(key) ?? 0) > 1;
    const candidates = guessed
      ? [...local, ...distinctVersions(library.filter(item => item.asset.kind === asset.kind))]
      : local.length ? local : distinctVersions(library.filter(item => assetMatchKey(item.asset) === key));
    const choice = choices.get(asset.id);
    const preferred = guessed || duplicate ? undefined : candidates.length === 1 ? candidates[0]
      : local.find(item => item.asset.id === asset.id);
    const selected = choice ? candidates.find(item => item.key === choice) : preferred;
    if (selected?.episode.id === episode.id) usedLocal.add(selected.asset.id);
    const status = selected ? selected.episode.id === episode.id ? 'local' : 'reuse'
      : choice === NEW_ASSET || !candidates.length ? 'new' : 'choose';
    return { asset, status, candidates, selected };
  });

  const allocate = allocateIds(input.assets.map(asset => asset.id));
  const assignments = matches.map(({ asset, selected }) => selected
    ? assign(selected.asset, asset.id, selected, selected.asset.name.trim()) : assign(asset));
  const retained = new Set(usedLocal);
  function retain(asset: Asset) {
    if (retained.has(asset.id)) return;
    retained.add(asset.id);
    assignments.push(assign(asset, allocate(asset.id), { episode, asset }));
    retainDependencies(asset);
  }
  function retainDependencies(asset: Asset) {
    const voice = voiceFor({ episode, asset });
    const reference = referenceAssetFor(asset, episode.assets);
    if (voice) retain(voice);
    if (reference) retain(reference);
  }
  for (const asset of episode.assets) if (asset.seriesSource && !inputNames.has(assetMatchKey(asset))) retain(asset);
  for (const { selected } of matches) if (selected?.episode.id === episode.id) retainDependencies(selected.asset);
  const result = materialize(series, episode, assignments, allocate);
  const removed = episode.assets.filter(asset => !retained.has(asset.id));
  const inputCharacters = input.assets.filter(asset => asset.kind === 'character');
  const ambiguousSpeakers = new Set<number>();
  const shots = input.shots.map(shot => ({ ...shot, dialogues: shot.dialogues.map(line => {
    if (!line.speaker?.trim()) return line;
    const name = line.speaker.trim();
    const characters = inputCharacters.filter(asset => asset.name.trim() === name);
    const inShot = characters.filter(asset => shot.assetIds.includes(asset.id));
    const candidates = inShot.length ? inShot : characters;
    if (candidates.length > 1) ambiguousSpeakers.add(shot.number);
    return { ...line, speakerId: candidates.length === 1 ? candidates[0].id : candidates.length > 1 ? '' : line.speakerId };
  }) }));
  return { ...result, shots, matches, removed, ambiguousSpeakers: [...ambiguousSpeakers] };
}

function distinctVersions(candidates: AssetCandidate[]) {
  const versions = new Set<string>();
  return candidates.filter(({ version }) => {
    if (versions.has(version)) return false;
    versions.add(version);
    return true;
  });
}

export const assetKindNames: Record<AssetKind, string> = { character: '角色', scene: '场景', prop: '道具', voice: '音色' };
