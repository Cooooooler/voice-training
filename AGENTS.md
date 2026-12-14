# voice-training

跨性别嗓音女性化的 12 周自我训练桌面应用：**全部本地**（无账号、无上传、无网络/端口），Electron + React 19 + Vite 8 + antd 6 + ProComponents + Tailwind 4 + TanStack Router/Store；pnpm + Turborepo monorepo。

## Commands

根目录（`F:\project\voice-training`）执行：

```bash
pnpm install                 # 首次安装；prepare 会装 husky 钩子
pnpm dev                     # electron-vite dev；渲染进程热更新，Vite 端口 8088
pnpm build                   # @vt/core -> dist/，desktop -> apps/desktop/out/
pnpm typecheck               # turbo run typecheck（依赖 ^build）
pnpm test                    # turbo run test（Vitest，逐包）
pnpm test:cov                # 生成各包 coverage/lcov.info（CI 用）
pnpm lint                    # 根配置 + 各包 eslint --fix
pnpm lint:ci                 # 不带 --fix，且 --max-warnings 0（CI 同款）
pnpm format:check            # 全仓 Prettier 检查（CI 门禁；*.md 被忽略）
pnpm clean                   # 删产物、coverage、node_modules、tsbuildinfo
```

单包与运行：

```bash
pnpm --filter @vt/core test          # 纯逻辑单测
pnpm --filter @vt/core build         # 手工跑 desktop 测试/运行前先构建 core
pnpm --filter @vt/desktop test       # node + dom 两个 project
cd apps/desktop && npx electron .    # 启动已构建应用；根目录没有 main
```

环境：Node `22.19.0`（`.nvmrc`）、pnpm `10.33.2`（`packageManager`）；共享依赖版本只走 `pnpm-workspace.yaml` 的 `catalog:`（React/antd/pro-components/Tailwind/Vite/Vitest 等），不要在单包另起版本。

## Layout

- `apps/desktop/` — `@vt/desktop` Electron 应用：`src/main`（窗口/生命周期/IPC/storage）、`src/preload`（唯一桥 `window.vt`）、`src/renderer/src`（React 页面、路由、主题、hooks、store）。
- `packages/core/` — `@vt/core` 纯逻辑：47 个练习与五阶段课程、12 周排程/重排、派生统计、自相关基频检测；tsup 输出 ESM+dts 到 `dist/`。
- `packages/shared/` — `@vt/shared` 纯类型：数据模型与 IPC 契约（`VTState`、`VTApi`、`Res`），只允许 `import type`。
- `scripts/` — 根维护脚本（`clean.mjs`）。`.github/` — CI（`workflows/ci.yml`）与 composite setup action。
- `data/`、`recordings/` — 重构前的老数据根，不是源码；运行期数据在 Electron userData（`%APPDATA%\voice-training`），启动时自动迁移。
- `训练手册.md` — 方法论、练习原理与安全红线；`README.md` — 用户视角的使用说明。

桌面端关键入口：

```text
src/main/index.ts       窗口、安全策略、先迁移再 ensureDirs、关窗前 flush
src/main/ipc.ts         10 条 IPC（state:/rec:/data:/app:info），入参校验
src/main/storage.ts     dataRoot/VT_DATA_ROOT、原子写、备份、迁移、录音路径校验
src/preload/index.ts    contextBridge 暴露 window.vt；不直接暴露 ipcRenderer
src/renderer/src/main.tsx    StrictMode -> ThemeProvider -> RouterProvider
src/renderer/src/router.tsx  hash history；默认落点 #/today
src/renderer/src/routes/     文件式路由；routeTree.gen.ts 由插件生成
src/renderer/src/lib/store.ts vtStore/vtMeta、400ms 防抖、flushNow
src/renderer/src/theme/      主题唯一入口（Provider/tokens/catColor/HEAT）
```

## Conventions

- **类型/路径**：`tsconfig.base.json` 开启 `strict`、`noUnusedLocals/Parameters`。渲染进程别名 `@/*` → `apps/desktop/src/renderer/src/*`（Vite 用 `resolve.tsconfigPaths`，不要另写 alias）；跨包用 `@vt/core`、`@vt/shared`。
- **样式**：只用 antd/ProComponents + Tailwind 4，不引入 styled-components。Tailwind 只管布局（flex/grid/gap/尺寸/间距/定位等）；颜色、字号、行高、阴影必须来自 `@/theme` 的 `catColor`/`HEAT`/antd token/`PAGE_VARS`，业务组件里不写十六进制、不用 Tailwind 调色板类、不用 `text-xs/sm`。antd 样式未分层，会压过 `@layer utilities`；要改 antd/Pro 组件盒模型就外包原生 `div` 或行内 `style`。
- **页面/表格**：五个页面最外层用 `PageContainer`；Assess/Progress/Record 用 `ProTable`，只吃受控 `dataSource`，固定 `search={false}`、`options={false}`、稳定 `rowKey`、按数据量设 `pagination`；不要用 `request`。查组件 API 用 `npx -y @ant-design/cli info <Comp> --format json`。
- **状态/路由**：TanStack Store 是唯一状态源（`vtStore`/`vtMeta`，模块级动作）；写路径统一 `update()`（structuredClone → set → queue），备注等 400ms 防抖，破坏性动作 `saveNow: true`。selector 里不要 `slice()/reverse()` 造新引用。路由用 hash history；`routeTree.gen.ts` 必须提交但禁止手改。
- **进程/IPC 安全**：渲染进程只认 `window.vt`；保持 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`。新通道必须同步改 `ipc.ts`、`preload/index.ts`、`packages/shared` 的 `VTApi`；所有 handler 返回统一的 `Res<T>`（`{ ok: true, ... } | { ok: false, error }`），不能跨 IPC 抛异常。窗口打开、导航、权限请求都已在 `main/index.ts` 收紧（只放行 `media` 和 http(s) 外链）。
- **数据红线**：数据根是 `VT_DATA_ROOT`（仅显式设置时）否则 `app.getPath('userData')`；结构固定 `data/state.json`、`data/state.backup.json`、`recordings/Wxx/*.webm`，`VTState` 字段语义（`v/profile/plan/checkins/assessments/scores`）不可改。所有 state 写盘走 `writeState`（串行、校验 JSON 对象、备份旧文件、tmp+rename）；录音路径必须走 `recordingPath()` 的两段白名单校验。
- **内容红线**：`packages/core/src/curriculum.ts` 的练习 `why/steps/check/caution`、`SAFETY`、`BASELINE_SCRIPT` 是专业内容，不要改写；改课程结构时与 `训练手册.md` 同步。安全提示必须可见（不要折叠或藏 tooltip），文案不得宣称医疗效果。
- **测试**：测试与源码同目录（`*.test.ts` / `*.test.tsx` / `*.dom.test.ts`），显式从 `vitest` 导入 `describe/it/expect/vi`；固定时间用 `vi.useFakeTimers()` + `afterEach` 恢复。`storage` 测试 mock `electron` 并用 `VT_DATA_ROOT` 指向临时目录（`.tmp-ud/` 已忽略）。不提交 `.only/.skip/.todo`；新增并入覆盖率分母的模块要更新对应 `vitest.config` 的 `coverage.include` 并补用例。
- **格式与提交**：Prettier 80 列、单引号、`trailingComma: all`、组织 import、排序 Tailwind 类；`eslint.base.mjs` 中 `core` 先展开、`prettier` 最后展开，未使用变量用 `_` 前缀忽略。Conventional Commits（小写 type，中文 subject 允许，header ≤120、subject ≤100）；用 `pnpm commit` 或手写。提交前钩子跑 lint-staged + lint + typecheck + test。
- **PR 与合并流程**：`master` 只接受 PR，禁止直推（本地 `.husky/pre-push` 拦截，紧急才用 `VT_ALLOW_MASTER_PUSH=1` 放行）。完成改动后：① 从最新 `master` 建分支、提交并 push；② `gh pr create --base master` 发布 PR，描述写清问题/改动/验证证据；③ 监控 PR 的 CI：`gh pr checks <n> --watch`，确认所有必检（聚合项 `CI success`）通过；④ CI 无问题则自主合并并删除临时分支：`gh pr merge <n> --squash --delete-branch`；本地与远端除特殊情况外只保留 `master` 分支；CI 有失败先修复并重新推送，不得带红合并；⑤ 回到 `master` 并拉取最新变动：`git checkout master && git pull --ff-only`。

## Gotchas

- **Electron 启动**：环境里有 `ELECTRON_RUN_AS_NODE=1` 时先 `unset ELECTRON_RUN_AS_NODE`（PowerShell：`Remove-Item Env:ELECTRON_RUN_AS_NODE`），否则报 `Cannot read properties of undefined (reading 'whenReady')`。
- **core 先构建**：`@vt/desktop` 运行时从 `@vt/core` 的 `dist/` 导入；手工跑 desktop 测试/启动前先 `pnpm --filter @vt/core build`（turbo 的 `^build` 会自动做）。typecheck 读源码。
- **锁文件/环境**：CI 用 `pnpm install --frozen-lockfile`；Node/pnpm 版本分别锁在 `.nvmrc` 与 `package.json` 的 `packageManager`/`engines`。共享依赖升级要看 React Compiler bailout 与 electron-vite 三份构建。
- **生成物**：`apps/desktop/src/renderer/src/routeTree.gen.ts` 由 `@tanstack/router-plugin` 生成，已提交（CI typecheck 在 build 前需要它），但被 ESLint/Prettier/Sonar 忽略，禁止手改。`dist/`、`out/`、`release/`、`coverage/`、`.turbo/`、`.tanstack/`、`*.tsbuildinfo` 不入库。
- **数据迁移**：`migrateLegacyData()` 在 `whenReady` 中先于 `ensureDirs()`；只从含 `data/state.json` 的旧根拷贝（copy，不 move；不搬符号链接），目标已有 `state.json` 就跳过；`VT_DATA_ROOT` 生效时不迁移。旧 `data/`、`recordings/` 中的状态和录音被 `.gitignore` 忽略。
- **关窗不丢数据**：渲染进程 `window.__vtFlush` 与 400ms 防抖、`saveNow: true` 必须保留；主进程 `close` 先 `executeJavaScript` 调 flush，1500ms 超时也放行关闭。
- **主题与布局**：`localStorage['vt.theme']` 存裸值（兼容 v2.0，不要直接换回 ahooks 默认 JSON 序列化）。`AppShell` 用 `ProLayout layout="mix"`（关闭 `splitMenus`）是刻意的：当前 pro-components 版本在 `side` 下不渲染页头，页头统计与主题切换会消失。
- **`pnpm clean` 很彻底**：会删各包 `node_modules`、`dist`、`out`、`coverage`、`tsbuildinfo`；跑完需重新 `pnpm install`。`.turbo/` 与 `data/` 不在清理范围。
- **CI 门禁**：`lint`、`typecheck`、`workflows-lint`、`build`、`test`（desktop/core 矩阵）、`sonarqube` 都汇总到唯一必检 `CI success`；改 job 名或新增包时同步 `needs`、测试矩阵和 `sonar-project.properties`。fork PR 拿不到 secret 会导致 SonarCloud 腿红，当前只接受同仓分支 PR。
