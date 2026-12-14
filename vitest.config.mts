import { defineConfig } from 'vitest/config';

/**
 * 本地统一入口：把各 workspace 包的测试配置聚合成 projects。
 *
 * 用途：`pnpm test:projects` / `pnpm test:watch` 一次跑全仓，或
 * `npx vitest --project core` 按 project 选跑。CI 与 `pnpm test` 仍走 turbo
 * 逐包执行；覆盖率门禁在包内运行（`pnpm test:cov`）时生效。
 */
export default defineConfig({
  test: {
    projects: [
      'packages/core/vitest.config.ts',
      'packages/shared/vitest.config.ts',
      'apps/desktop/vitest.config.mts',
    ],
  },
});
