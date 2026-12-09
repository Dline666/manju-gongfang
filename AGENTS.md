# 给编码代理的约定

## 第一原则：先让用户看到效果

本地 Vite（5173）和 Function（8000）在运行时，保存前端改动后 Vite 会热更新。改完 UI **立即**告诉用户「刷新即可看到」，无需等测试结束、重启 Vite 或重建。需要用户切换选项、填写 Key 等操作时，先说清楚入口。Function 改动按下表单独验证。

## 测试：按改动范围选最小集合

| 改动范围 | 必跑 | 常规跳过 |
| --- | --- | --- |
| 纯文档 | 核对改动链接、命令与源码，`git diff --check` | 产品回归 |
| 纯 UI / 样式 / 单组件 | `npm run check` + 对应的一条浏览器脚本 | flow、recovery、media |
| 前端逻辑（store / 校验 / 路由） | `npm run check` + `npm test` | media |
| 后端 `functions/` | `npm test`（含 handler 契约）+ `npm run check:function` + 重启本地 Function 验证 | 前端浏览器回归 |
| 合并前 | `npm run check` + `npm test` + `npm run test:browser` | media（除非改了出片链路） |

`npm run check` 包含类型检查和生产构建。`npm run test:quick` 跑单测和生产构建，仍需单独满足类型检查。单条浏览器测试用 `node tests/<实际脚本名>`，覆盖和前提见 [接手指南](docs/HANDOVER.md)。合并前集中跑一次完整的常规回归。目标脚本失败时先定位再重跑，区分过期选择器或断言时机与产品行为缺陷。修改 DOM 或行为时同步更新对应测试。真实供应商调用须取得用户明确授权。

## 参考实现：先读源码

- 复刻交互前，先查参考页面的 DOM、CSS 规则和计算样式。
- 验证 CSS `:hover` 用 Playwright `locator.hover()` 或真实鼠标移动。合成 `mouseover` 不触发 CSS `:hover`。
- 偶发成功按不可靠处理，保留设计意图并修复交互缺陷。

## 源码洁净与复用

- 新增函数、组件、类型或常量前，先按业务语义查找现有实现和调用方。行为、异常、副作用和数据作用域一致时优先复用，同一规则优先维护单一来源。跨信任边界的独立校验仍各自执行，并用契约测试核对一致性。
- 只有实际重复和稳定职责才值得抽象。简单的一次性逻辑优先直写。
- 清理本次改动产生的孤儿代码、样式与夹具。既有无关冗余记录后另行处理，保留用户已有改动。
- 删除前核对动态导入、脚本、注册表、运行副作用、迁移和外部调用契约。未使用声明检查仅覆盖局部声明，无引用的导出仍需核查。
- 替换功能时同步检查旧入口、调用方、类型、测试、样式和文档。保留兼容层时写清兼容对象和退役前提，保护校验、安全边界、旧存档字段和仍有效的测试。
- 流程、运行方式、契约或存储边界变更时同步更新现状文档。历史记录标明适用版本，验收结果按实际执行范围报告。

## 项目硬规则

- 一个分支一个 PR。
- 样式全部写在 `src/globals.css`，一行一条规则。
- 不新增第二套变量系统，不绕过 `--site-*` 令牌。
- 不用 PowerShell 读写中文文件，使用编辑工具。
- 提交信息写清改动原因。

## 项目地图：改代码前先看这里

改了目录结构或文件分工，同一轮更新这张地图。地图过期比没有更坑。

### 入口与路由

- `index.html` / `src/main.tsx` —— 入口；挂载 `App`，启动时申请持久存储（图片在 IndexedDB，丢了整块没）。
- `src/App.tsx` —— 唯一路由（hash）：`chat`（主页）/`library[/<seriesId>[/<episodeId>]]`（作品集与剧集页）/`assets[/<seriesId>]`（系列资产）/`settings[/templates]`；侧栏 + 任务托盘。

### 目录分工

| 目录 | 是什么 | 改什么去哪 |
| --- | --- | --- |
| `src/features/` | 页面，按功能分 | 见下表 |
| `src/components/` | 跨页共用小组件 | `JobTray`（任务托盘）、`PageHeader`、`SearchSelect`、`Ui`、`AssetImagePreview`（资产图预览） |
| `components/ui/` | 基础 UI 套件 | 通用控件，别在这里写页面样式 |
| `src/domain/` | 纯类型与规则，不碰 UI、不调接口 | `types.ts` 类型；`series.ts` 系列→集数模型；`validation.ts` 剧本校验（总时长 20–400 秒等）；`assetUsage.ts` 一镜用了哪些资产；`seriesAssetReuse.ts` 系列资产复用 |
| `src/store/` | 状态与持久化 | `studio.ts` 主 store；`schema.ts` zod 存档结构与迁移；`chat.ts` / `jobs.ts` / `media.ts`（图片进 IndexedDB） |
| `src/lib/` | 纯逻辑与接口调用 | 见下表 |
| `src/lib/media/` | FFmpeg 出片 | `timeline` 时间线、`encoder` 编码、`commands` 命令、`inputs` 输入、`archive` 打包 |
| `functions/` | Deno 后端 | `index.ts` 只起服务；`handler.ts` 拿请求处理；`generationRules.ts` 前后端共用的请求限制；`storyboardContract.ts` 分镜 JSON 契约（镜头景别/运镜/角度枚举） |
| `scripts/` | 构建与本地服务脚本 | `build.mjs` / `check-node.mjs` / `dev-services.mjs` / `run-function.mjs` |
| `tests/` | 测试 | `*.test.ts` 单测；`browser-*.mjs` 浏览器测试 |
| `docs/` | 设计记录，不是代码地图 | `DESIGN-SKILLS.md`、`REFACTOR-PLAN.md`、`superpowers/` 下的 plans/specs |
| `public/ffmpeg/` | FFmpeg 核心与许可证文件 | 只升级与合规时动 |

### 页面（`src/features/`）

- `chat/` —— 聊天室：`ChatPage.tsx`；`SaveToSeriesDialog.tsx` 存为系列；`conversion.ts` 小说/剧本转换。
- `episode/` —— 剧集页：`EpisodePage.tsx`；`StoryboardImportDialog.tsx` 分镜 JSON 导入；`SeriesAssetImportDialog.tsx` 从系列资产导入；`StyleSetupDialog.tsx` 风格设定；`generation.ts` 生成调用；`videoBatch.ts` 批量视频生成；`assetForms.ts` 资产表单。
- `projects/` —— 作品集与系列资产：`ProjectsPage.tsx`（系列列表）、`SeriesPage.tsx`（系列内集数）、`SeriesAssetsPage.tsx` / `SeriesAssetGallery.tsx` / `seriesAssets.ts`（系列资产页、画廊与路由）。
- `prompts/` —— 提示词与风格：`TemplatesPage.tsx`、`TemplateEditorPage.tsx`、`StyleLibrary.tsx`。
- `settings/` —— 设置：`ModelsPage.tsx` 模型配置、`ProviderGroups.tsx` 供应商分组。

### 接口与提示词（`src/lib/` 关键文件）

- `api.ts` —— 所有上游模型调用的唯一出口；Key 只在页面内存里，刷新就清。
- `endpoints.ts` —— 端点目录（内置与自定义同一套）与模型映射。
- `models.ts` —— 按能力选模型、生图并发数。
- `pool.ts` —— 共享并发池；429 最多重试 2 次，401/402/403 立即停派。
- `storyboardJson.ts` —— 分镜 JSON 导入校验，本产品唯一的内容入口，校验要严。
- `prompts.ts` / `promptSpec.ts` / `promptBlocks.ts` / `promptScope.ts` / `promptTemplates.ts` —— 提示词体系：块由用户排，渲染由系统拼；全局模板是默认，作品可覆盖某一步。
- `seriesPrompt.ts` —— 系列级提示词组装。
- `skills.ts` —— 内置 Skill（默认启用、不可删除，可编辑、可恢复默认、可开关）。
- `builtinStyles.ts` / `styleLibrary.ts` —— 风格库：出厂常量不随存档走，收藏与自建才进 localStorage。
- `documents.ts` —— 导出文档；`dubbing.ts` —— 配音拼接；`shotAttachments.ts` —— 每镜挂图（三处口径同一处取）。
- `src/globals.css` —— 全部样式，一行一条规则（见硬规则）。

### 数据怎么流

聊天室产出分镜 JSON → `storyboardJson.ts` 校验导入成镜头/资产 → 剧集页 `generation.ts` 经 `api.ts` 调模型生成 → `media/` 导出。系列资产由 `seriesAssetReuse.ts` 复用到各集，剧集页可从系列资产导入。作品与设置在 localStorage，图片与导入音频在 IndexedDB，视频本身不进本地存储。

### 另外两份文档，别混

- `DESIGN.md` —— 视觉设计系统（颜色、字体、组件），不是架构。
- `HANDOVER.md` —— 接手指南（怎么跑、做完什么、没做什么）。
