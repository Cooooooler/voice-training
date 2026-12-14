# 测试架构

面向本仓的 Vitest 方案：**按运行环境分命名 project、测试与源码同目录、覆盖率按层全量纳入、阈值做门禁**。
不追求照搬大仓的矩阵/分片/browser mode——本仓只有两个可执行包，保持每个 project 一眼能懂。

## 分层与 project

| project | 运行环境 | 测试位置 | 配置 |
| --- | --- | --- | --- |
| `core` | node | `packages/core/src/**/*.test.ts` | `packages/core/vitest.config.ts` |
| `shared` | tsc 类型检查 | `packages/shared/src/**/*.test-d.ts` | `packages/shared/vitest.config.ts` |
| `desktop-main` | node | `apps/desktop/src/main/**/*.test.ts`、`src/preload/**/*.test.ts` | `apps/desktop/vitest.config.mts` |
| `desktop-renderer` | jsdom | `apps/desktop/src/renderer/src/**/*.test.{ts,tsx}` | 同上 |

- **环境由目录决定**，不再使用 `.dom.test.ts` 后缀；文件统一 `*.test.ts(x)`。
- 根 `vitest.config.mts` 只做 projects 聚合：`pnpm test:projects` / `pnpm test:watch` / `npx vitest --project core`（desktop 的子 project 用通配：`--project '*desktop-main*'`）。
- `pnpm test` / `pnpm test:cov` 仍走 turbo 逐包执行，保留逐包任务缓存；CI 也按包分腿。
- 测试中 `@vt/core` 别名到 `packages/core/src/index.ts`，desktop 测试不依赖 core 的 `dist/`，本地不用先构建；turbo 的 `^build` 依赖仍保留用于缓存失效。

## 各层测试手段

- **core**：纯函数直测；时间相关用 `vi.useFakeTimers()` + `afterEach` 恢复；合成确定性的音频缓冲覆盖基频检测。
- **desktop-main**：mock `electron`（`vi.mock` + `vi.hoisted`）+ 真实临时目录；`storage` 测试用 `VT_DATA_ROOT` 指向 `mkdtemp` 目录；preload 测试断言 `contextBridge.exposeInMainWorld('vt', api)` 与 10 条通道/参数。
- **desktop-renderer 逻辑**：store / hooks 用 React `act` + `createRoot` 或 RTL；模块级 store 用 `resetStores` 隔离，`initFromDisk` 这类一次性初始化用独立文件 + `vi.resetModules()`。
- **desktop-renderer UI**：`@testing-library/react` + `@testing-library/jest-dom` + `@testing-library/user-event`，按用户可见文案/角色查询，不锁样式类名（颜色断言只用于 Heatmap 这类以颜色表达状态的组件）。
- **shared**：`expectTypeOf` 纯类型断言，锁住 `Res<T>` 判别联合、`VTApi` 方法签名、`VTState` 等结构，含负向断言。

### 公共夹具

`apps/desktop/src/renderer/src/test/`（不进覆盖率分母）：

- `setup.ts`：加载 jest-dom matchers；`afterEach(cleanup)`；提供 jsdom 缺失的 `matchMedia` / `ResizeObserver` / `scrollTo` / `scrollIntoView`。
- `utils.tsx`：
  - `renderPage(ui)`：包一层 `ThemeProvider`（antd ConfigProvider + App，`message`/`modal` 可用）。
  - `installVt(overrides?)`：完整的 `window.vt` 假实现，个别方法按需覆写。
  - `resetStores(overrides?)` / `stateWithPlan(overrides?)`：恢复 `vtStore`/`vtMeta`，或灌入以今天为起点的 12 周计划。

## 覆盖率口径（门禁）

分母按层全量纳入，**不是**「已经测过的文件才进分母」：

- `core`：`src/**/*.ts`（排除测试、`*.d.ts`、barrel `src/index.ts`）。
- `desktop`：`src/main/**/*.ts`、`src/preload/**/*.ts`、`src/renderer/src/{components,pages,hooks,lib,theme}/**/*.{ts,tsx}`；排除测试、`*.d.ts`、`renderer/src/test/**` 与 barrel `theme/index.ts`。路由文件（`routes/`）、`router.tsx`、`main.tsx`、`routeTree.gen.ts` 属入口/生成物，不进分母。
- 阈值（`pnpm test:cov` 未达即失败）：

| 包 | lines | statements | functions | branches |
| --- | --- | --- | --- | --- |
| `@vt/core` | 95 | 95 | 100 | 85 |
| `@vt/desktop` | 90 | 90 | 90 | 80 |

- 新增同层文件自动进入分母，不需要也不应该手工改 `coverage.include`；不要通过排除文件来让门禁变绿，阈值只升不降。
- 已知现状（`@vt/desktop`）：`usePitchMeter.ts` 的 64% 分支、`ipc.ts`/`storage.ts` 的错误分支是主要未覆盖点，也是后续补测方向。

## 刻意不做

- 不引入 browser mode / Playwright：当前套件规模小，UI 行为在 jsdom 里按用户可见行为测；将来若要做 Electron 级 e2e，单独建 project，不挤进单测。
- 不引入 codecov 双轨门禁（已有 v8 分域阈值 + Sonar 新代码覆盖率）。
- 不按 `--shard` 分片（单 job 排队/超时出现前没有正收益）。

## 新增测试的检查单

1. 测试放在源码旁边，文件名 `*.test.ts`（renderer 可 `.test.tsx`）；主进程/preload 不要用 DOM 全局；renderer 测试不要 import node 专属 API。
2. 显式从 `vitest` 导入 `describe/it/expect/vi`；不注册 globals。
3. 用了 `vi.useFakeTimers()` 就在 `afterEach` 里 `vi.useRealTimers()`；用了 `window.vt` 就 `installVt()`；用了模块级 store 就 `resetStores()`。
4. 不提交 `.only/.skip/.todo`；不写依赖真实 wait/sleep 的用例。
5. 改 `VTApi`/`Res` 时同步 `packages/shared/src/contract.test-d.ts`；改覆盖率口径或阈值时同步本文件与 `AGENTS.md`。
