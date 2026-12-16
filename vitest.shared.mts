/**
 * 各 workspace 包共用的 Vitest 配置骨架。
 *
 * 只收敛「多份配置逐字重复」的部分：覆盖率 provider/reporter/报告目录，
 * 以及 `allowOnly: false` 这条策略。分域阈值、include/exclude、运行环境一律留在
 * 各包自己的配置里——门禁数字必须能被单独审阅与 review。
 */

/** 覆盖率骨架：provider 与报告位置；各包在此基础上补 include/exclude/thresholds */
export const coverageBase = {
  provider: 'v8' as const,
  // text 给人看；json-summary 供覆盖率汇总；json 给未覆盖行明细；lcov 给 SonarCloud
  reporter: ['text', 'json-summary', 'json', 'lcov'],
  reportsDirectory: './coverage',
};

/**
 * 测试骨架：提交 it.only 会让 CI 只跑被聚焦的用例却仍然全绿，
 * 因此在配置层禁用（Vitest 默认允许），比只在 CI 侧兜底更早生效。
 * restoreMocks / unstubEnvs / unstubGlobals 在每个用例开始前恢复 spy、
 * vi.stubEnv 与 vi.stubGlobal 设过的变量，各 spec 不必再手写恢复逻辑。
 */
export const baseTest = {
  allowOnly: false,
  restoreMocks: true,
  unstubEnvs: true,
  unstubGlobals: true,
};
