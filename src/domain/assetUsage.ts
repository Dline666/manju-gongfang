import type { Shot } from './types';

/** 镜头使用的资产也包括单独挂的参考图、首尾帧及台词说话人。 */
export function shotAssetIds(shot: Shot) {
  return new Set([...shot.assetIds, ...shot.references.map(ref => ref.assetId), ...shot.dialogues.map(line => line.speakerId)]);
}
