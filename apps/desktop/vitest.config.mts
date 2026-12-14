import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rendererSrc = fileURLToPath(
  new URL('./src/renderer/src', import.meta.url),
);
const coreSrc = fileURLToPath(
  new URL('../../packages/core/src/index.ts', import.meta.url),
);

/**
 * 桌面端按运行环境分两个命名 project，环境由目录决定：
 * - desktop-main    ：主进程 / preload（node；真实 fs + electron 打桩）
 * - desktop-renderer：渲染进程（jsdom；React 插件 + @ 别名）
 *
 * 测试直接从源码解析 @vt/core，不依赖其 dist/ 构建产物。
 */
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias: { '@vt/core': coreSrc } },
        test: {
          name: 'desktop-main',
          environment: 'node',
          include: ['src/main/**/*.test.ts', 'src/preload/**/*.test.ts'],
        },
      },
      {
        plugins: [react()],
        resolve: { alias: { '@': rendererSrc, '@vt/core': coreSrc } },
        test: {
          name: 'desktop-renderer',
          environment: 'jsdom',
          include: ['src/renderer/src/**/*.test.{ts,tsx}'],
          setupFiles: ['./src/renderer/src/test/setup.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'json-summary'],
      // 分母按层（逻辑域 + UI 域）全量纳入，不按「已经写了测试的文件」挑。
      // 入口/路由胶水/生成物不属于可测业务逻辑，明确排除。
      include: [
        'src/main/**/*.ts',
        'src/preload/**/*.ts',
        'src/renderer/src/components/**/*.{ts,tsx}',
        'src/renderer/src/pages/**/*.{ts,tsx}',
        'src/renderer/src/hooks/**/*.ts',
        'src/renderer/src/lib/**/*.ts',
        'src/renderer/src/theme/**/*.{ts,tsx}',
      ],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/*.test-d.ts',
        '**/*.d.ts',
        'src/renderer/src/test/**',
        'src/renderer/src/theme/index.ts',
      ],
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 80,
        statements: 90,
      },
    },
  },
});
