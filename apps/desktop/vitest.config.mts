import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rendererSrc = fileURLToPath(
  new URL('./src/renderer/src', import.meta.url),
);

/**
 * 桌面端按「运行环境」分两个 project，不是按目录分包：
 * - node：主进程 storage/ipc（真实 fs，electron 打桩）
 * - dom ：渲染进程里会碰 window 的模块（jsdom）
 *
 * 断言与生命周期一律从 'vitest' 显式 import，不注册全局。
 */
export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/main/**/*.test.ts'],
        },
      },
      {
        plugins: [react()],
        resolve: { alias: { '@': rendererSrc } },
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: [
            'src/renderer/src/**/*.test.tsx',
            'src/renderer/src/**/*.dom.test.ts',
          ],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'json-summary'],
      // 分母只算「已经有单测的模块」：没测过的模块不进分母，
      // 否则数字只反映「还没写」，不反映「写得对不对」。
      include: [
        'src/main/storage.ts',
        'src/main/ipc.ts',
        'src/main/index.ts',
        'src/renderer/src/lib/recordings.ts',
        'src/renderer/src/hooks/usePitchMeter.ts',
      ],
      exclude: ['**/*.test.*'],
    },
  },
});
