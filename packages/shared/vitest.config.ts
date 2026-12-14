import { defineConfig } from 'vitest/config';

/**
 * 纯类型包只有类型级契约测试（*.test-d.ts），由 tsc 检查，不产生运行时用例。
 */
export default defineConfig({
  test: {
    name: 'shared',
    typecheck: {
      enabled: true,
      only: true,
      include: ['src/**/*.test-d.ts'],
      tsconfig: './tsconfig.json',
    },
  },
});
