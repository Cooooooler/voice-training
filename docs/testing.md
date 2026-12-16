# 测试

测试治理口径：**测试规模随行为增长，不随源文件数增长**。
本文是 voice-training 的测试口径；具体配置在 `vitest.shared.mts`、各包 `vitest.config.*`、`scripts/audit-tests.mjs`。

## 组织原则

- spec 按**能力域**命名，集中在包内 `test/` 目录，不按源文件命名：
  - `packages/core/test/training-program.spec.ts`、`plan-generation.spec.ts`、`progress-stats.spec.ts`、`pitch-detection.spec.ts`
  - `apps/desktop/test/main/app-lifecycle.spec.ts`、`ipc-contract.spec.ts`、`data-storage.spec.ts`、`recording-storage.spec.ts`、`legacy-migration.spec.ts`、`storage-faults.spec.ts`、`preload-bridge.spec.ts`
  - `apps/desktop/test/renderer/state/state-store.spec.ts`
  - `apps/desktop/test/renderer/hooks/pitch-meter.spec.ts`、`practice-timer.spec.ts`、`recording.spec.ts`
  - `apps/desktop/test/renderer/theme/theme.spec.tsx`
  - `apps/desktop/test/renderer/components/app-shell.spec.tsx`、`practice-card.spec.tsx`、`activity-heatmap.spec.tsx`
  - `apps/desktop/test/renderer/pages/today-practice.spec.tsx`、`baseline-assessment.spec.tsx`、`progress-overview.spec.tsx`、`recording-library.spec.tsx`、`training-settings.spec.tsx`
  - `apps/desktop/test/renderer/routing.spec.tsx`（路由表装配冒烟：/ → /today、五个页面路径匹配、页间导航）
- **影子 spec**（与 `src/` 下某个文件同名，如 `storage.test.ts` 跟随 `storage.ts`）是膨胀主因，巡检会拦。只有三种理由才新建/拆分 spec：超过 450 行（硬上限，巡检拦截）；需要不同的环境或 setup（node vs jsdom、模块重置、需要与所在域冲突的文件级 `vi.mock`）；确需独立形态时在文件里写 `audit-allow: shadow-spec` 并说明理由。
- 只有运行时行为的模块才写 spec：小的纯函数/选择器（如 `@vt/core` 的 `selectors.ts` 片段）、常量表、单方法工具（spec < 40 行或 < 3 个 `it`）并进同域 spec；纯类型契约只在 `packages/shared/test/contract.test-d.ts` 锁形状，不另开运行时 spec。
- 不测框架装配、不测纯转发；不提交 `.only` / `.skip` / `.todo`（配置层 `allowOnly: false` 已禁用 only）。
- 已知可复现的产品 bug 可用 `it.fails` 记录，并在上方注释原因与追踪链接（issue 编号）；bug 修好后用例会变红，届时移除 `.fails`。巡检不拦 `.fails`（`scripts/audit-tests.mjs` 只拦 `.only`/`.skip`/`.todo`/`.skipIf`）。
- 合并 spec 时把被合并的来源**整个文件正文**包进一个外层 `describe`：文件级 helper、共享 `let`、`vi.mock` 之后的动态 `import()` 都在文件作用域，只摘 `describe` 块会得到一堆 `ReferenceError`；函数体内 `await import()` 的文件无法安全嵌套，保持独立。断言逐条搬移，不许顺手删减。

## 巡检与基线

- `pnpm test:audit`（= `node scripts/audit-tests.mjs --fail`）自动发现 `apps`/`packages` 下各包的 `test/`，检查：
  - 零断言文件（没有任何 `expect(`）；
  - 聚焦用例 `.only`（含 `it.only.each`、`it.concurrent.only` 等链式修饰）；
  - `.skip` / `.todo` / `.skipIf`；
  - 碎片 spec：< 40 行或 < 3 个 `it`；
  - 超长 spec：> 450 行（按能力域拆分，不豁免）；
  - 影子 spec：spec 文件名 stem 与同包 `src/` 下某个源文件 stem 相同；
  - 单目录 spec 数量预算（默认 14）。
- 存量豁免记在 `scripts/test-audit-baseline.json`：棘轮式基线，每条必须带非空理由（目录预算条目必须是 `{ cap, reason }`），存量消失后要删对应条目，否则 `--fail` 报「基线过期」并退出 1；新违规直接红。
- 不带 `--fail` 时只报告（退出码 0）；`--write-baseline --reason "说明"` 只在明确接受当前全部存量时使用，新增豁免缺理由会拒绝写入。
- 接入点：CI `typecheck` job 的 `Audit tests` 步骤 + `.husky/pre-push`（与 CI 同语义）。

## 编排：根 projects + 共享脚手架

- 根 `vitest.shared.mts` 只收敛逐字重复的部分：`coverageBase`（v8 + `text`/`json-summary`/`json`/`lcov` + `./coverage`）与 `baseTest`（`allowOnly: false`、`restoreMocks: true`、`unstubEnvs: true`、`unstubGlobals: true`——每个用例开始前自动恢复 `vi.spyOn`、`vi.stubEnv` 与 `vi.stubGlobal`）。分域阈值、include/exclude、运行环境留在各包自己的配置里——门禁数字必须能被单独评审。
- 每个 project 有名字，可单跑：
  - `core`（node）：`packages/core/test/**/*.spec.ts`
  - `shared`（typecheck）：`packages/shared/test/**/*.test-d.ts`
  - `desktop-main`（node）：`apps/desktop/test/main/**/*.spec.ts`
  - `desktop-renderer`（jsdom）：`apps/desktop/test/renderer/**/*.spec.{ts,tsx}`
- 根 `vitest.config.mts` 只聚合这些**单测** project，项目列表按 workspace 自动发现（`apps/*`、`packages/*` 下的 `vitest.config.*`），新增包不用改根配置：`pnpm test:projects` / `pnpm test:watch` / `npx vitest --project core`（desktop 子 project 用通配：`--project '*desktop-main*'`）。CI 与 `pnpm test` / `pnpm test:cov` 仍走 turbo 逐包，缓存粒度不变。CI 的 test 矩阵只列有覆盖率门禁的包（desktop/core）；shared 的类型契约由 typecheck job 的 tsc 覆盖，不再单开测试腿。
- 测试里 `@vt/core` 别名到 `packages/core/src/index.ts`，desktop 测试不依赖 core 的 `dist/`（turbo 的任务依赖由根 `turbo.json` 管理）。renderer 测试别名：`@` → `apps/desktop/src/renderer/src`，`@test` → `apps/desktop/test`。
- 共享骨架与根配置用 `.mts`（根 `package.json` 没有 `"type": "module"`），消费方按 `.mjs` 说明符导入 `../../vitest.shared.mjs`（TS 的 `.mjs` → `.mts` 映射）。

### 公共夹具

`apps/desktop/test/support/`（不进覆盖率分母）：

- `setup.ts`：加载 `@testing-library/jest-dom/vitest`、`afterEach(cleanup)`，提供 jsdom 缺失的 `matchMedia` / `ResizeObserver` / `scrollTo` / `scrollIntoView`；每个用例前把系统日期固定为 2026-01-05（只伪造 `Date`，不接管 `setTimeout` 等真实计时器，`waitFor`/`user-event` 不受影响），避免跨午夜或月末/年末跑测时页面断言翻转。
- `utils.tsx`：`renderPage(ui)`（包 `ThemeProvider`）、`installVt(overrides?)`（完整 `window.vt` 假实现）、`resetStores(overrides?)` / `stateWithPlan(overrides?)`。测试里用 `@test/support/utils` 导入（`@test` 别名指向 `apps/desktop/test`）。

主进程夹具在 `apps/desktop/test/main/main-fixture.ts`（随 `tsconfig.node.json` / Node 域 ESLint 走，不进覆盖率分母）：

- `main-fixture.ts`：主进程 spec 的 `test.extend` 夹具 `dataRoot`（`auto: true`）——每个用例 mkdtemp 一份临时根并 `vi.stubEnv('VT_DATA_ROOT', root)`，用例结束 `onCleanup` 里恢复 env 并删目录。主进程 spec 从它导入 `test as it`，用 `it.beforeEach(({ dataRoot }) => ...)` 取根，不再手写 mkdtemp / env 保存恢复 / rm。

## 类型级测试

- 位置：`packages/shared/test/contract.test-d.ts`，用 `expectTypeOf` 锁 `Res<T>` 判别联合、`VTApi` 全部方法签名、`VTState`/`Plan`/`Assessment` 等结构，含负向断言（不得含某字段、分支不可互赋）。
- 开关：`packages/shared/vitest.config.ts` 的 `typecheck: { enabled: true, only: true, include: ['test/**/*.test-d.ts'], tsconfig: './tsconfig.json' }`，本地随 `pnpm test` 的 shared project 跑；CI 不再单开 shared 测试腿——同一份 `.test-d.ts` 已由 typecheck job 的 `tsc --noEmit`（tsconfig include 含 `test`）完整检查，避免重复执行。
- `packages/shared/tsconfig.json` 的 include 必须含 `test`，否则 `pnpm typecheck` 看不到类型测试；换成只有 project references / `files: []` 的 tsconfig 会让类型检查「检查零个文件」而永远绿——改 tsconfig 或 `typecheck.tsconfig` 后确认真的检查到了 `.test-d.ts`。`*.test-d.ts` 是纯类型文件，不参与巡检的碎片/影子判定。
- 验证门禁有效就翻一个期望值——必须立刻红（本仓已用变异测试确认）。

## 覆盖率门槛

- 分母按层全量纳入，不是「已经测过的文件才进分母」：
  - `core`：`src/**/*.ts`（排除测试、`*.d.ts`、barrel `src/index.ts`）。
  - `desktop`：`src/main/**/*.ts`、`src/preload/**/*.ts`、`src/renderer/src/{components,pages,hooks,lib,theme}/**/*.{ts,tsx}`；排除测试、`*.d.ts`、barrel `theme/index.ts`。路由（`routes/`）、`router.tsx`、`main.tsx`、`routeTree.gen.ts` 属入口/生成物，不进分母。
- 阈值（`pnpm test:cov` 未达即失败）：
  - `@vt/core`：lines 96 / statements 95 / functions 100 / branches 88。
  - `@vt/desktop` 全局 80（对齐 Sonar `new_coverage`），另有分域 glob 阈值（2026-12 按实际水位上调后）：

| 域 | lines | statements | functions | branches |
| --- | --- | --- | --- | --- |
| `src/main/**` | 98 | 98 | 98 | 95 |
| `src/preload/**` | 95 | 95 | 95 | 95 |
| `src/renderer/src/components/**` | 98 | 98 | 98 | 95 |
| `src/renderer/src/hooks/**` | 98 | 98 | 98 | 92 |
| `src/renderer/src/lib/**` | 98 | 98 | 98 | 88 |
| `src/renderer/src/pages/**` | 92 | 91 | 90 | 72 |
| `src/renderer/src/theme/**` | 93 | 92 | 92 | 90 |

- 新增同层文件自动进入分母，不需要也不应该手工改 `coverage.include`；不要通过排除文件让门禁变绿，阈值只升不降。

## 已知缺口

- `usePitchMeter.ts`、`ipc.ts` 已达 100%；`storage.ts` 语句/行/函数 100%，只剩 `win32` 大小写折叠的平台分支（每次运行只能覆盖当前平台那一支，跨平台 CI 各覆盖一半）。
- 剩余缺口集中在 `renderer/src/pages` 的条件分支（AssessPage / RecordPage / SettingsPage / TodayPage）与 `store.ts` 的个别分支，属于后续补测方向。
- 路由表本身已由 `routing.spec.tsx` 用 memory history 冒烟（不走 DOM 渲染）；但页面测试仍 mock `@tanstack/react-router` 的 `useNavigate`，路由与 `AppShell`／页面的整体挂载只有 build/typecheck 兜底。
- 没有真实 Electron 进程测试：主进程测试全部 mock `electron`，contextBridge 与 IPC 的真实序列化、启动迁移、关窗前 flush 只验证到 mock 边界；jsdom 也验证不了布局/视觉。这些是"刻意不做"的边界（见下），补的时候单独建 e2e project。

## 环境坑

- **jsdom 31**：没挂到文档上的元素，`getComputedStyle(el)` 相关读数为空串——布局夹具先 `appendChild` 到 `document.body` 再断言。
- **jsdom 会重写 `calc()`**：`(100% - 32px) / 3` 经 DOM 往返后会序列化重排，按字面量断言会假红。
- **Vitest 5**：`clearMocks` 默认开启，`restoreMocks` / `unstubEnvs` / `unstubGlobals` 由 `baseTest` 打开（在**每个用例开始前**恢复，所以 `vi.stubEnv` / `vi.stubGlobal` / `vi.spyOn` 要在 `beforeEach` 或夹具里调用，不要在模块/describe 顶层 stub，也不要直接写 `process.env.X = ...`）；未 await 的异步断言直接失败；`vi.mock` 必须在顶层。`vi.useFakeTimers()` 配 `afterEach(vi.useRealTimers)`。
- **RTL**：setup 已做 `afterEach(cleanup)`；antd/ProComponents 输出 `valueStyle`、`message` 等弃用警告不影响断言。
- **jsdom 缺 API**：`matchMedia` / `ResizeObserver` / `scrollTo` / `scrollIntoView` 由 `test/support/setup.ts` 提供；`URL.createObjectURL` 在录音测试里按需定义并还原。
- **测试写法**：显式从 `vitest` 导入 `describe/expect/vi`（主进程 spec 的 `it` 从 `./main-fixture` 导入）；UI 用 `@testing-library/react` + `user-event`；主进程测试 mock `electron` 并用 `VT_DATA_ROOT` 指向临时目录（`.tmp-ud/` 已忽略）。renderer 测试的系统日期由 `setup.ts` 固定，需要自定义时钟的用例自行 `vi.setSystemTime` 并在 `afterEach` 用 `vi.useRealTimers()` 恢复。

## 刻意不做

- 不引入 browser mode / Playwright：当前套件规模小，UI 行为在 jsdom 里按用户可见行为测；将来做 Electron 级 e2e 时单独建 project，不挤进单测。
- 不引入 codecov 双轨门禁（已有 v8 分域阈值 + Sonar 新代码覆盖率）。
- 不按 `--shard` 分片（单 job 排队/超时出现前没有正收益）。
