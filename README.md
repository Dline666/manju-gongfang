# 漫剧工坊

本地优先的漫剧制作工作台。先在「聊天室」写小说、转剧本、生成分镜 JSON，再选定系列和目标集保存正文或确认导入分镜。在本集工作台编辑资产、参考图、对白和分镜，生成设定图、视频和配音，最后导出 MP4 或含制作文档的素材 ZIP。「系列资产」可跨集查看资产，同系列续集可在本集复用其他集的资产版本。

## 本地启动

在仓库根目录下使用 Node.js `^22.13.0 || >=24.0.0`，分别启动前端和 Deno Function。

```sh
npm ci
npm run dev -- --port 5173 --strictPort
```

打开 `http://127.0.0.1:5173/`。在另一个终端启动 Function：

```sh
npm run dev:function
```

本地启动器先使用 `DENO_PATH` 指定的 Deno 可执行文件，否则查找 Windows 的 npx 缓存。已安装 Deno 且终端能运行 `deno --version` 时，可在 PowerShell 用 `$env:DENO_PATH = (Get-Command deno).Source` 设置路径，再运行启动命令。启动器通过 `--env-file=.env` 加载本地环境配置，并通过 `--watch` 监听 Function 代码。`npm run check:function` 直接调用 `PATH` 上的 `deno`。

Vite 在开发和构建预览中将 `/functions/v1/app` 代理到 `127.0.0.1:8000`。访问 `http://127.0.0.1:5173/functions/v1/app?action=health`，预期返回 `{"ok":true,"data":{"status":"healthy"}}`。健康检查不调用模型。浏览和本地编辑无需模型 Key，模型请求需要运行 Function 并在侧栏「模型配置」选择端点、填写对应 Key。

## 数据和目录

- 作品和非敏感设置保存在当前浏览器的 localStorage（`manju-studio-v1`，作品容器为版本 2），聊天会话另存。图片和音频在 IndexedDB。视频文件只在会话内存中，刷新后原文件需要重新取得或导入。
- API Key 和渠道调用状态仅在内存中保存。Deno Function 负责对接所选模型供应商，作品保存在浏览器中。使用生成能力时，请求所需内容会发给所选供应商。
- `src/App.tsx` 和 `src/features/` 管理路由与工作台，`src/domain/`、`src/store/` 管理系列、剧集和存档，`src/lib/media/` 负责媒体检查、编码和打包，`functions/` 包含 Deno 入口和供应商适配，`tests/` 包含单测及浏览器脚本。

## 构建与验证

| 命令 | 用途 |
| --- | --- |
| `npm run check` / `npm run build` | 前端 TypeScript 检查和生产构建，输出 `dist/` |
| `npm run preview` | 预览 `dist/`，API 仍依赖本地 Function |
| `npm test` | 运行 `tests/*.test.ts`，含 Function handler 契约测试 |
| `npm run test:quick` | 单测和生产构建，跳过独立的 `tsc --noEmit` |
| `npm run check:function` | 用 Deno 检查 `functions/index.ts` |
| `npm run test:browser` | 运行 `package.json` 显式列出的 Playwright 脚本。按改动范围选择单条脚本，通常需要本地 Edge 和 5173 端口 |
| `npm run test:media` | 单独跑真实浏览器编码专项，需要 FFmpeg 运行文件和本地 `dev/test-voice.wav` |

各项覆盖、运行前提和普通回归之外的专项见 [接手指南](docs/HANDOVER.md)。验证范围按 [工程约定](AGENTS.md) 选择。

## FFmpeg 本地运行

浏览器内 MP4 合成需要同源的单线程 FFmpeg WASM。从 `npm ci` 安装的锁定版本 `@ffmpeg/core`（0.12.10）恢复运行文件。Windows CMD 示例：

```cmd
copy /Y "node_modules\@ffmpeg\core\dist\esm\ffmpeg-core.js" "public\ffmpeg\ffmpeg-core.js"
copy /Y "node_modules\@ffmpeg\core\dist\esm\ffmpeg-core.wasm" "public\ffmpeg\ffmpeg-core.wasm"
```

两个运行文件不随 Git 源码提供。做含 FFmpeg 的构建预览时，先复制再构建。`@ffmpeg/ffmpeg` 包装器为 MIT，编译后的 core 为 GPL-2.0-or-later。公开分发前需核对与二进制匹配的源码、构建材料和许可义务。详见 [FFmpeg 来源与许可](public/ffmpeg/SOURCE-AND-LICENSE.txt)。

## 项目文档

- 日常接手、验证和部署材料见 [接手指南](docs/HANDOVER.md)。
- 界面和令牌规范见 [设计规范](DESIGN.md)。
- 各轮历史功能和当时的验收证据见 [历史交付记录](docs/漫剧工坊-交付文档.md)。
- 脚手架来源和样式许可见 [来源说明](PROVENANCE.md) 和 [vendor](vendor/)。
