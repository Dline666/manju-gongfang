// 内置风格库：出厂常量，不随存档走。
// 为什么写死在代码里：这是「风格设定」的起点，用户点一下就有一份能直接用的五字段，
// 不必从空白开始想词。用户可以改、可以收藏、可以导出，但出厂这份永远干净——
// 改了的东西进自定义，不回写这里。
import type { StyleSpec } from '../domain/types';

/** 形式：先区分真人还是动画，再细分动画的渲染方式。 */
export const STYLE_FORMS = ['真人', '动漫', '2D动漫', '3D动漫', '其他'] as const;
export const STYLE_GENRES = ['现代都市', '青春校园', '玄幻修仙', '家族商战', '民国年代', '西方奇幻'] as const;
export const STYLE_ERAS = ['架空江湖', '灵异电影', '年代'] as const;

export type StyleForm = typeof STYLE_FORMS[number];
export type StyleGenre = typeof STYLE_GENRES[number];
export type StyleEra = typeof STYLE_ERAS[number];

export interface LibraryStyle {
  id: string;
  name: string;
  subtitle: string;
  form: StyleForm;
  genre?: StyleGenre;
  era?: StyleEra;
  /** 预留的额外分类；内置种子不带，有值时才会多出一排筛选。 */
  other?: string;
  /** 五个风格字段齐全，禁写清单可选。 */
  style: Required<Pick<StyleSpec, 'medium' | 'line' | 'palette' | 'face' | 'light'>> & { forbidden: string[] };
}

export const BUILTIN_STYLES: LibraryStyle[] = [
  {
    id: 'eastern-ink', name: '东方玄幻水墨风', subtitle: '冷灰水墨打底，金色灵光点睛',
    form: '动漫', genre: '玄幻修仙', era: '架空江湖',
    style: {
      medium: '宣纸水墨质感，墨色分浓淡五层，边缘自然洇散',
      line: '毛笔中锋勾勒轮廓，随动作轻重变化，转折处顿笔',
      palette: '冷灰与墨黑为主，高光处用暖金 #c9a227 提亮',
      face: '五官以三笔画成，眉眼用浓墨收边，留白表现颧骨与下颌',
      light: '大面积留白充当光源，角色侧后方一道金色边缘光',
      forbidden: ['写实毛孔与皮肤纹理', '高饱和荧光色', '3D 塑料反光'],
    },
  },
  {
    id: 'jp-fresh', name: '清新日系动画', subtitle: '柔和色彩与自然光',
    form: '2D动漫', genre: '青春校园',
    style: {
      medium: '数字赛璐璐上色，底层保留轻微水彩肌理',
      line: '细而干净的等宽线条，外轮廓不断线，内部结构线省略',
      palette: '低饱和粉蓝与米白，阴影用蓝紫而不是灰',
      face: '大眼睛双层高光，睫毛三根一组，脸颊横向扫一层腮红',
      light: '窗光从侧上 45 度进入，地面有柔和的块状光斑',
      forbidden: ['浓重黑色描边', '极端明暗对比', '写实皮肤高光'],
    },
  },
  {
    id: 'cinema-real', name: '电影写实风', subtitle: '克制配色与戏剧光影',
    form: '真人', genre: '现代都市',
    style: {
      medium: '35mm 胶片颗粒，暗部带轻微青绿偏色',
      line: '不描边，用边缘光与浅景深分离主体和背景',
      palette: '低饱和青橙互补，肤色偏暖，环境压成冷灰',
      face: '皮肤保留毛孔与细微瑕疵，颧骨和鼻梁有自然高光，不做磨皮',
      light: '单侧硬光塑形，背景压暗，眼神光小而明确',
      forbidden: ['漫画描边', '塑料质感皮肤', '死黑配死白的大反差'],
    },
  },
  {
    id: 'urban-neon', name: '都市霓虹', subtitle: '湿夜街头的彩色反光',
    form: '真人', genre: '现代都市',
    style: {
      medium: '数字摄影质感，轻微色差与镜头眩光',
      line: '无描边，靠霓虹色块勾出轮廓',
      palette: '洋红与电子蓝对撞，中间调压成深靛',
      face: '肤色被环境色透染，高光偏冷，眼球里有霓虹反射',
      light: '多光源霓虹，湿地面把光拉成竖向长条',
      forbidden: ['日光均匀布光', '整体暖黄色调', '干净背景墙'],
    },
  },
  {
    id: 'campus-film', name: '胶片校园', subtitle: '夏日午后逆光的少年感',
    form: '真人', genre: '青春校园',
    style: {
      medium: '柯达胶片色彩，高光轻微溢出',
      line: '无描边，用景深虚化分隔前后景',
      palette: '暖黄与叶绿，阴影里带一点品红',
      face: '皮肤通透，鼻尖与耳廓在逆光下透一点红',
      light: '午后窗光逆光，发丝边缘过曝成金色',
      forbidden: ['冷蓝调', '硬阴影', '大块纯黑'],
    },
  },
  {
    id: 'shonen-cell', name: '少年热血赛璐璐', subtitle: '高对比动作张力',
    form: '2D动漫', genre: '玄幻修仙',
    style: {
      medium: '传统赛璐璐分层上色，色块边界分明',
      line: '粗黑动态线，速度线沿动作方向拉长',
      palette: '朱红与深蓝对撞，高光用纯白',
      face: '眉骨压低，眼睛用锐角造型，战斗时加浅色裂痕',
      light: '硬光正面打亮，背景用放射状高光强调冲击',
      forbidden: ['柔光滤镜', '低对比灰调', 'Q 版比例'],
    },
  },
  {
    id: 'xianxia-3d', name: '仙侠国风三维', subtitle: '写实材质加飘逸衣袂',
    form: '3D动漫', genre: '玄幻修仙', era: '架空江湖',
    style: {
      medium: '次世代 PBR 渲染，织物与玉石各有独立的材质响应',
      line: '不描边，靠布料褶皱与边缘光读轮廓',
      palette: '青白与黛蓝，灵气用青金渐变',
      face: '面部次表面散射，皮肤薄处透红，眉眼细长',
      light: '体积光穿透云雾，人物顶部有清晰的轮廓光',
      forbidden: ['卡通描边', '塑料感硬高光', '平涂上色'],
    },
  },
  {
    id: 'republic-ink', name: '民国旧影', subtitle: '褪色照片与暖褐调',
    form: '真人', genre: '民国年代', era: '年代',
    style: {
      medium: '银盐老照片质感，四角轻微暗角与划痕',
      line: '无描边，用明暗块面交代结构',
      palette: '暖褐与灰绿，红色只出现在口脂和灯笼上',
      face: '皮肤保留颗粒，眼窝有柔和阴影，唇色偏暗',
      light: '顶部柔光加侧向窗光，面部明暗过渡宽而缓',
      forbidden: ['高饱和色', '现代冷白光', '锐利的数码质感'],
    },
  },
  {
    id: 'western-3d', name: '西方奇幻三维', subtitle: '厚重材质与体积光',
    form: '3D动漫', genre: '西方奇幻',
    style: {
      medium: '电影级 PBR 渲染，金属与皮革纹理清晰',
      line: '无描边，用景深与雾化分层',
      palette: '石板灰与苔绿，魔法辉光用青紫',
      face: '写实比例，皮肤带细小瑕疵，胡须与发丝独立建模',
      light: '火把暖光与月光冷光同时存在，界线处冷暖交接',
      forbidden: ['日式大眼', '平涂色块', '粉彩色调'],
    },
  },
  {
    id: 'family-noir', name: '家族商战冷调', subtitle: '会议室里的权力阴影',
    form: '真人', genre: '家族商战',
    style: {
      medium: '数字电影质感，暗部通透不死黑',
      line: '无描边，用低角度构图和门框切割画面',
      palette: '石墨灰打底，暗酒红与香槟金只做点缀',
      face: '面部半侧进阴影，眼下有轻微疲态',
      light: '顶光压出眼窝阴影，背后百叶窗投条状光',
      forbidden: ['明亮均匀布光', '暖色滤镜', '卡通比例'],
    },
  },
  {
    id: 'ghost-film', name: '灵异惊悚', subtitle: '低照度与冷绿氛围',
    form: '真人', genre: '现代都市', era: '灵异电影',
    style: {
      medium: '高感光度数字拍摄，允许明显噪点',
      line: '无描边，边缘轻微发虚',
      palette: '冷绿与灰蓝，唯一的暖色是人物手里的光源',
      face: '半张脸留在暗部，眼白略亮，皮肤几乎没有血色',
      light: '单一实用光源手持，光斑随动作晃动，环境近乎全暗',
      forbidden: ['明亮日光', '饱和暖色', '全脸均匀打光'],
    },
  },
  {
    id: 'toon-chibi', name: '轻喜剧卡通', subtitle: '圆润造型配高饱和配色',
    form: '动漫', genre: '青春校园',
    style: {
      medium: '平涂加粗描边，阴影只压一层',
      line: '统一粗细的圆头描边，转折圆润',
      palette: '高饱和糖果色，主色不超过三种',
      face: '圆脸大眼，表情夸张，两团圆形腮红',
      light: '没有明确光源，色块自带提亮，阴影统一压一层',
      forbidden: ['写实皮肤', '复杂材质', '电影级灰调'],
    },
  },
  {
    id: 'urban-3d', name: '都市三维动画', subtitle: '干净的现代材质',
    form: '3D动漫', genre: '现代都市',
    style: {
      medium: '卡通渲染加环境光遮蔽，材质做简化处理',
      line: '细描边勾住外轮廓，内部不画线',
      palette: '米白、雾蓝与珊瑚橙，整体明度偏高',
      face: '大眼小鼻，皮肤光滑无毛孔，表情柔和',
      light: '柔和的全局光，地面有清晰的接触阴影',
      forbidden: ['胶片颗粒', '写实毛孔', '低饱和灰调'],
    },
  },
  {
    id: 'period-life', name: '年代生活剧', subtitle: '暖褐色温与手作质感',
    form: '真人', genre: '民国年代', era: '年代',
    style: {
      medium: '16mm 胶片，画面有轻微跳动和颗粒',
      line: '无描边，靠布景层次与自然光区分空间',
      palette: '土黄、靛青与褪色红，整体偏暖',
      face: '素颜质感，皮肤有细微雀斑和一层薄汗',
      light: '顶棚漫射光为主，窗口自然光勾轮廓',
      forbidden: ['现代冷白光', '高饱和色', '锐利的数码边缘'],
    },
  },
  {
    id: 'clay-stop', name: '黏土定格', subtitle: '手作质感与舞台布光',
    form: '其他',
    style: {
      medium: '手工黏土塑形，表面留下指纹与按压痕迹',
      line: '无描边，靠黏土厚度与投影做出体量',
      palette: '陶土色与奶油白，背景用手绘布景',
      face: '五官是捏出来的，边缘略不规则',
      light: '影棚顶部点光源，投影明显、边缘偏硬',
      forbidden: ['数字平滑表面', '赛璐璐平涂', '电影级粒子特效'],
    },
  },
];

/** 五字段与禁写清单抽成一份，点卡片时直接灌进表单。 */
export function styleSpecOf(style: LibraryStyle): StyleSpec {
  return { ...style.style, forbidden: [...style.style.forbidden] };
}

/** 搜索口径：名字、副标题、五个字段都算「素材」。 */
export function matchesQuery(style: LibraryStyle, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    style.name, style.subtitle, style.form, style.genre ?? '', style.era ?? '', style.other ?? '',
    style.style.medium, style.style.line, style.style.palette, style.style.face, style.style.light,
    ...style.style.forbidden,
  ].join(' ').toLowerCase();
  return haystack.includes(needle);
}