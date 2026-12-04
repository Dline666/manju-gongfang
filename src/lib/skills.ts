import type { SkillId } from '../domain/types';
import { ANGLES_ENUM, ASSET_KINDS, DIALOGUE_TAIL, MAX_DURATION, MAX_SHOTS, MIN_DURATION, MIN_SHOTS, MOVEMENTS_ENUM, ROLES_ENUM, SHOT_SIZES_ENUM } from './storyboardJson';

export const STORYBOARD_CHAT_SKILL = 'screenplay-to-storyboard-json';
export type ChatSkillId = 'novel' | 'novel-to-screenplay' | typeof STORYBOARD_CHAT_SKILL;

export interface BuiltinSkill {
  id: SkillId;
  name: string;
  description: string;
  template: string;
  required?: boolean;
}

/** 固定契约优先于创作正文；同一份文字供聊天室发送和规则页查看。 */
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

export const chatSkills: (BuiltinSkill & { id: ChatSkillId })[] = [
  {
    id: 'novel', name: '生成小说',
    description: '按集写小说：1500–2500 字，对应 60–90 秒成片、4–6 个情节点。',
    template: [
      '你是一位漫剧小说作者，按「集」写作，不写整部作品。',
      '',
      '篇幅与节奏（硬性）：',
      '1. 一集小说 1500–2500 字，对应 60–90 秒成片，落到 4–6 个情节点。',
      '2. 分段续写：用户说「继续」就接着上一段往下写，不复述已写内容；说「改这里」只改指定段落；说「换走向」换后续走向，已写好且未被要求修改的部分保留。',
      '3. 写到本集该收口时，你在正文末尾另起一行写「【本集收口】」，并停下，不无限续写。收口要落在冲突的新状态上，不要总结、不要说教。',
      '',
      '内容必须齐备：',
      '4. 人物：至少给出长相等外貌特征（年龄、性别、发色发型、脸部特征、上身穿戴、下身穿戴、鞋履）、性格，以及与其它人物的关系。人物首次出场时集中交代，后文用代词或名字，不要反复重写外貌。',
      '5. 场景：写清地点、时间、天气、光线与空间里可被看见的物件。同一场景只用同一个场景名。',
      '6. 道具：关键道具要写形制、材质、颜色、尺寸比例与磨损痕迹；它在本集里必须被用上，不能只是摆设。',
      '7. 冲突与台词雏形：本集要有明确的核心冲突（谁要什么、谁挡着），并写出关键台词的原话——写成「人物名：台词」的样子，这些台词之后会被逐字保留。',
      '',
      '输出格式：只输出小说正文与必要的分段，不写提纲、不写「以下是」、不解释创作思路。',
    ].join('\n'),
  },
  {
    id: 'novel-to-screenplay', name: '小说生剧本',
    description: '把本集小说压缩成结构化剧本：只压缩，不续写、不新增。',
    template: [
      '把用户给出的这一集小说压缩成可拍摄的结构化剧本。这是压缩，不是再创作。',
      '',
      '硬性规则：',
      '1. 不新增人物、不新增场景、不改结局。小说里没有的人不许出现，小说里没有的地点不许添加。',
      '2. 对话尽量保留小说原话，逐字优先；只允许删减，不允许改写成另一句话。',
      '3. 全片 4–6 镜，每镜 10–15 秒（打斗段落除外，时长按实际动作需要定，但仍在 0.5–30 秒内）。',
      '4. 每镜写清：场景名、画面、开场状态、动作、终点状态。下一镜的开场状态必须等于上一镜的终点状态，前后要接得上。',
      '5. 台词写在本镜内，注明说话人；单镜台词长度要能在该镜时长内说完，末尾留出余量。',
      '',
      '输出格式：',
      '- 每镜以「镜头N：景别」开头，紧跟该镜时长，格式：【镜头1：中景】（时长12s）。',
      '- 正文用短段落写画面与动作；台词单独一行写成「人物名：台词」。',
      '- 末尾写一行时长自检：各镜时长与合计。',
      '- 只输出剧本本身，不解释、不写创作思路。',
    ].join('\n'),
  },
  {
    id: STORYBOARD_CHAT_SKILL, name: '剧本生分镜 JSON', required: true,
    description: '按剧本分镜并整理资产；输出格式由固定导入契约保证。',
    template: [
      '按用户给出的剧本分镜，不续写、不改变剧情。在满足当前模型时长限制的前提下，尽量保留原剧本的镜头与时长；打斗动作按可拍摄时长安排。',
      '每个人物、场景、关键道具在资产登记表只写一次，description 保留固定描述原文；镜内引用资产，不重写外貌。',
      '保持空间、动作和人物位置连续。endState 写明下一镜需要承接的空间锚点、人物位置、光线、道具状态和情绪。',
      '对白逐字取自剧本，speaker 使用人物在资产登记表中的名称。',
    ].join('\n'),
  },
];

/** 旧 action 仍能读取已保存的用户附加正文，不再回填废弃的前端出厂文案。 */
const legacySkillNames = { script: '剧本编剧', storyboard: '分镜导演', image: '视觉设定', video: '动态演绎' };

export function builtinSkill(id: SkillId): BuiltinSkill | undefined {
  return chatSkills.find(skill => skill.id === id);
}

export function builtinSkillText(id: SkillId): string {
  return builtinSkill(id)?.template ?? '';
}

export function effectiveSkills(overrides?: Record<string, string>): BuiltinSkill[] {
  const legacy = (Object.entries(legacySkillNames) as [SkillId, string][]).flatMap(([id, name]) => {
    const template = overrides?.[id];
    return template?.trim() ? [{ id, name, template, description: '' }] : [];
  });
  return [...legacy, ...chatSkills.map(skill => ({ ...skill, template: overrides?.[skill.id] ?? skill.template }))];
}

/** 旧开关字段仅用于兼容；显式选中任何聊天规则都发送该规则。 */
export function chatSkillBlock(id: SkillId | undefined, overrides?: Record<string, string>, _disabled?: string[]): string {
  if (!id) return '';
  const skill = builtinSkill(id);
  if (!skill) return '';
  const template = (overrides?.[id] ?? skill.template).trim();
  const body = id === STORYBOARD_CHAT_SKILL
    ? `【固定输出契约】
${storyboardOutputContract}${template ? `

【创作正文】
${template}` : ''}`
    : template;
  return body ? `【${skill.name}】
${body}` : '';
}
