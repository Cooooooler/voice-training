export default {
  // 同一批文件上的改写必须串行（eslint --fix 后再 prettier --write）：lint-staged 会
  // 并发跑不同 glob 的任务，同一个 TS 文件落在两个 glob 里会互相覆盖。
  // --no-warn-ignored：各包 eslint config 会忽略 *.config.*，避免每次提交刷屏。
  '*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}': [
    'eslint --fix --no-warn-ignored',
    'prettier --ignore-unknown --write',
  ],
  '*.{json,md,css,yml,yaml,html,svg}': 'prettier --ignore-unknown --write',
};
