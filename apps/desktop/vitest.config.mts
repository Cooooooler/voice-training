import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { baseTest, coverageBase } from '../../vitest.shared.mjs';

const rendererSrc = fileURLToPath(
  new URL('./src/renderer/src', import.meta.url),
);
const testDir = fileURLToPath(new URL('./test', import.meta.url));
const coreSrcDir = fileURLToPath(
  new URL('../../packages/core/src', import.meta.url),
);
const coreAlias = [
  { find: /^@vt\/core$/, replacement: coreSrcDir + '/index.ts' },
  { find: /^@vt\/core\/(.+)$/, replacement: coreSrcDir + '/$1' },
];

/**
 * 桌面端按运行环境分两个命名 project，spec 集中在 test/ 下按能力域命名：
 * - desktop-main    ：test/main/**（node；真实 fs + electron 打桩）
 * - desktop-renderer：test/renderer/**（jsdom；React 插件 + @ / @test 别名）
 *
 * 测试直接从源码解析 @vt/core，不依赖其 dist/ 构建产物。
 */
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias: coreAlias },
        test: {
          name: 'desktop-main',
          ...baseTest,
          environment: 'node',
          include: ['test/main/**/*.spec.ts'],
        },
      },
      {
        plugins: [react()],
        resolve: {
          alias: [
            { find: /^@\/(.*)$/, replacement: rendererSrc + '/$1' },
            { find: /^@test\/(.*)$/, replacement: testDir + '/$1' },
            ...coreAlias,
          ],
        },
        test: {
          name: 'desktop-renderer',
          ...baseTest,
          environment: 'jsdom',
          include: ['test/renderer/**/*.spec.{ts,tsx}'],
          setupFiles: ['./test/support/setup.ts'],
        },
      },
    ],
    coverage: {
      ...coverageBase,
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
        '**/*.spec.{ts,tsx}',
        '**/*.test-d.ts',
        '**/*.d.ts',
        'src/renderer/src/theme/index.ts',
        'src/renderer/src/hooks/use-mobile.ts',
        // shadcn CLI 生成的 registry 源码（vendored 第三方组件）不计入分母；
        // 应用自有原语（PageHeader/Metric/Section/Meter/LoadingState/Motion/confirm/AppOverlays）仍在分母里。
        'src/renderer/src/components/ui/alert.tsx',
        'src/renderer/src/components/ui/badge.tsx',
        'src/renderer/src/components/ui/button.tsx',
        'src/renderer/src/components/ui/calendar.tsx',
        'src/renderer/src/components/ui/card.tsx',
        'src/renderer/src/components/ui/checkbox.tsx',
        'src/renderer/src/components/ui/collapsible.tsx',
        'src/renderer/src/components/ui/dialog.tsx',
        'src/renderer/src/components/ui/dropdown-menu.tsx',
        'src/renderer/src/components/ui/empty.tsx',
        'src/renderer/src/components/ui/field.tsx',
        'src/renderer/src/components/ui/input.tsx',
        'src/renderer/src/components/ui/label.tsx',
        'src/renderer/src/components/ui/pagination.tsx',
        'src/renderer/src/components/ui/popover.tsx',
        'src/renderer/src/components/ui/progress.tsx',
        'src/renderer/src/components/ui/select.tsx',
        'src/renderer/src/components/ui/separator.tsx',
        'src/renderer/src/components/ui/sheet.tsx',
        'src/renderer/src/components/ui/sidebar.tsx',
        'src/renderer/src/components/ui/skeleton.tsx',
        'src/renderer/src/components/ui/slider.tsx',
        'src/renderer/src/components/ui/sonner.tsx',
        'src/renderer/src/components/ui/table.tsx',
        'src/renderer/src/components/ui/tabs.tsx',
        'src/renderer/src/components/ui/textarea.tsx',
        'src/renderer/src/components/ui/toggle-group.tsx',
        'src/renderer/src/components/ui/toggle.tsx',
        'src/renderer/src/components/ui/tooltip.tsx',
      ],
      // 全局 80 是合并门禁下限；各域再单独抬高，避免删掉整组测试后仍靠平均线全绿。
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
        'src/main/**': {
          lines: 98,
          functions: 98,
          branches: 95,
          statements: 98,
        },
        'src/preload/**': {
          lines: 95,
          functions: 95,
          branches: 95,
          statements: 95,
        },
        'src/renderer/src/components/**': {
          lines: 98,
          functions: 98,
          branches: 95,
          statements: 98,
        },
        'src/renderer/src/hooks/**': {
          lines: 98,
          functions: 98,
          branches: 92,
          statements: 98,
        },
        'src/renderer/src/lib/**': {
          lines: 98,
          functions: 98,
          branches: 88,
          statements: 98,
        },
        'src/renderer/src/pages/**': {
          lines: 92,
          functions: 90,
          branches: 72,
          statements: 91,
        },
        'src/renderer/src/theme/**': {
          lines: 93,
          functions: 92,
          branches: 90,
          statements: 92,
        },
      },
    },
  },
});
