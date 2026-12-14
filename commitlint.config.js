/**
 * 提交信息门禁。挂点：.husky/commit-msg（本地）+ CI 的 lint 之外不重复跑。
 *
 * 仓库约定（AGENTS.md）：中文说明 + `feat:`/`fix:`/`chore:`/`docs:`/`refactor:` 前缀，
 * 一个 PR 一件事。subject 允许中文，因此关掉 subject-case（默认会要求 lower-case）。
 */
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      [
        'feat',
        'fix',
        'docs',
        'style',
        'refactor',
        'perf',
        'test',
        'chore',
        'ci',
        'revert',
      ],
    ],
    'type-case': [2, 'always', 'lower-case'],
    'type-empty': [2, 'never'],
    'subject-empty': [2, 'never'],
    'subject-max-length': [2, 'always', 100],
    // 中文 subject 不适用英文的大小写规则
    'subject-case': [0],
    'header-max-length': [2, 'always', 120],
    'body-max-line-length': [1, 'always', 200],
    'footer-max-line-length': [1, 'always', 200],
  },
};
