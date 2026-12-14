import { defineConfig } from 'vitest/config';
import { baseTest } from '../../vitest.shared.mjs';

// 纯类型包只有类型级契约测试（test/ 下的 *.test-d.ts），由 tsc 检查，不产生运行时用例。
export default defineConfig({
  test: {
    name: 'shared',
    ...baseTest,
    typecheck: {
      enabled: true,
      only: true,
      include: ['test/**/*.test-d.ts'],
      tsconfig: './tsconfig.json',
    },
  },
});
