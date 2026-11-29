---
name: 漫剧工坊 MANJU STUDIO
description: 本地优先的漫剧制作工作台——聊天室写小说、生剧本、生分镜 JSON，导入后按集生成视频
colors:
  canvas: "#101113"
  surface: "#1c1d20"
  surface-raised: "#17181b"
  rail: "#151618"
  topbar: "#121315"
  border: "#2b2d31"
  border-strong: "#35363b"
  text: "#ededf0"
  text-secondary: "#bbbdc4"
  text-muted: "#97999f"
  text-faint: "#737983"
  accent: "#22cbb8"
  accent-on: "#072d29"
  accent-tint: "#22cbb812"
  accent-line: "#286058"
  gold: "#d4af6a"
  gold-ink: "#c8b07a"
  gold-line: "#5c4c2f"
  danger: "#dc5461"
  danger-ink: "#e88b93"
  danger-line: "#7c3a41"
  warning: "#d8b26a"
  warning-line: "#6b5430"
  ready: "#4ea68b"
  stage: "#090a0b"
  pure-black: "#000000"
  ink-strong: "#dfe2e7"
  ink-body: "#c3c6cc"
  ink-soft: "#a8abb3"
  ink-dim: "#9aa0a8"
  ink-faint: "#8b9098"
  line-soft: "#35393e"
  line-dim: "#3a3d43"
  line-quiet: "#3b3f44"
  line-under: "#3a3e43"
  state-ready-bg: "#1d3b34"
  state-ready-ink: "#8fd9c8"
  state-ready-line: "#2e594f"
  state-ready-ring: "#2e594f66"
  state-stale-bg: "#3a3222"
  state-stale-ink: "#d8b26a"
  state-failed-bg: "#3c2528"
  state-idle-bg: "#24272b"
  gold-tint-10: "#bc9c6310"
  gold-tint-14: "#bc9c6314"
  gold-solid: "#bc9c63"
  gold-bright: "#e0c383"
  free-ink: "#7fd6c6"
  # 聊天室与分镜表新增的层级色：都从既有灰阶里取，不引入第二种强调色。
  ink-quiet: "#7d838b"
  ink-whisper: "#6d747e"
  ink-faintest: "#5b6167"
  dot-idle: "#4a5057"
  chat-bubble: "#17181b"
  chat-bubble-mine: "#1b2422"
  chat-bubble-mine-line: "#28524a"
  chat-mark-bg: "#1e2b28"
  error-bubble: "#241a1c"
  error-bubble-line: "#5c3038"
  error-bubble-ink: "#edbcb6"
  card-hover-line: "#35504a"
  generate-bg: "#b5762a"
  generate-bg-hover: "#c8853a"
  generate-line: "#c98837"
  generate-ink: "#1a1206"
typography:
  display:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "30px"
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: "-0.7px"
  headline:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.5
  title:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "15px"
    fontWeight: 550
    lineHeight: 1.6
  body:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.65
  label:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.8
  micro:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "10px"
    fontWeight: 400
    lineHeight: 1.6
  caption:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "9px"
    fontWeight: 500
    lineHeight: 1.7
  micro-tight:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "8px"
    fontWeight: 400
    lineHeight: 1.6
  dense:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.6
  compact:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.6
  subhead:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.5
  page-title-sm:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "22px"
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: "-0.5px"
  page-title-xs:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "23px"
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: "-0.5px"
  page-title-md:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "25px"
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: "-0.6px"
  chat-title:
    fontFamily: "Inter, Microsoft YaHei, PingFang SC, sans-serif"
    fontSize: "19px"
    fontWeight: 600
    lineHeight: 1.45
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  xs: "6px"
  sm: "8px"
  control-sm: "7px"
  chip: "5px"
  md: "10px"
  control-lg: "11px"
  tile: "9px"
  lg: "14px"
  mark: "15px"
  well: "16px"
  inset: "12px"
  panel: "20px"
  xl: "24px"
  full: "9999px"
spacing:
  base: "4px"
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  page: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-on}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-on}"
    rounded: "{rounded.md}"
  button-outline:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "0 16px"
  button-ghost:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "0 16px"
  input:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "10px 13px"
  tag:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.sm}"
    padding: "4px 11px"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.panel}"
    padding: "24px"
  nav-item:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.md}"
    height: "46px"
    padding: "12px 15px"
  nav-item-active:
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.accent}"
    rounded: "{rounded.md}"
    height: "46px"
    padding: "12px 15px"
---

# Design System: 漫剧工坊 MANJU STUDIO

## Overview

**Creative North Star: "剪辑室的暗房"**

这是一间深夜还亮着的剪辑室。四壁是哑光的，没有任何东西反光抢走注意力；所有亮度都留给正在制作的那一格画面。界面本身不表演——它把色彩预算几乎全部投给**两件事**：青色代表"系统正在为你工作"（可点的主操作、正在生成、已就绪），墨金代表"这里是一个章节的边界"（角标、分隔、阶段标记）。除此之外的一切都是灰阶，用明度而不是色相来分层。

密度上，这是一个**信息密集但克制**的工具：资产表格一行一个角色、分镜默认折成一行、说明文字全部收进标题旁的 `?`。判断标准只有一条——每一处改动先问：这是让新手更快上手，还是让老手更快出片？都不是就不做。

**Key Characteristics:**

- 单一深色主题，`color-scheme: dark` 是刻意的，不做浅色模式、不做跟随系统
- 青色 `#22cbb8` 只用于交互与状态，面积严格受限；墨金只做章节点缀
- 零阴影，靠 border（`#2b2d31`）+ 背景明度差（`#101113` / `#17181b` / `#1c1d20` / `#121315`）分层
- 所有 token 单一出处：`src/globals.css` 的 `--site-*`，再经 `@theme inline` 映射成 Tailwind 语义色
- 面板 20px 圆角，控件 10px，微小件 8px；从不混用 4px/6px 的"网页感"圆角

## Colors

一套冷灰阶 + 一个青色信号 + 一点金。没有第二强调色。

### Primary

- **Signal Cyan** (#22cbb8)：唯一的主操作色。用在：主按钮底色、`nav-item.active`、`tag.success`、`.notice` 图标、`.brand-mark` 底、进度与"生成中"状态。**它是信号，不是装饰**——不用于标题、不用于大色块、不用于渐变。
- **Signal Ink** (#072d29)：青色上的文字色，保证 4.5:1 以上对比。

### Neutral

- **Darkroom Canvas** (#101113)：页面底。也是"外面的世界"。
- **Panel Surface** (#1c1d20)：`.panel` 卡片底，比画布亮一档。
- **Raised Surface** (#17181b)：`.provider-group`、`.workflow-card`、`.asset-bulk`、表头。
- **Rail** (#151618)：输入框底、`.sidebar`（`--sidebar`）。
- **Topbar** (#121315)：顶栏，比画布**深**一档——顶栏是"框"，不是"内容"。
- **Hairline** (#2b2d31)：默认边框，几乎所有分隔都用它。
- **Hairline Strong** (#35363b)：`.tag` 边框、需要比默认线更实一点的位置。
- **Text** (#ededf0) / **Text Secondary** (#bbbdc4) / **Muted** (#97999f) / **Faint** (#737983)：四级文字层级，从正文到元信息。

### Tertiary

- **Chapter Gold** (#d4af6a)：墨金。只出现在章节点缀——`.badge-paid`、`.workflow-icon`、`.gold-dot`、`.issue-list` 文本、`.tag.subtle` 的相邻语境。**面积不超过屏幕的 2%**。
- **Gold Ink** (#c8b07a) / **Gold Line** (#5c4c2f)：金的文字与描边配对。

### Named Rules

**The Signal Budget Rule.** 青色在任一屏幕上覆盖面积 ≤ 8%。它的稀缺性就是它的意义——满了就不再指示"可以点"。

**The Gold Is A Chapter Mark Rule.** 墨金从不用于交互态、从不用于正文、从不整块铺底。它标记"一个段落结束了"，不是"这个按钮重要"。

**The No Second Accent Rule.** 需要区分第四种状态时，调明度或加描边，不引入新色相。

## Typography

**Display Font:** Inter（回退 Microsoft YaHei / PingFang SC / sans-serif）
**Body Font:** 同族，Inter 只做拉丁与数字
**Label/Mono Font:** ui-monospace（仅用于 `.provider-row-model` 这类模型 ID）

**Character:** 一个家族到底。中文交给系统黑体，所以字重必须靠 `650 / 600 / 550 / 500 / 400` 这五档拉开——不要用 700，中文字体的 700 会糊成一团黑。

### Hierarchy

- **Display** (650, 30px, 1.4, -0.7px)：`h1` 页面标题。只有一个，每页一行。
- **Headline** (600, 18px)：`h2` 卡片标题、区块标题。
- **Title** (550, 15px)：`h3`、`.shot-summary h2`、`.provider-row-title h2`。
- **Body** (400, 14px, 1.65)：正文与表单。行高刻意偏松，因为满屏中文。
- **Label** (500, 11px)：`.tag`、按钮内小字。
- **Micro** (400, 10px)：`.sidebar-section-label`、`.saved-label`、`.nav-count`、`.provider-row-model`。

### Named Rules

**The Five Weights Rule.** 只用 400 / 500 / 550 / 600 / 650。中文在 700 上失去笔画层次。

**The No Uppercase Rule.** 不做全大写标签。中文没有大小写，混排会立刻暴露"这是模板"。

## Layout

侧栏固定 240px（`SidebarProvider` 的 `--sidebar-width`），内容区 `max-width: 1420px`，`padding: 16px 32px 20px`。顶栏 48px 单行，面包屑必须一行内完成（`.breadcrumb-project` 超长省略，`max-width: 180px`）。

**没有步骤条了。** 新结构里页面层级由路由和面包屑表达：聊天室 → 作品集 → 系列 → 剧集。删掉 `.stage-strip` 与 `nav-locked`，因为再没有任何「先确认上一步」的准入拦截——每一页都可以直接进。侧栏下半是当前系列的集数列表（`.sidebar-episode-list`），它承担过去步骤条的角色：告诉你现在在哪一集。

聊天室用 `.chat-shell` 两栏（236px 会话栏 + 主区），≤1180px 折单栏且会话栏移到下方。剧集分镜表是五列固定表格（74 / 22% / 20% / 30% / 15%），≤900px 外层 `.episode-table-panel` 横向滚动、表格 `min-width: 860px`——**横向滚动只出现在表格容器内，页面本身永不横向溢出**。

内容区在宽屏用 `.workbench` 双栏：主创作区 `minmax(0,1fr)` + 右侧 `280px` 吸顶栏（放状态、校验结果、下一步）。≤1180px 折成单栏，aside 变成自适应网格；≤767px 单栏 + 底栏主操作。

断点：1500（4 列网格）/ 1180（双栏折单、聊天室折单）/ 1024（面包屑收成当前页）/ 900（lightbox 折单、分镜表横向滚动）/ 767（移动端，侧栏变抽屉）。

间距节奏走 `--site-space` 乘法：`.panel` 24px、`.stack` 24px、卡片内 12–16px、表格单元格 10–12px。

## Elevation & Depth

**这个系统没有阴影。** 深度完全由四层背景明度 + 一道 1px 描边表达。唯一的例外是 shadcn `outline` 按钮自带的 `shadow-xs`，属于组件库默认值，不要扩散。

### Named Rules

**The Flat-By-Default Rule.** 静止状态一律无阴影。需要"浮起来"时，改背景明度或加描边，不加 `box-shadow`。

## Shapes

20px 是标志性圆角——`.panel`、`.provider-group`、`.empty`、`.asset-table-wrap` 都用它，让整页读起来像"一张一张的卡片"而不是"一堆矩形"。

- **20px**：面板、容器、空状态
- **14px**：`.workflow-card`、`.notice`、`.provider-tabs`
- **12px**：`.alert`、`.asset-bulk`、`.compact-bar`、`.reference-preview`
- **10px**：输入框、`.nav-item`、`.search-select-trigger`、`button`（shadcn `rounded-md`）
- **8px**：`.tag`、缩略图、极小控件
- **圆形**：`.avatar`、`.status-dot`、`.timeline-dot`

描边一律 1px。虚线只用于"这里可以放东西"（`.empty`、`.asset-reference-drop`、`.provider-ref`、`.template-block.locked`）。

## Components

### Buttons

- **Shape:** 10px 圆角（shadcn `rounded-md` 走 `--radius-md`），高度 36px 默认 / 32px `sm` / 40px `lg`
- **Primary:** `bg-primary` = 青色，文字 `--primary-foreground` = 深墨绿。仅用于"这一步的主操作"
- **Hover / Focus:** 底色 `primary/90`；键盘焦点是 `focus-visible` 的 3px ring（`--ring` = 青色）
- **Secondary / Outline / Ghost:** 描边版用于并列操作，ghost 用于行内轻操作。`.primary-action` 是首页"开始创作"的更高一档（40px / 9px 圆角）

### Chips

- **Style:** `.tag` —— 1px `#35363b` 描边 + 透明底 + `#bbbdc4` 文字，11px
- **State:** `.tag.success` 青字青边；`.tag.danger` 红字红边；`.tag.subtle` 灰。**`.badge-paid` / `.badge-free` 是独立的角标类，不是 `.tag`**——`browser-models.mjs` 断言每个 `.provider-panel` 恰好一个 `.tag`

### Cards / Containers

- **Corner Style:** 20px
- **Background:** `.panel` = `#1c1d20`；`.provider-group` / `.workflow-card` = `#17181b`
- **Shadow Strategy:** 无，见 Elevation
- **Border:** 1px `#2b2d31`
- **Internal Padding:** 24px（`.panel`），密集区 12–16px

### Inputs / Fields

- **Style:** `#151618` 底 + 1px `#2b2d31` 边 + 10px 圆角 + `10px 13px` 内距
- **Focus:** 边框转青色 + `0 0 0 2px #22cbb811` 光晕
- **Error / Disabled:** 错误走 `.alert` + `ErrorNote`；禁用态 `opacity: .5` + `cursor: not-allowed`

### Navigation

- **Style:** `.nav-item` 46px 高、10px 圆角，图标 19px `stroke-width: 1.6`
- **默认 / 悬停 / 激活:** 文字 `#a8abb3` → `#f1f2f4` → 青色；激活底 `#22cbb812`
- **层级:** 一级只有两项——聊天室、作品集。当前系列的集数走 `.nav-item.nav-sub`（12px、`.episode-dot` 圆点标记当前集），不要因为它长得像一级项就给它一级权重
- **没有锁定态:** `.nav-locked` 与「先确认：X」已随六步流程删除。任何入口点进去都能看，缺数据的页给空态与下一步按钮
- **移动端:** `≤767px` 侧栏收起为 Sheet 抽屉，顶栏出现 `SidebarTrigger`

### Signature: 生成进度与任务托盘

`ProgressPanel` + `JobTray` 是本产品的核心差异点。规则：**不提供推测的总体百分比**。视频这类服务商不返回进度的，用不确定进度条 + 已用时；取消按钮必须写明「取消只停止等待，服务商可能已受理并计费」。

### Signature: 聊天室流式输出

聊天室是唯一按字输出的地方：正文边生成边出现在气泡里，末尾一条 2px Signal Cyan 竖线（`.chat-msg.is-streaming`）表示「还在写」，1.1s 步进闪烁。

规则：
- 流式过程中的半截正文**只在内存**（`store/chat.ts` 的 draft），不写 localStorage——逐字落盘会每帧序列化整份会话，且中途刷新会留下半句话。结束才一次性提交。
- 流中断时**保留已流出的部分**，在末尾补「（输出中断：原因）」，不要清空重来。用户看到的前 800 字比一句错误提示有用。
- 失败后原文必须回到输入框。生成失败不是用户的错，重写几百字设定是惩罚。
- 不显示 token 数、字/秒这类只有实现者关心的指标。

### Signature: 侧栏收起

侧栏两态：展开 240px、收起 64px（纯图标栏）。这是空间决策，不是装饰——分镜表和剧集页横向吃空间，收起后能把 176px 还给内容。

规则：
- 展开态按钮在上方右侧，文案 `收起侧边栏`；收起后这个按钮**消失**。
- 展开入口藏进品牌图标里：收起时场记板图标常驻，hover 或键盘聚焦时淡出、换成展开箭头。整个图标就是按钮。
- 收起后**只留图标**：导航项 40×40 居中，文字、集数列表、本地状态一律隐藏。不允许把文字压成竖排或挤成窄条。
- 文字在点击瞬间就切换，不等宽度动画走完——否则中途会被挤成一条竖线。
- 状态写 cookie（`sidebar_state`），刷新后保持。新用户默认展开：先看到完整导航，比先看到一排光秃秃的图标好。
- 收起后品牌图标是 Tab 的第一个落点，`aria-label` 为 `展开侧边栏`，回车即可展开——展开入口只剩这一个，键盘到不了就等于没有。
- 移动端不参与：仍是抽屉，不出现桌面图标栏。

## Do's and Don'ts

### Do:

- **Do** 所有颜色、间距、字体走 `src/globals.css` 的 `--site-*` 与 `@theme inline` 映射；组件里出现裸十六进制视为缺陷。
- **Do** 新增次要说明时用 `.HelpPopover`（标题旁 `?`）或 `Fold`（原生 details），不要直接铺在创作区。
- **Do** 每页主操作只有一个，放 `.page-heading-actions` 或底部 `.sticky-actions`。
- **Do** 付费动作前必须有确认弹窗，且文案写明「确认后才会调用付费 API」。
- **Do** 390px 下用单栏、主操作固定底部、页面不得横向溢出。
- **Do** 资产（角色/场景/道具）弹窗分两层：列表是一张表（形态 / 名称 / 固定描述 / 关联镜头 / 参考图 / 图片 / 操作），点开才是详情；编辑、上传、生成、复制全在详情里。列表里塞输入框会让"看一眼"变成"改一行"，也让人不敢点。表格的列宽规则要整套重给，别复用旧表那套按列序号写死的 `nth-child`——列数一变，多余空间就被平摊到名称和图片列上。
- **Do** 资产多形态用名字表达：「阿青 · 战损」归到「阿青」下，不用另一套表结构。有形态的基础行默认展开（想看的就是形态），没形态的基础行也要有「新增形态」——否则永远造不出第一个形态。形态没有显式挂参考图时沿用基础形态的当前设定图，所以参考图按资产动态解析、不复制图片 id。
- **Do** 参考图靠拖挂载：把别的资产缩略图拖进参考图格，存的是来源资产 id。显示的一直是来源的**当前**图，换图会跟着变；清除写空串（明确不挂），不能与「没设置过」混为一谈——后者是旧存档，要回落到基础形态。挂了就必须真的发给模型（`action=image` 的 `reference` 字段）；只显示不发送等于骗人，宁可不要这一列。
- **Do** 窄屏把表格折成卡片时按内容重新决定留哪列：关联镜头留着，参考图藏掉（挂载是拖拽手势，触摸屏用不了）。形态行用缩进 + 底色区分，不要左侧竖条——那在卡片里看起来像「被选中的 tab」。
- **Do** 会来回切内容（分类、集数、翻页）的弹窗用固定尺寸：`<Modal fixed>` 锁住宽高，滚动关进内容区，表格自己滚、表头粘住。切换时窗子纹丝不动，手不用重新找目标。分类这类"选一个"的开关用 `<select>`，不要一排 chip——chip 会随标签长度换行，行高也会跟着内容变。
- **Do** 批量生图只补「还没有图」的资产，一次一张串行跑：并发出图会撞限流，失败时也说不清哪几张已经扣过费。点按钮先弹确认，写清几张、用哪家的哪个模型、有几个会因为没有固定描述而被跳过——一段可以花钱的操作，不能点一下就出去。跑起来之后整个批量只占一个任务窗，能一次停掉全部。
- **Do** 资产图要能直接复制走。这张图的真实用途就是拿去第三方平台图生视频，所以「复制」和「生成」并列：行内一个图标按钮，详情里一个明文按钮，另配「下载图片」兜住剪贴板被拒的情况。复制一律经 canvas 重编码成 PNG——Chrome 剪贴板对 webp/jpeg 不稳，贴过去常常是空白，而用户只会以为是自己操作错了。没图的行不显示复制按钮：按下去复制不到东西的按钮比没有按钮更糟。
- **Do** 分镜行里「本镜提示词」和「本镜挂的资产图」都要能一键复制——这两样合起来才是拿去第三方平台图生视频的完整输入。资产图是每张一个复制按钮（常驻微透明、悬停加深，别做成只在 hover 出现，触摸屏上等于没有）。「全屏查看提示词」就真的打开一份全文，别让它偷偷做复制：一个按钮名说的是 A、行为是 B，用户会怀疑旁边那个复制按钮也不可靠。
- **Do** 参考图除了随请求发出去，还必须写进提示词里（`image.reference` 块）。只发图不写话，模型会把两张图当成两个主体，出图里直接多一个人。文字与图片必须同源解析：先取到参考图再拼提示词，取不到就整段不写——反过来会留下一句指向不存在的图的话。
- **Do** 风格库的卡片是「填词」不是「绑定」：点一张卡就把五个字段灌进表单，之后一律以表单为准。卡片选中态只表示「这份内容是从它抄来的」，保存时存的是表单，不回写出厂常量。出厂风格是代码里的常量，收藏与自建只写 localStorage——用户改了什么，改的都是自己那份。
- **Do** 风格库的筛选各排取交集，chip 上的数字按「其它排当前已选条件」实时算，不能写死总数：写死时选了「真人」还显示「2D动漫 3」，点进去是空的。搜索框的口径覆盖名字、副标题与五个字段正文，用户记不住风格名时靠材质词也能搜到。
- **Do** 导入文件要么整份通过、要么整份拒绝，报错必须点名第几条、哪个字段（`第 2 条（x-2）的 style.face 缺失或不是非空字符串`）。静默跳过坏条目最伤人：用户会以为导入成功，回头发现少了几条却查不出原因。已存在的 id 走「先算再问」——确认框先说清导入几条、冲突几条，确认后只加新的，绝不覆盖本地版本。
- **Do** 同一个概念只留一个编辑器：分镜页的「风格设置」和设置页的「风格设定」共用同一个风格库组件，写的是同一份结构化风格（本系列覆盖层）。以前那版各写各的（一个写 `series.style` 一句话，一个写五字段），视频提示词里于是同时出现「风格：…」和【风格块】，两种说法还能互相矛盾。一句话概述由所选卡片派生（名字，副标题），字段一律以表单为准。
- **Do** 集上取不到系列级设置时必须回落到系列：模板覆盖与风格都是系列级的，而分镜页只拿到「集」。不做回落的话，用户在设置里设完风格回到分镜页看不到任何变化——这比没有这个功能更让人困惑（`withSeriesSetup` 负责这层合并，集自己的覆盖仍然优先）。
- **Do** 流式状态按会话存，不能是页面级单例：草稿以会话 id 为键、取消器每个会话一个、`busy` 只看当前会话。做成单例时，一个会话在跑会锁住整页（切会话连输入框都点不动），而且两条流会互相覆盖对方的正文、停止按钮会把别人的流一起掐掉。「谁的进度画在谁身上」也是同一条规则的延伸：别的会话在跑，不要在新会话里显示「正在写」。
- **Do** 删除这种不可逆操作要给撤销，且撤销的粒度是「只还原这次删除动过的字段」：记录资产原位、被改动的镜头（挂载 / 附件 / 台词的说话人）、被清过参考图的资产。整集回滚会把用户这期间的改动一起抹掉，那比误删更难发现。图片必须延后删除（撤销窗口过了才真删）——撤销回来却发现图没了，比不能撤销更糟。
- **Do** 删人不能删词：台词里的 `speakerId` 置空、台词原文留着；指向它的参考图回落；关联镜头标「待更新」。确认框逐条写出这些代价，不要只说「确定删除吗」。
- **Don't** 把可点的操作放进 toast 就以为完事。弹窗打开时 Radix 给 `body` 加了 `pointer-events:none`，toast 会变成点不到的死按钮；而且点 toast 被当成「点在弹窗外面」，会把弹窗直接关掉。两处都要处理：`[data-sonner-toast]{pointer-events:auto}` 与 `Modal` 的 `onPointerDownOutside` 放行 toast。
- **Do** 视频的垫图顺序只有一份来源：`shotAttachments()`。提示词里的「图N」、请求里的 `images` 数组、界面上的序号徽标，三处都读它。曾经三处各算各的（`shot.references` 恒为空、提示词自己按资产列表编号），结果是请求里一张图都没发、提示词却写着「本镜没有挂载附件」——界面上看得见的东西没发出去，是最难被发现的 bug。
- **Do** 垫图排序要可预测：主体 → 其余角色 → 场景 → 道具，同组按挂载顺序；用户调资产顺序就能调图序，不需要拖拽。没有设定图的资产单列「未附图」，照常生成但必须在提示词里点名——静默跳过会让编号漂移，比不发更糟。超过后端上限（9 张）的也要点名，不能悄悄截断。
- **Do** 「图在本机丢了」必须和「还没生成过」长得不一样：前者是浏览器回收了 IndexedDB（存档还在、文件没了），要的是重做；后者是新做。缩略图（占位标记）和详情（一句话说明 + 补救路径）两处都要说清，并且要让「补齐设定图（缺 N）」把丢图的也算进 N——否则按钮会对着空框说「都已经有图了」。判断依据不能只看 `imageId` 在不在，得真去 IndexedDB 读一次；这类异步结果要用一个版本号订阅出去，不然外层统计停在打开那一刻的旧数字。

### Don't:

- **Don't** 新增第二套变量体系，或在 `components/ui/*` 里改 shadcn 的默认色板（那会绕过 `--site-*`）。
- **Don't** 引入浅色模式、跟随系统主题、或任何 `prefers-color-scheme: light` 分支。
- **Don't** 加阴影、毛玻璃、渐变装饰、发光描边。深色界面里它们读起来像"AI 生成"。
- **Don't** 加全大写 eyebrow 标签、`01 / 02 / 03` 序号装饰、`A · B · C` 中点串、链接后跟 `→`。
- **Don't** 把 `.tag` 类用在角标上，或改变 `.provider-panel` 的 `h2` 文案（`browser-models.mjs` 精确匹配）。
- **Don't** 在 `main` 里放 `input[type=file]`（必须为 0；文件输入一律在 Modal 内）。
- **Don't** 给 `.compact-media-thumbnail` 超过 150px 的高度。
- **Don't** 把分镜表做成"每生成一镜点四下"；也不要为了好看牺牲既有测试断言的按钮文案。
- **Don't** 给分镜 JSON 开第二个入口。它是唯一入口：聊天室生 JSON、导入弹窗写进这一集，别的地方只能读。
