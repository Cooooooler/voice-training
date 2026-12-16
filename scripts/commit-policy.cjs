/**
 * 提交 / PR 标题规范的单一来源。
 * 消费方：commitlint.config.js（本地 commit-msg 钩子）与
 * scripts/check-pr-title.mjs（CI）。master 只收 squash merge，进历史的那条 commit
 * 用的是 PR 标题，所以两处必须共用同一份语法。
 */
const TYPES = [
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
];

const HEADER_MAX_LENGTH = 120;
const SUBJECT_MAX_LENGTH = 100;

// <type>(<scope>)?: <subject>；type 必须小写且在上表内，scope 可选、不含空白与括号
const HEADER_PATTERN = new RegExp(
  `^(${TYPES.join('|')})(\\([^()\\s]+\\))?!?: \\S`,
);

module.exports = {
  TYPES,
  HEADER_MAX_LENGTH,
  SUBJECT_MAX_LENGTH,
  HEADER_PATTERN,
};
