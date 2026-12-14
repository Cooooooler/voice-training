/**
 * conventional-changelog 的分节映射（`pnpm changelog` 用）。
 *
 * 注意：conventional-changelog-cli 已被上游标记 deprecated，但上游的库
 * （conventional-changelog@8）没有发 CLI 包，也没有等价的维护中替代品。
 * 这里沿用 CLI 生成 CHANGELOG.md；真要换工具是另一件事，别半途混用。
 */
module.exports = {
  types: [
    { type: 'feat', section: '新功能' },
    { type: 'fix', section: '缺陷修复' },
    { type: 'perf', section: '性能优化' },
    { type: 'refactor', section: '代码重构' },
    { type: 'docs', section: '文档更新' },
    { type: 'test', section: '测试' },
    { type: 'chore', section: '构建/工具', hidden: true },
    { type: 'ci', section: '持续集成', hidden: true },
    { type: 'style', section: '代码格式', hidden: true },
  ],
  commitUrlFormat: '{{host}}/{{owner}}/{{repository}}/commit/{{hash}}',
  compareUrlFormat:
    '{{host}}/{{owner}}/{{repository}}/compare/{{previousTag}}...{{currentTag}}',
};
