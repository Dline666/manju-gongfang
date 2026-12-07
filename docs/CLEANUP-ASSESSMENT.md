# 开发干扰与冗余清理评估交接

> 用途：交给另一位 agent 评估哪些内容可以删除、合并、归档或修正文档，避免后续每次功能开发都重新辨认历史遗留。
> 性质：评估清单，不是删除授权，也不是当前功能验收报告。
> 基线：编写时的当前工作区，而非仅 HEAD；工作区已有大量未提交修改。行号仅供定位，执行前重新检索。
> 第 1–9 节为清理前的评估快照；该评估轮仅新增本文件，未修改源码、既有文档或 `AGENTS.md`，未运行收费模型调用。清理实施结果、复核结论与当前待办以第 10 节为准。

## 1. 给评估 agent 的任务

1. 重新核对每项的定义、调用方、测试、存档兼容与运行副作用。
2. 为每项给出：保留 / 删除 / 合并 / 归档 / 暂缓，以及依据、影响范围、验证方式。
3. 先提交评估结论，再按用户批准的范围实施；不要把本清单当成必须全部删除的任务。
4. 不能因为只有测试使用就直接删除，也不能因为旧测试还在就把旧功能当成当前需求。
5. 不覆盖用户未提交改动，不执行 `git reset --hard`、`git clean` 或批量还原。
6. 不自动收费、不上传私人素材、不读取或输出 `.env` 和 API Key。

建议逐项填写：

| ID | 结论 | 证据（定义/调用/测试） | 数据与契约风险 | 配套文档修改 | 验证 | 用户确认 |
| --- | --- | --- | --- | --- | --- | --- |
| 示例 C01 | 待评估 | 路径和符号 | 无/有，说明 | 路径和章节 | 命令/断言 | 需要/不需要 |

## 2. 当前项目事实：不要按旧五步向导继续开发

### 2.1 当前主要流程

```text
聊天室：生成小说 / 小说生剧本 / 剧本生分镜 JSON
  → 选择系列和目标集，保存正文或明确导入 JSON
  → 本集工作台：资产、参考图、分镜、对白、连续性、设定图、视频和配音
  → MP4、素材 ZIP、文档导出
```

主要源码入口：

| 范围 | 位置 |
| --- | --- |
| 路由与导航 | `src/App.tsx` |
| 聊天与转换 | `src/features/chat/`、`src/store/chat.ts` |
| 系列 / 集 | `src/domain/series.ts`、`src/store/studio.ts` |
| 本集工作台 | `src/features/episode/EpisodePage.tsx` |
| 生成任务 | `src/features/episode/generation.ts`、`videoBatch.ts` |
| 资产跨集复用 | `src/domain/seriesAssetReuse.ts`、`src/features/projects/seriesAssets.ts` |
| 导入校验 | `src/lib/storyboardJson.ts`、`StoryboardImportDialog.tsx` |
| 模板作用域 | `src/lib/promptScope.ts` |
| 提示词 | `src/lib/prompts.ts`、`promptBlocks.ts`、`seriesPrompt.ts`、`skills.ts` |
| 供应商适配 | `functions/handler.ts` |
| 媒体检查 / 编码 / 打包 | `src/lib/media/` |

### 2.2 数据边界

- 作品 / 设置存 localStorage，存储键仍为 `manju-studio-v1`，当前作品容器为 `version: 2` 的系列 → 集结构。
- 图片 / 音频存 IndexedDB；视频本体存会话内存，不能承诺刷新后仍在。
- API Key 和渠道调用状态只存内存，不进入作品存档。
- Function 是无状态供应商适配层，不是作品数据库。
- `Project` 仍作为提示词、校验、导出的公共结构使用，不能因页面改称 Episode 就删除。
- 具体限制以当前校验源码和测试为准，不从历史文档复制“10 镜 / 90 秒”等约束。

## 3. 证据范围与局限

本轮检查包括源码阅读、`rg` 引用检索、TypeScript AST 静态导入图，以及：

```bash
node node_modules/typescript/bin/tsc --noEmit --noUnusedLocals --noUnusedParameters --pretty false
```

该命令返回 9 处未使用声明诊断（见 C02）；这是额外打开 unused 检查的结果，不等同于默认 `npm run check` 失败。

- 未运行完整单测、浏览器回归、Function 独立检查或媒体编码专项。
- 静态入口图覆盖静态 import、re-export 和字面量动态 import；不是运行时覆盖率报告。
- “未找到引用”不排除反射、字符串引用、外部调用或保留契约，执行前须复核。
- 当前检查 shell 的 Node 是 v18.19.1，低于项目要求 `^22.13.0 || >=24.0.0`；该环境运行 TypeScript 扫描成功，不代表 Vite 构建环境合规。验证前选择兼容 Node，不为通过检查修改 engines。
- 不固定记录当前未提交文件数量；执行前以 `git status --short` 为准。

## 4. 源码清理候选

### C01 — 无调用的共享 UI（低风险候选）

位置：`src/components/Ui.tsx`。

- `IssueList`（约 22 行）
- `errorAction`（约 66 行）
- `ProgressPanel`（约 80 行）

在当前源码及测试中未找到外部调用。建议评估删除组件及其独占依赖；不要连带删仍在使用的 `ErrorNote`、`formatElapsed`、`HelpPopover` 等共享能力。

验收：全仓引用检索；检查删除后 imports；类型构建和受影响 UI 测试。关联 CSS 另见 C09。

### C02 — 编译器确认的未使用声明（优先处理）

| 文件 | 诊断位置（约） | 内容 | 注意 |
| --- | --- | --- | --- |
| `src/features/episode/EpisodePage.tsx` | 196 | `onImport` 参数 | 同步清理 props 类型及调用方传参；不要删真正的导入入口 |
| 同上 | 299 | `assets` 局部变量 | 确认初始化表达式无副作用 |
| `src/features/episode/generation.ts` | 449 | `auth` 局部变量 | **保留 `credentials(...)` 的凭据校验副作用**，可只去掉赋值 |
| `src/features/projects/SeriesPage.tsx` | 5 | `useStudio` 导入 | 删除无用导入 |
| `src/features/settings/ProviderGroups.tsx` | 52 | `EndpointRow` 的 `visible`、`onToggle`、`onChange` | 不止去掉解构，要评估 props 声明和调用链；子组件仍可能需要这些参数 |
| `src/lib/promptScope.ts` | 5 | `PromptConfigV3` 导入 | 删除无用类型导入 |
| `src/store/studio.ts` | 5 | `uid` 导入 | 删除无用导入 |

这是 9 个声明，不是 9 个文件。禁止通过关闭检查或添加虚假读取来消除诊断。

### C03 — 无消费者的包装函数、旧页面类型及 store 导出

以下在检查范围内未找到外部使用，逐项复核：

| 文件 | 候选 |
| --- | --- |
| `src/features/episode/generation.ts:24` | `asProject()`：只原样返回 Episode |
| `src/lib/prompts.ts:77` | `screenplayPrompt`：`scriptPrompt` 的别名 |
| `src/domain/types.ts` | `PageProps`、仅被其使用的旧 `Stage`、`ScriptAsset`、`MAX_SOURCE_CHARS` |
| `src/store/studio.ts` | `useActiveSeries`、`useActiveEpisode`、`renameEpisode`、`episodeProgress` |

建议：没有消费者且无契约用途的直接删除，不为保留一个恒等包装再创建新抽象。仅内部使用的类型则考虑取消 export，不把“未被外部 import”误判为类型本身无用。

### C04 — 无消费者但仍执行的任务平均耗时统计

位置：`src/store/jobs.ts`。

- `finishJob()` 每次调用 `recordDuration()`。
- 维护 `history`、`HISTORY_LIMIT` 和 `state.averages`。
- `averageDuration()` / `durationSamples()` 与 averages 没有发现外部消费者。
- `resetJobs()` 也未发现外部调用，需再次检查测试用途。

建议：如不保留预计剩余时间功能，成组删除统计状态和执行逻辑；保留任务创建、状态、取消、清理和 JobTray。不要只删除 getter，却留下持续计算平均值的逻辑。

### C05 — 同一状态结构声明两份

- `src/domain/types.ts:183`：`StudioState`
- `src/store/studio.ts:57`：`StudioState`

设置页引用 domain 版本，store 使用本地版本。建议统一为单一来源，核查 type-only import，避免运行时循环依赖。不要为清重复再新造第三份状态类型。

### C06 — 资产引用判断重复

统一能力已存在：`src/domain/assetUsage.ts` 的 `shotAssetIds(shot)`，涵盖 `assetIds`、`references`、台词 `speakerId`。

`src/store/studio.ts` 的 `deleteAsset()`（约 276 行）和 `setAssetImage()`（约 329 行）仍手写相同判断。建议复用统一能力，并保留删除撤销、局部 stale 和跨集复用的不同业务语义。

需评估但不能贸然合并：`EpisodePage.tsx` 的 `currentShotIds()` 还包含通过人物绑定音色的间接引用，这不等同于直接 `shotAssetIds()`。

### C07 — 明确无意义的分支

`src/store/studio.ts:169`：

```ts
activeEpisodeId: id ? null : null
```

可直接简化为 `null`，不应为它新增工具函数。

### C08 — 未使用的脚手架 UI 和依赖

检查时 `components/ui/` 共 61 个组件文件，从 `src/main.tsx` 可达 9 个：

```text
sidebar、button、input、separator、sheet、skeleton、tooltip、dialog、popover
```

其余 52 个不在当前应用导入链上。建议先输出精确保留 / 删除列表，核查测试、配置、样式扫描、来源说明与潜在动态引用，再决定是否删除。不是要求盲删整个目录。

依赖扫描没有发现下列包的直接导入：

- `@ffmpeg/util`
- `@hookform/resolvers`
- `date-fns`

删除未使用组件后，再评估其余仅服务这些组件的依赖，例如图表、轮播、表单、日期等；必须依据实际引用和 `npm explain` 等结果，不根据包名猜测。同步更新 `package.json` 和 lockfile，不手工删 lockfile 片段。

**例外：`@ffmpeg/core` 没有直接 import，但用于恢复 `public/ffmpeg/` 的本地运行文件，不能当普通 unused 依赖删除。**

收益主要是减少维护、安装依赖和类型检查范围；未引用组件通常不进入生产模块图，不承诺删除 52 个组件就显著减少浏览器包体积。

### C09 — 失去对应 UI 的 CSS

位置：`src/globals.css`。

已发现未找到当前组件使用的样式族：

- 约 85–92 行：`.shot-timeline*`
- 约 105–109 行：`.duration-strip`、`.duration-cells`、`.duration-cell*`
- 早期大段规则中的 `.sidebar-tip*`、`.tip-line`、`.workspace-footer`、`.footer-divider`：需逐项复核引用。

注意：`.shot-flash` 仍被 `StoryboardImportDialog.tsx` 使用；`.progress-track` 不能因为删除 `ProgressPanel` 就一并删除，须核查其他页面。动态状态类、组合选择器和通用类不能仅凭完整类名检索结果决定删除。

建议按一个功能样式族为单位清理；移除后检查媒体查询及相关测试。遵循现有 `--site-*` 令牌，不额外造一套主题变量。

### C10 — 当前前端不调用的旧生成链路（中高风险，需产品确认）

后端 `functions/handler.ts` 仍保留：

```text
screenplay、director、extract-characters、extract-scenes、extract-props、contracts
```

当前前端主要使用 `chat`，再通过 JSON 导入；未发现上述 action 的当前页面调用。前端仍保留 `scriptPrompt`、`directorPrompt`、三类 extract prompt/spec 和相关 data source 等；部分仅由测试使用。

评估范围必须一起看：

- `ACTION_FIELDS`、`textActions`、旧 schema、指令、校验器、`contracts` 返回。
- `src/lib/prompts.ts`、`promptBlocks.ts`、`promptSpec.ts`、`skills.ts`。
- domain 类型、存档 schema、模板作用域与迁移、旧错误文案。
- `tests/providers.test.ts`、`templates.test.ts`、`prompt-spec.test.ts` 等。

注意边界：

1. “没有当前前端调用”不等于“没有外部调用”；先确认后端是否允许其他调用者，以及是否承诺兼容。
2. `director` 等语义在新聊天约束构建中仍可能使用，不能按关键词全删。
3. 模板编辑器保存时明确保留未编辑的旧规则 / Skill；清理旧生成入口不等于授权丢弃这些存档字段。
4. 测试覆盖旧行为，说明存在契约证据，但不自动证明该能力仍是产品需求。
5. 先决定保留 / 下线，再同步改代码、契约测试与文档；不要仅为变绿删除断言。

### C11 — 大文件与职责集中（维护风险，不等于冗余）

- `src/features/episode/EpisodePage.tsx`：检查时约 936 行，含分镜行、多类资产、多个弹窗、导出入口。
- `functions/handler.ts`：检查时约 1265 行，含供应商适配、传输、安全检查、旧生成接口。
- `src/lib/promptBlocks.ts`：检查时约 554 行，混有渲染、目录和迁移。

优先删除已确认的冗余，再评估是否按稳定职责拆分；不要为了行数达标机械切文件，也不要把本次清理变成框架重构。

## 5. 不允许直接当冗余删除的内容

| 内容 | 保留原因 / 删除前提 |
| --- | --- |
| `Project` 与 Episode 兼容结构 | 当前导出、校验和提示词仍依赖 |
| `PromptConfigV1/V2`、旧 `image` 结构 | 旧存档迁移输入，不是普通死类型 |
| `parseSavedStudio()` 和 v1 → v2 迁移 | 保护已有作品；键名含 v1 不代表当前容器仍是 v1 |
| `dropPlaceholderCharacters()` | 有旧数据修正用途，且对 JSON 导入等有例外保护 |
| schema 中旧字段 | 可能需要保留 round-trip；删除可导致读取后保存时静默丢字段 |
| revision、固定描述 hash、生成前后复核 | 防止过期结果覆盖和付费参数变更 |
| submitting → unknown、未知结果不重试 | 防重复计费 |
| 后端 SSRF、大小、字段与协议校验 | 安全边界；前端校验不能替代后端 |
| 前后端相似校验 | 可能分别服务交互提示与信任边界，不能只因重复就删一端 |
| 动态 import 的媒体模块 | 当前导出仍使用，不是静态入口没直接 import 就无用 |
| FFmpeg 来源和许可证文件 | 无用组件清理不能顺带删除许可义务材料 |

## 6. 文档干扰与修订清单

原则：现状文档只描述当前系统；历史材料明确归档，不继续伪装成有效需求。历史验收可保留日期和上下文，但不能直接充当当前验证结果。

### D01 — `README.md`：从脚手架说明改为真实项目入口

需修订：

- package 仍叫 `qoder-site-react-starter`；是否改名独立评估，不与清理强绑定。
- “默认页面完全静态、不调用 Function”“handler 是无凭据示例”不符合当前代码。
- “无需额外单测或浏览器 QA”等模板建议与项目验证规则冲突，应删除或改正。
- 将当前用途、主流程、目录、双服务启动、存储边界、测试入口写在前面。
- 数据库示例、无关模板搭建说明建议删除或转入明确的部署 / 来源参考，而不是默认开发说明。
- Qoder 发布流程只保留项目仍实际使用的部分；不把“曾计划发布”写成已发布。
- 保留必要的来源和许可链接，不承诺真实供应商已验收。

### D02 — `docs/HANDOVER.md`：现状与历史交接分开

需修订：

- 首页日期和后文多轮补记不一致；当前结构更像累积日志。
- 五步流程、旧阶段页面、剧本镜数时长规则与当前聊天导入流程冲突。
- 263 项测试、16 条脚本等是历史结果，不是当前承诺。
- `tests/browser-assets.mjs`、`tests/browser-models.mjs` 在当前目录不存在，命令需替换为真实对应脚本；不是只改名字，需确认覆盖范围。
- Deno 固定版本、启动方式应对照 `scripts/run-function.mjs`、`scripts/dev-services.mjs` 和当前 package scripts。
- 真实接口验收、FFmpeg 许可、发布状态属于待核实事项，不能不核实就改成已完成。

建议：重写一份短的当前接手指南，将历史交接移到 `docs/archive/` 或其他明确历史目录。

### D03 — `docs/REFACTOR-PLAN.md`：停止作为现行实施指令

干扰：

- 顶部“已确认，按本文执行”会让 agent 错把旧计划当当前要求。
- PR6 / PR7 / PR8 未开工、旧页面存在、字段尚未加入等说法已落后。
- `version: 1`、五步大方向不能动、240px 侧栏、10 镜 / 90 秒等旧限制不应继续约束当前开发。
- 引用已不存在的组件和测试。

建议：归档并加醒目“历史计划、已被当前流程替代、不得直接照此实施”说明。不要单纯逐行改成新架构，混淆历史决策与新需求。

### D04 — `docs/漫剧工坊-交付文档.md`：从多轮补丁改为当前能力 + 历史记录

干扰：

- 同一文件堆叠多代流程、镜数时长规则、模板规则和验收数字。
- 既写五步已实现，又保留“不是新五步已实现版本”的交付边界。
- 旧 `creation.test.ts`、`browser-assets.mjs`、`browser-models.mjs` 等引用失效。
- 某些功能如本地模板演练、旧阶段门禁、自动解析剧本不能默认视为当前仍有。
- 历史 90 秒样片只证明当时专项，不是当前默认成片约束或当前重跑结果。

建议：当前能力说明单独保留，历史变更按时间归档；外部验收、许可和发布阻塞重新核实。`dev/` 的本机样片链接标为非仓库夹具，避免新克隆误以为缺文件是产品故障。

### D05 — `DESIGN.md`：移除旧 DOM / 测试硬约束

已核对的冲突：

- 约 306 行写侧栏固定 240px；当前 `src/App.tsx` 配置为展开 190px、折叠 72px。
- 约 351 / 437 行仍以不存在的 `browser-models.mjs` 限制 `.tag` 数量和面板标题。

建议：分清设计意图与实现细节；当前 DOM / 测试应以现行源码为准。移除“为旧测试永远不准改 UI”式约束，但保留真实可访问性、响应式和令牌规范。

### D06 — `AGENTS.md`：保留短、有效的工程约定

- 当前文件名是大写复数 `AGENTS.md`，不要新增 `agent.md` / `AGENT.md` 形成第二套指令。
- “242 个单测”“约 90 秒”“约 25 秒”等应标为历史参考或移除固定数字；耗时受环境影响。
- 保留最小验证矩阵、UI 即时反馈、不覆盖用户改动、样式令牌等有效规则。
- 历史失败复盘应抽象为规则，避免越来越多一次性事故叙述占据上下文。
- 加入第 8 节的去重和洁净约定草案，用户确认后实施。

### D07 — 其他文档与内联注释：需要复核，不是已确认全部过时

范围：`docs/DESIGN-SKILLS.md`、`docs/superpowers/plans/`、`docs/superpowers/specs/`、源码注释。

- 为 plan / spec 增加状态：有效 / 已实施 / 被替代 / 历史，不让所有旧 spec 同时成为约束。
- 已实施且被替代的方案不放在默认接手必读列表。
- 检查描述旧“剧本步骤自动建资产”“镜头由 screenplay 解析”“编辑器通过 contracts 展示”等与当前实现不符的注释。
- 注释改为解释当前意图和边界，不保留已不存在的调用流程。
- 不全量机械改写历史文档；保留能解释迁移、安全和付费决策的记录。

## 7. 测试、脚本和开发目录的评估

### T01 — 测试维护

- 单测中一部分旧生成 prompt/action 仍被覆盖，与 C10 一起决定生命周期。
- `package.json` 的 `test:browser` 显式串联了部分脚本，并非自动发现所有 `tests/browser-*.mjs`；核对未列入脚本是专项、手动还是遗漏，不擅自全部加入慢回归。
- 检查 `tests/live-custom-endpoint.mjs` 等 live 脚本的执行条件；不能默认测试都不收费。
- DOM 变更与对应测试同步修改，不能让旧选择器反过来阻止合理产品变化。
- 新增 unused 检查可以防止局部冗余，但捕获不了无人调用的 export；不要宣称开两个 tsc 选项就解决全部死代码。

### T02 — `dev/` 和根目录历史材料

本地 `dev/` 含日志、截图、临时探针、提交说明和媒体夹具。它们不全是业务源码，也不全被 Git 跟踪。

建议先区分：

1. 被正式脚本引用的本地 Function 入口与必要夹具说明：保留或规范化。
2. 仍有诊断价值的手动脚本：单独说明用途与依赖。
3. 一次性日志 / 截图 / 临时脚本 / PR 文案：评估删除或移出默认阅读路径。

删除前用 `git ls-files` 和引用检索确认；不批量清空 `dev/`，不删除用户媒体。`dist/`、`node_modules/` 不是待重构源码，避免把自动生成内容当重复实现。

## 8. 建议加入 `AGENTS.md` 的约定（待批准草案）

以下可作为一个短章节加入现有文件；不要与原规则重复粘贴。这里提出建议，本轮尚未实际修改约定。

```markdown
## 源码洁净与复用

- 新增函数、组件、类型或业务常量前，先按功能语义检索现有实现和调用方；发现等价能力优先复用，禁止只换名字复制一份。
- 复用前确认行为、异常、副作用和数据作用域一致。不要为“去重”合并语义不同的逻辑，也不要用很多布尔开关强凑通用函数。
- 同一业务规则、状态类型、默认值和协议枚举优先保持单一来源；前后端必须分别校验的信任边界除外，需有一致性测试。
- 简单直写优于只调用一次的无意义包装。抽象应由实际重复和稳定职责驱动，不预建未被需求使用的扩展点。
- 只清理本次改动产生的孤儿代码、props、导入、状态、样式和测试夹具。发现既有无关冗余，记录后经确认再清理，避免顺手重构扩大范围。
- 替换功能必须检查旧入口、调用方、类型、测试、样式和文档是否仍需保留；保留兼容层时写清兼容对象与删除前提，不长期并存两套默认实现。
- 没有 import 不等于没有用途。删除前检查动态导入、脚本入口、存档迁移、注册表、运行副作用和外部接口契约。
- 禁止只为通过检查删除有副作用的校验、弱化安全边界、丢弃旧存档字段或删除仍有效的测试。
- 修改 DOM/行为时同步修改对应测试；改变用户流程、运行方式、契约和存储边界时同步更新当前说明。历史材料标为历史，不追加相互冲突的“当前状态”。
- 测试按现有最小验证矩阵执行。不得用本次通过覆盖历史未验证项，不调用真实收费 API，除非用户明确授权。
```

可选工程门禁（独立评估，不必一次全引入）：

1. 清理 C02 后开启 `noUnusedLocals` / `noUnusedParameters`，先核对现有组件目录影响。
2. 如确需检查无人引用的 export / 文件 / 依赖，再评估静态工具；配置真实入口和允许保留项，不默认安装整套工具链。
3. 兼容项豁免写理由，不批量忽略整个业务目录。
4. 不新建“常用工具大全”；共享函数放回已有领域模块，通过职责和命名便于检索。

## 9. 推荐实施顺序与验收

### 第一批：低风险源码洁净

C01–C07 中确认可删 / 可合并的项。先复核，再一次性编辑，不每改一行跑全套。

- 必跑 `npm run check`。
- 涉及 store、引用判断和任务逻辑，按现有约定跑 `npm test`。
- 纯 UI 按受影响功能选单个浏览器脚本，不跑整套媒体专项。

### 第二批：文档去干扰

D01–D07，优先把旧计划退出“当前指导”地位，再修接手入口和测试命令。

- 全仓检查失效文件链接和过时执行命令。
- 当前流程说明与 `App.tsx`、package scripts、存储 schema 对照。
- 历史验收保留日期，不能杜撰新的测试数量、发布状态或付费验收结果。
- 纯文档修改不需要跑完整产品回归。

### 第三批：脚手架和依赖

C08–C09、T02。生成精确删除名单后实施。

- 锁文件同步；类型构建通过。
- 相关浏览器测试检查布局与弹窗。
- 核对构建、样式扫描、FFmpeg 文件恢复与来源许可说明。

### 第四批：旧功能退役

C10 和关联测试，先确认后端契约和旧存档策略。

- 前端 `npm run check` + `npm test`。
- 修改 Function 后独立检查并重启 `dev:function`，前端刷新不能替代后端重启。
- 契约测试覆盖保留接口；迁移测试覆盖旧存档读入和再保存不丢失必要数据。
- 合并前按现行 `AGENTS.md` 统一做一次回归，不为每一小步重复全量验证。

### 最终交付要求

- [ ] 每项都有保留 / 删除 / 合并 / 归档 / 暂缓结论及证据。
- [ ] 删除不覆盖用户现有工作，未泄露 Key、作品和媒体。
- [ ] 不存在“函数删了、旧文档仍要求调用”的情况。
- [ ] 当前接手说明不再混用五步向导和聊天导入流程。
- [ ] 有意保留的兼容逻辑已说明原因和退役前提。
- [ ] 已运行和未运行的验证明确列出，未使用真实收费接口冒充普通回归。
- [ ] `AGENTS.md` 仅增加经批准的短规则，没有新增第二套指令文件。

## 10. 清理实施记录与复核交接（2026-12-07）

本节记录基于 `main` 的 `33352a6` 完成的清理。改动仍在工作区，尚未提交或推送。复核时请结合 `git status --short` 和 `git diff HEAD`，并单独查看未跟踪的 `docs/HANDOVER-HISTORY.md`，它包含旧接手指南的历史归档。

### 已实施的改动

| 评估项 | 实际改动 |
| --- | --- |
| C01–C03、C07 | 删除无调用的 `IssueList`、`errorAction`、`ProgressPanel`、`asProject`、`screenplayPrompt`、旧页面类型和 store 导出。清掉额外 TypeScript 检查发现的未使用声明，以及顶栏多余的回调传参。批量生图仍在启动任务前执行 `credentials(...)`，实际的分镜导入和视频预览按钮仍保留。`selectSeries` 直接将 `activeEpisodeId` 设为 `null`。 |
| C04–C05 | 删除无读取方的平均耗时统计和样本，保留任务状态、起止时间及任务托盘。工作台状态统一使用 `src/domain/types.ts` 中的 `StudioState`。 |
| C06 | `deleteAsset` 和 `setAssetImage` 共用 `shotAssetIds`。保留 `currentShotIds` 对人物绑定音色的间接引用判断。`tests/store.test.ts` 补测换图时，仅通过参考图或说话人引用资产的镜头也会标为待更新，无关镜头保持原状。 |
| C08–C09 | `components/ui/` 删除 52 个未使用的脚手架组件，保留 `button`、`dialog`、`input`、`popover`、`separator`、`sheet`、`sidebar`、`skeleton`、`tooltip`。从依赖清单和锁文件移除 13 个无引用的直接依赖。清掉旧时间轴、时长条、侧栏提示、工作区页脚和进度条样式，保留分镜导入仍使用的 `.issue-list`、`.shot-flash`。 |
| D01–D07 | 更新 README 和当前接手指南中的实际流程、双服务启动、测试入口与存储说明。旧交接归档到 `docs/HANDOVER-HISTORY.md`，早期交付、重构计划及选定 plan/spec 标明历史状态。修正设计文档里的侧栏尺寸、资产列表形态和旧测试约束，保留工程验证矩阵与 `--site-*` 令牌约定。 |
| T01–T02 | 修正 `tests/browser-endpoints.mjs` 的旧按钮选择器，改用当前资产卡片的无障碍名称。旧 `live-custom-endpoint.mjs` 标为历史脚本。删除重复的 `gitignore.template`。10 份未被 Git 跟踪的旧提交说明和 PR 草稿移到 `F:\AIGC\manju-gongfang-local-archive\20261207-161752-cleanup-drafts`。 |

### 保留项与复核重点

- **C10 旧生成接口暂缓下线。** 后端仍有 `screenplay`、`director`、三类 `extract-*` 和 `contracts` 的契约测试。仓库外调用情况尚未核实。后端和存档 schema 本轮无语义改动；当前 Git 状态仍显示相关文件修改，忽略行尾差异后 diff 为空。旧模板和 Skill 的迁移、重新保存及备份路径仍需兼容。
- **C11 大文件拆分暂缓。** `EpisodePage.tsx`、`functions/handler.ts` 和 `promptBlocks.ts` 保持现有模块边界。
- **资产行为。** 核对 `shotAssetIds` 的复用是否维持删除撤销、局部失效和音色关联的原有语义，以及批量生图缺端点或 Key 时是否仍会提前拦截。
- **依赖与媒体。** 核对剩余组件的导入、Tailwind 样式和锁文件。保留 `@ffmpeg/core`、`@ffmpeg/ffmpeg`、本地 core JS/WASM、许可材料、`dev/test-voice.wav` 和 `dev/function-local.ts`。本轮使用 `npm ci --dry-run` 检查安装计划，实际干净安装留待验证。
- **现行文档。** 核对 README 和接手指南是否与当前路由、本地启动脚本和测试入口一致。原报告中的行号、旧流程和历史测试结果以当时记录为准。

### 实施者记录的验证

以下为清理实施者报告的结果，不代表后续复核全部重跑。记录未附具体执行时间、Node 版本及日志位置，后续如需追溯应由实施者补充，不能推测填写。

- `npm run check` 通过。生产构建仍有 Vite 的大 chunk 提示。
- `node node_modules/typescript/bin/tsc --noEmit --noUnusedLocals --noUnusedParameters --pretty false` 通过。两个选项未写入 `tsconfig.json`。
- `npm test` 通过，共 302 项，0 失败。
- `node tests/browser-series-assets.mjs`、`node tests/browser-endpoints.mjs`、`node tests/browser-sidebar.mjs` 均通过。端点专项首跑因旧选择器超时，修正后在 1440px 和 390px 通过。
- 实施者报告 `npm ci --dry-run --offline --ignore-scripts --no-audit --no-fund`、`git diff --check`、现行与历史入口的相对链接检查通过。Vite 首页返回 HTTP 200，Function 代理健康检查通过。其中 `git diff --check` 的原执行环境与 Git 配置未记录，跨环境复核结果见下文。
- 清理后的全量浏览器套件、独立 Deno 检查和媒体编码专项未运行。未执行真实供应商调用。

### 后续独立复核与换行符说明

本次复核只阅读源码、检查 Git 差异并执行静态检查，未重新运行构建、302 项单测、浏览器测试、干净安装、Deno 检查或媒体专项。未修改源码或换行格式。

已核实：

- 额外 TypeScript 检查 `node node_modules/typescript/bin/tsc --noEmit --noUnusedLocals --noUnusedParameters --pretty false` 通过。
- 批量生图的 `credentials(...)` 预检保留；两处资产引用判断复用与原直接引用语义等价，人物绑定音色的间接引用逻辑保留。
- `components/ui/` 剩余 9 个组件，直接依赖减少 13 个，`package.json` 与 lockfile 根依赖一致。
- `git diff --ignore-space-at-eol -- functions/handler.ts src/store/schema.ts` 输出为空；这两份文件当前只有行尾差异，没有语义修改。

换行符造成的环境差异：

- 本次检查 shell 中 `core.autocrlf` 和 `core.whitespace` 均未显式配置。普通 `git diff --check` 返回 2，产生 10,897 处行尾空白诊断；`git -c core.whitespace=cr-at-eol diff --check` 返回 0。
- 抽查 `generation.ts`、`jobs.ts` 和 `providers.test.ts`，工作区使用 CRLF。部分文件因此显示为整文件替换；例如 `generation.ts` 普通统计为 490 行新增、496 行删除，忽略行尾后仅为 1 行新增、7 行删除。
- 上述诊断来自 CRLF 与当前 Git 检查配置的差异，不能据此认定功能错误；带 `cr-at-eol` 的检查通过，也不代表换行差异已经消除。
- 提交前需确认仓库的换行策略，并检查普通 diff 与 `--ignore-space-at-eol` diff，避免将大量无语义换行改动带入清理提交。不要直接全仓转换换行或覆盖用户已有改动。

当前收尾项：确认换行策略与提交 diff；按合并前约定执行完整常规回归；实际干净安装仍待验证。C10 旧接口和 C11 大文件拆分继续暂缓，独立 Deno 与媒体专项是否补跑按实际改动范围决定。
