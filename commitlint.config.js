/**
 * 提交信息门禁。挂点：.husky/commit-msg（本地即时反馈）+ CI 的 PR title job。
 * 规范本身在 scripts/commit-policy.cjs：squash 后真正进历史的是 PR 标题，
 * 两处必须同一份 type 列表与长度上限，不要在这里另写一份。
 * subject 允许中文，因此关掉 subject-case（默认会要求 lower-case）。
 */
const {
  TYPES,
  HEADER_MAX_LENGTH,
  SUBJECT_MAX_LENGTH,
} = require('./scripts/commit-policy.cjs');

module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [2, 'always', TYPES],
    'type-case': [2, 'always', 'lower-case'],
    'type-empty': [2, 'never'],
    'subject-empty': [2, 'never'],
    'subject-max-length': [2, 'always', SUBJECT_MAX_LENGTH],
    // 中文 subject 不适用英文的大小写规则
    'subject-case': [0],
    'header-max-length': [2, 'always', HEADER_MAX_LENGTH],
    'body-max-line-length': [1, 'always', 200],
    'footer-max-line-length': [1, 'always', 200],
  },
};
