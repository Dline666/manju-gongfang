export const STORYBOARD_CHAT_SKILL = 'screenplay-to-storyboard-json';

export const SHOT_SIZES_ENUM = ['远景', '全景', '中景', '近景', '特写'] as const;
export const MOVEMENTS_ENUM = ['固定', '推', '拉', '摇', '移', '跟', '升降', '环绕'] as const;
export const ANGLES_ENUM = ['平视', '俯视', '仰视'] as const;
export const ROLES_ENUM = ['subject', 'background', 'prop'] as const;
export const ASSET_KINDS = ['character', 'scene', 'prop'] as const;

export const MIN_DURATION = 0.5;
export const MAX_DURATION = 30;
export const MIN_SHOTS = 4;
export const MAX_SHOTS = 6;
export const DIALOGUE_TAIL = 0.3;

/** 规则页展示与后端发送共用的固定契约。 */
export const storyboardOutputContract = [
  '只输出分镜 JSON 本体，不加 Markdown 围栏、注释或前后解释，不使用中文全角引号。下列字段名和层级不得改动。',
  '',
  '返回结构（字段名与层级必须逐字一致）：',
  '{',
  '  "title": "本集标题",',
  '  "assets": [{ "assetId": "char-linwan", "kind": "character", "name": "林晚", "description": "固定描述原文，之后逐字复用" }],',
  '  "shots": [{',
  '    "number": 1, "title": "分镜标题", "scene": "场景名", "sceneId": "scene-office",',
  '    "visual": "画面描述", "duration": 12,',
  '    "shotSize": "中景", "movement": "固定", "angle": "平视",',
  '    "start": "开场状态", "action": "动作", "end": "终点状态",',
  '    "assets": [{ "assetId": "char-linwan", "role": "subject" }],',
  '    "dialogues": [{ "speaker": "林晚", "text": "台词", "emotion": "平静" }],',
  '    "endState": { "space": "空间锚点", "positions": "人物位置", "light": "光线", "props": "道具状态", "emotion": "情绪" }',
  '  }]',
  '}',
  '',
  '枚举（只能用这些词）：',
  `- shotSize：${SHOT_SIZES_ENUM.join(' / ')}`,
  `- movement：${MOVEMENTS_ENUM.join(' / ')}`,
  `- angle：${ANGLES_ENUM.join(' / ')}`,
  `- role：${ROLES_ENUM.join(' / ')}`,
  `- kind：${ASSET_KINDS.join(' / ')}`,
  '',
  `shots 必须有 ${MIN_SHOTS}–${MAX_SHOTS} 镜，number 从 1 连续编号，不跳号不重号。`,
  `导入接受 ${MIN_DURATION}–${MAX_DURATION} 秒的数字；生成按当前视频模型的整数时长范围。下一镜的 start 必须等于上一镜的 end。`,
  `每条对白要有 speaker 和 text，台词必须在本镜结束前至少 ${DIALOGUE_TAIL} 秒说完。`,
  '顶层 assets 按 assetId 去重；每镜的 assets 只引用已登记的 assetId 与 role，sceneId 指向登记的场景。',
].join('\n');

export function chatPromptLength(prompt: string, skill?: string): number {
  return prompt.length + (skill === STORYBOARD_CHAT_SKILL ? storyboardOutputContract.length : 0);
}
