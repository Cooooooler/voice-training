import { defineConfig } from 'vitest/config';
import { baseTest, coverageBase } from '../../vitest.shared.mjs';

/**
 * 纯逻辑包：node 环境；spec 集中在 test/，按能力域命名。
 * 覆盖率分母是 src 下全部运行时代码（barrel index.ts 除外），新增模块自动纳入。
 */
export default defineConfig({
  test: {
    name: 'core',
    ...baseTest,
    environment: 'node',
    include: ['test/**/*.spec.ts'],
    coverage: {
      ...coverageBase,
      include: ['src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.spec.ts', '**/*.d.ts', 'src/index.ts'],
      thresholds: {
        lines: 95,
        functions: 100,
        branches: 85,
        statements: 95,
      },
    },
  },
});
