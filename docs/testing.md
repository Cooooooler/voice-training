# 测试

方案对齐 lucy 的测试治理方式（F:\project\lucy\AGENTS.md §5）：**测试规模随行为增长，不随源文件数增长**。
本文是 voice-training 的落地版本；具体配置在 `vitest.shared.mts`、各包 `vitest.config.*`、`scripts/audit-tests.mjs`。

## 组织原则

- spec 按**能力域**命名，集中在包内 `test/` 目录，不按源文件命名：
  - `packages/core/test/training-program.spec.ts`、`progress-stats.spec.ts`、`pitch-detection.spec.ts`
  - `apps/desktop/test/main/app-lifecycle.spec.ts`、`ipc-contract.spec.ts`、`data-storage.spec.ts`、`preload-bridge.spec.ts`
  - `apps/desktop/test/renderer/state/state-store.spec.ts`
  - `apps/desktop/test/renderer/hooks/pitch-meter.spec.ts`、`practice-timer.spec.ts`、`recording.spec.ts`
  - `apps/desktop/test/renderer/theme/theme.spec.tsx`
  - `apps/desktop/test/renderer/components/app-shell.spec.tsx`、`practice-card.spec.tsx`、`activity-heatmap.spec.tsx`
  - `apps/desktop/test/renderer/pages/today-practice.spec.tsx`、`baseline-assessment.spec.tsx`、`progress-overview.spec.tsx`、`recording-library.spec.tsx`、`training-settings.spec.tsx`
- **影子 spec**（与 `src/` 下某个文件同名，如 `storage.test.ts` 跟随 `storage.ts`）是膨胀主因，巡检会拦。只有三种理由才新建/拆分 spec：超过 ~450 行；需要不同的环境或 setup（node vs jsdom、模块重置、需要与所在域冲突的文件级 `vi.mock`）；确需独立形态时在文件里写 `audit-allow: shadow-spec` 并说明理由。
- 小 DTO、纯函数、常量表、单方法工具（spec < 40 行或 < 3 个 `it`）不单开文件，并进同域 spec。
- 不测框架装配、不测纯转发；不提交 `.only` / `.skip` / `.todo`（配置层 `allowOnly: false` 已禁用 only）。
- 合并 spec 时把被合并的来源整体包进独立 `describe`，文件级 helper / 共享 `let` / `vi.mock` 留在文件顶层；断言逐条搬移，不许顺手删减。

## 巡检与基线

- `pnpm test:audit`（= `node scripts/audit-tests.mjs --fail`）扫描 `apps/desktop/test`、`packages/core/test`、`packages/shared/test`，检查：
  - 零断言文件（没有任何 `expect(`）；
  - 聚焦用例 `.only`；
  - `.skip` / `.todo`；
  - 碎片 spec：< 40 行或 < 3 个 `it`；
  - 影子 spec：spec 文件名 stem 与同包 `src/` 下某个源文件 stem 相同；
  - 单目录 spec 数量预算（默认 14）。
- 存量豁免记在 `scripts/test-audit-baseline.json`：棘轮式基线，每条必须写理由，存量消失后要删对应条目（否则报「基线过期」）；新违规直接红。
- 不带 `--fail` 时只报告（退出码 0）；`--write-baseline` 只在明确接受当前全部存量时使用。
- 接入点：CI `typecheck` job 的 `Audit tests` 步骤 + `.husky/pre-push`（与 CI 同语义）。

## 编排：根 projects + 共享脚手架

- 根 `vitest.shared.mts` 只收敛逐字重复的部分：`coverageBase`（v8 + `text`/`json-summary`/`json`/`lcov` + `./coverage`）与 `baseTest`（`allowOnly: false`）。分域阈值、include/exclude、运行环境留在各包自己的配置里——门禁数字必须能被单独评审。
- 每个 project 有名字，可单跑：
  - `core`（node）：`packages/core/test/**/*.spec.ts`
  - `shared`（typecheck）：`packages/shared/test/**/*.test-d.ts`
  - `desktop-main`（node）：`apps/desktop/test/main/**/*.spec.ts`
  - `desktop-renderer`（jsdom）：`apps/desktop/test/renderer/**/*.spec.{ts,tsx}`
- 根 `vitest.config.mts` 只聚合这些**单测** project：`pnpm test:projects` / `pnpm test:watch` / `npx vitest --project core`（desktop 子 project 用通配：`--project '*desktop-main*'`）。CI 与 `pnpm test` / `pnpm test:cov` 仍走 turbo 逐包，缓存粒度不变。
- 测试里 `@vt/core` 别名到 `packages/core/src/index.ts`，desktop 测试不依赖 core 的 `dist/`（turbo 的 `^build` 仍保留用于缓存失效）。renderer 测试别名：`@` → `apps/desktop/src/renderer/src`，`@test` → `apps/desktop/test`。
- 共享骨架与根配置用 `.mts`（根 `package.json` 没有 `"type": "module"`），消费方按 `.mjs` 说明符导入 `../../vitest.shared.mjs`（TS 的 `.mjs` → `.mts` 映射）。

### 公共夹具

`apps/desktop/test/support/`（不进覆盖率分母）：

- `setup.ts`：加载 `@testing-library/jest-dom/vitest`、`afterEach(cleanup)`，提供 jsdom 缺失的 `matchMedia` / `ResizeObserver` / `scrollTo` / `scrollIntoView`。
- `utils.tsx`：`renderPage(ui)`（包 `ThemeProvider`）、`installVt(overrides?)`（完整 `window.vt` 假实现）、`resetStores(overrides?)` / `stateWithPlan(overrides?)`。测试里用 `@test/support/utils` 导入（`@test` 别名指向 `apps/desktop/test`）。

## 类型级测试

- 位置：`packages/shared/test/contract.test-d.ts`，用 `expectTypeOf` 锁 `Res<T>` 判别联合、`VTApi` 全部方法签名、`VTState`/`Plan`/`Assessment` 等结构，含负向断言（不得含某字段、分支不可互赋）。
- 开关：`packages/shared/vitest.config.ts` 的 `typecheck: { enabled: true, only: true, include: ['test/**/*.test-d.ts'], tsconfig: './tsconfig.json' }`，随 `pnpm test` 与 CI `shared` 矩阵腿跑（turbo 缓存，不额外开 job）。
- `packages/shared/tsconfig.json` 的 include 必须含 `test`，否则 `pnpm typecheck` 看不到类型测试；`*.test-d.ts` 是纯类型文件，不参与巡检的碎片/影子判定。
- 验证门禁有效就翻一个期望值——必须立刻红（本仓已用变异测试确认）。

## 覆盖率门槛

- 分母按层全量纳入，不是「已经测过的文件才进分母」：
  - `core`：`src/**/*.ts`（排除测试、`*.d.ts`、barrel `src/index.ts`）。
  - `desktop`：`src/main/**/*.ts`、`src/preload/**/*.ts`、`src/renderer/src/{components,pages,hooks,lib,theme}/**/*.{ts,tsx}`；排除测试、`*.d.ts`、barrel `theme/index.ts`。路由（`routes/`）、`router.tsx`、`main.tsx`、`routeTree.gen.ts` 属入口/生成物，不进分母。
- 阈值（`pnpm test:cov` 未达即失败）：
  - `@vt/core`：lines 95 / statements 95 / functions 100 / branches 85。
  - `@vt/desktop` 全局 80（对齐 Sonar `new_coverage`），另有分域 glob 阈值：

| 域 | lines | statements | functions | branches |
| --- | --- | --- | --- | --- |
| `src/main/**` | 90 | 90 | 90 | 85 |
| `src/preload/**` | 90 | 90 | 90 | 90 |
| `src/renderer/src/components/**` | 95 | 95 | 95 | 90 |
| `src/renderer/src/hooks/**` | 95 | 95 | 90 | 75 |
| `src/renderer/src/lib/**` | 95 | 95 | 95 | 85 |
| `src/renderer/src/pages/**` | 90 | 90 | 90 | 70 |
| `src/renderer/src/theme/**` | 90 | 90 | 90 | 85 |

- 新增同层文件自动进入分母，不需要也不应该手工改 `coverage.include`；不要通过排除文件让门禁变绿，阈值只升不降。
- 当前未覆盖的主要是 `usePitchMeter.ts` 的分支、`ipc.ts`/`storage.ts` 的错误分支与页面少量条件分支，属于后续补测方向。

## 环境坑

- **jsdom 31**：没挂到文档上的元素，`getComputedStyle(el)` 相关读数为空串——布局夹具先 `appendChild` 到 `document.body` 再断言。
- **jsdom 会重写 `calc()`**：`(100% - 32px) / 3` 经 DOM 往返后会序列化重排，按字面量断言会假红。
- **Vitest 5**：`clearMocks` 默认开启；未 await 的异步断言直接失败；`vi.mock` 必须在顶层。`vi.useFakeTimers()` 配 `afterEach(vi.useRealTimers)`。
- **RTL**：setup 已做 `afterEach(cleanup)`；antd/ProComponents 输出 `valueStyle`、`message` 等弃用警告不影响断言。
- **jsdom 缺 API**：`matchMedia` / `ResizeObserver` / `scrollTo` / `scrollIntoView` 由 `test/support/setup.ts` 提供；`URL.createObjectURL` 在录音测试里按需定义并还原。

## 刻意不做

- 不引入 browser mode / Playwright：当前套件规模小，UI 行为在 jsdom 里按用户可见行为测；将来做 Electron 级 e2e 时单独建 project，不挤进单测。
- 不引入 codecov 双轨门禁（已有 v8 分域阈值 + Sonar 新代码覆盖率）。
- 不按 `--shard` 分片（单 job 排队/超时出现前没有正收益）。
