import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import tseslint from 'typescript-eslint';

/**
 * core —— 必须先于包级 extends 展开。
 * 提供所有包共用的 JS 基础推荐规则与 TS 解析器/插件；
 * 类型感知规则仍由各包自己的 extends（tseslint / react-x）配置。
 */
export const core = [
  js.configs.recommended,
  {
    // 未使用的 eslint-disable 指令直接报错：ESLint 默认只给 warn，
    // 本地 `pnpm lint` 不会红，只有 CI 的 --max-warnings 0 才拦。
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
    plugins: {
      '@typescript-eslint': tseslint.plugin,
    },
    languageOptions: {
      parser: tseslint.parser,
    },
  },
];

/**
 * prettier —— 必须最后展开。
 * 只关闭与 Prettier 冲突的格式类规则（格式检查统一由 pnpm format:check 负责，
 * ESLint 不再重复执行 prettier/prettier），并统一 TS 常见规则覆盖，
 * 确保包级 extends（tseslint / react-x）产生的规则在这里收敛一致。
 */
export const prettier = [
  eslintConfigPrettier,
  {
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_', // 忽略以 _ 开头的函数参数
          varsIgnorePattern: '^_', // 忽略以 _ 开头的局部变量
          caughtErrorsIgnorePattern: '^_', // 忽略 catch(_e) 里的错误参数
          destructuredArrayIgnorePattern: '^_', // 忽略解构数组中 _ 开头的项
          ignoreRestSiblings: true, // rest 解构时忽略被剔除的兄弟属性
          args: 'after-used', // 只检查「最后一个被使用参数」之后的参数
        },
      ],
    },
  },
];
