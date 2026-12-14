import { defineConfig } from 'vitest/config';

/**
 * 纯逻辑包：node 环境，测试与源码同目录。
 * 覆盖率分母是 src 下全部运行时代码（barrel index.ts 除外），新增模块自动纳入。
 */
export default defineConfig({
  test: {
    name: 'core',
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'json-summary'],
      include: ['src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.d.ts', 'src/index.ts'],
      thresholds: {
        lines: 95,
        functions: 100,
        branches: 85,
        statements: 95,
      },
    },
  },
});
