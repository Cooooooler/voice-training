import reactDom from 'eslint-plugin-react-dom';
import reactX from 'eslint-plugin-react-x';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import { core, prettier } from '../../eslint.base.mjs';

export default defineConfig([
  // 全局忽略：构建产物与 router-plugin 生成的路由树
  globalIgnores([
    'out',
    'dist',
    'coverage',
    'src/renderer/src/routeTree.gen.ts',
  ]),

  // 通用核心（JS 推荐规则 + TS 解析器/插件，react-x/react-dom 不含 parser，由 core 提供）
  ...core,

  // 渲染进程：React + react-dom 推荐规则（browser globals，两套 tsconfig 之外只有 web）
  {
    files: [
      'src/renderer/**/*.{ts,tsx}',
      'test/renderer/**/*.{ts,tsx}',
      'test/support/**/*.{ts,tsx}',
    ],
    extends: [
      reactX.configs['recommended-typescript'],
      reactDom.configs.recommended,
    ],
    languageOptions: {
      globals: {
        ...globals.browser,
      },
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: {
          jsx: true,
        },
        project: ['./tsconfig.web.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // 主进程 / preload：纯 Node，无 DOM 全局
  {
    files: [
      'src/main/**/*.ts',
      'src/preload/**/*.ts',
      'test/main/**/*.ts',
      'electron.vite.config.ts',
      'vitest.config.mts',
    ],
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        project: ['./tsconfig.node.json'],
        tsconfigRootDir: import.meta.dirname,
        sourceType: 'module',
      },
    },
  },

  // Prettier 集成（收尾）
  ...prettier,
]);
