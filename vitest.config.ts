import { defineConfig } from 'vitest/config';

/**
 * 本地统一入口：把各 workspace 包的**单测**配置聚合成 projects。
 *
 * 用途只有一个——按需跑、统一报告。CI 与 pnpm test 仍走 turbo 逐包执行，
 * 缓存粒度不变。
 */
export default defineConfig({
  test: {
    projects: [
      'apps/desktop/vitest.config.mts',
      'packages/core/vitest.config.ts',
    ],
  },
});
