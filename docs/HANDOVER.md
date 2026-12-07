# 漫剧工坊 · 当前接手指南

## 当前工作流

1. 在「作品集」建立系列和剧集。「聊天室」支持生成小说、小说生剧本、剧本生分镜 JSON。发送转换请求前确认目标集。「保存到系列」只保存文本，不会写入或覆盖镜头。
2. 在聊天结果点「导入分镜」，也可从本集页粘贴或上传纯 JSON。核对目标、分镜校验和资产匹配预览后再写入。有多个可复用版本时，先选版本或按分镜新建。输出契约、导入校验与生成限制分别见 [`functions/storyboardContract.ts`](../functions/storyboardContract.ts)、[`src/lib/storyboardJson.ts`](../src/lib/storyboardJson.ts) 和 [`functions/generationRules.ts`](../functions/generationRules.ts)。
3. 本集工作台负责编辑资产、参考图、对白与连续性，以及生成设定图、视频和配音。「系列资产」展示各集已有资产，「从系列资产库导入」把选中的版本带入本集，各集可继续独立编辑。
4. 本集页顶栏的「导出作品」提供本地 MP4 合成和素材 ZIP。ZIP 包含制作文档和字幕，并在打包前检查素材完整性。文档的生成提示词反映导出时设置，不能用于还原历史请求。

## 启动与定位

安装、双终端启动、健康地址和 FFmpeg 文件恢复方式见 [README](../README.md)。一般开发优先用两个前台终端，容易看到 Vite 与 Deno 输出。只在需要分离进程时使用 `node scripts/dev-services.mjs start` / `status` / `stop`。该辅助脚本以 Windows 为主，`start` 只有找到 Windows 的 npx 缓存中的 Deno 才会启动 Function 包装器，单设 `DENO_PATH` 无法通过这项预检。启停前先确认端口归属，避免开两套服务。

- 路由和导航从 [`src/App.tsx`](../src/App.tsx) 看起。系列和集走 `#/library`，图库走 `#/assets`，设置走 `#/settings` 和 `#/settings/templates`。
- 聊天与导入分别看 [`src/features/chat/`](../src/features/chat/) 和 [`StoryboardImportDialog.tsx`](../src/features/episode/StoryboardImportDialog.tsx)。系列资产复用规则在 [`seriesAssetReuse.ts`](../src/domain/seriesAssetReuse.ts)，生成任务在 [`src/features/episode/`](../src/features/episode/)。
- 存档兼容看 [`src/store/schema.ts`](../src/store/schema.ts)。`manju-studio-v1` 是存储键，容器当前是 `version: 2`，仍支持 v1 作品迁移。模板以全局默认和系列覆盖为主，并兼容旧数据。API Key 不随存档，图片与音频存 IndexedDB，视频本体及时导出。
- 当前文本生成主流程走 `chat`。旧 `screenplay`、`director`、分类提取与 `contracts` 仍有 handler 契约或兼容用途，旧模板内容也有备份和迁移路径。付费提交若结果未知，保留状态且不自动重发。

## 按改动范围验证

遵循 [工程约定](../AGENTS.md)。`npm run test:quick` 没有独立类型检查，改前端逻辑时仍需覆盖 `npm run check` 与 `npm test`。`npm test` 包含 handler 契约测试，Function 自身的 Deno 类型检查用 `npm run check:function`。

`npm run test:browser` 顺序运行 [`package.json`](../package.json) 列出的脚本。多数脚本期望 Vite 在 `127.0.0.1:5173`，并使用本机 Edge（有些脚本写死 Windows 安装路径，有些用 `msedge` 通道）。建议按 README 启动双服务，具体脚本有自己的起服与模拟逻辑。常规浏览器脚本在需要测试模型请求时使用模拟，不需要真实付费 Key。以下是常见定位入口：

| 改动 | 脚本及覆盖内容 |
| --- | --- |
| 主流程、恢复 | `browser-flow.mjs` 覆盖聊天室、作品集、分镜导入与本集工作台，`browser-recovery.mjs` 覆盖未知提交、刷新恢复与存储异常 |
| 资产 | `browser-series-assets.mjs` 看系列图库与跨集操作，`browser-assets-dialog.mjs` 看本集卡片与分类详情，`browser-asset-reference.mjs` / `browser-asset-copy.mjs` 分别检查参考图发送和复制 |
| 自定义端点 | `browser-endpoints.mjs` 检查请求参数、删除及恢复内置端点等，`browser-endpoint-timeout.mjs` 检查模拟超时的界面提示 |
| 模板、服务不可达 | `browser-default-templates.mjs` 检查规则保存与旧模板备份，`browser-image-templates.mjs` 检查设定图通用规则与品类差异，`browser-backend-down.mjs` 检查模拟本地 Function 不可达 |

表格后两行的五个脚本不在默认套件，按需用 `node tests/<脚本名>` 单跑。旧资产与模型脚本的整套覆盖已拆到多个测试中，不能用某一条脚本代替历史验收。

`npm run test:media` 是单列的真实浏览器编码专项。需要同源 FFmpeg 运行文件和本机 `dev/test-voice.wav`（仓库不提供），会写 `dev/test-film.mp4` 与 `dev/test-materials.zip`。`browser-media-missing.mjs` 检查本地素材丢失提示，属于默认浏览器套件。

`tests/live-custom-endpoint.mjs` 是依赖真实凭据和上游的旧手动脚本，可能产生费用，界面步骤也已过时。常规验证跳过该脚本。真实供应商联调须事先明确范围并取得用户授权。

## 发布材料与历史记录

Vite 构建输出为 `dist/`，Deno 部署入口为 `functions/index.ts`；仓库中的 [站点描述符](../.漫剧工坊.qoder.site) 记录本地设计工作台。后续确需 Qoder Sites 发布时，先核实站点绑定、实际构建材料、FFmpeg 公开分发条件和发布权限。仅按用途准备 `dist/` 与 `functions/`，核实线上路径、同源健康检查和实际发布状态。构建、健康检查和模拟测试分别只证明各自覆盖的部分，当前文档不记录新的真实模型验收或上线结论。

旧交接、早期交付和重构计划保留为当时记录。旧镜数、时长、门禁、测试数字和本机样片仅适用于对应历史版本。参阅 [历史交接](HANDOVER-HISTORY.md)、[历史交付](漫剧工坊-交付文档.md) 与 [历史重构计划](REFACTOR-PLAN.md)。
