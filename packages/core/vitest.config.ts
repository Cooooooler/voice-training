import { defineConfig } from 'vitest/config';

/**
 * 纯逻辑包的单测配置：node 环境，测试与源码同目录。
 * 断言与生命周期一律从 'vitest' 显式 import，不注册全局。
 */
export default defineConfig({
  test: {
    name: 'core',
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'json-summary'],
      // 分母只算「已经有单测的纯逻辑模块」；pitch.ts 还没有用例，不进分母
      include: ['src/curriculum.ts', 'src/selectors.ts'],
      exclude: ['**/*.test.*'],
    },
  },
});
