import { clearPendingRecordFocus } from '@/lib/record-focus';
import {
  courseRecordingsStore,
  defaultState,
  vtMeta,
  vtStore,
} from '@/lib/store';
import { ThemeProvider } from '@/theme';
import { render, type RenderResult } from '@testing-library/react';
import { buildPlan, isDayDone, pendingDay, todayISO } from '@vt/core';
import type {
  Assessment,
  Checkin,
  Plan,
  PlanDay,
  Scores,
  VTApi,
  VTState,
} from '@vt/shared';
import type { ReactElement } from 'react';
import { vi } from 'vitest';

/** 把两个模块级 store 恢复到「刚启动」的样子，避免用例间串状态。 */
export function resetStores(overrides: Partial<VTState> = {}): void {
  vtStore.setState(() => ({ ...defaultState(), ...overrides }));
  vtMeta.setState(() => ({ loading: false, error: null }));
  courseRecordingsStore.setState(() => []);
  clearPendingRecordFocus();
}

export const TEST_SCORES: Scores = {
  size: 60,
  pitch: 70,
  melody: 50,
  artic: 55,
  comfort: 65,
};

export interface TestPlanOptions {
  /** 默认今天；提交基线当天就是第 1 天 */
  startDate?: string;
  /** 每周允许休息（未完成）的天数 1..6，默认 2 */
  restDays?: number;
  minutes?: number;
  scores?: Scores;
  round?: number;
}

/** 造一条本轮第 1 天的计划：默认 startDate=今天 → 今天就是待完成日。 */
export function buildTestPlan(opts: TestPlanOptions = {}): Plan {
  const base = defaultState();
  return buildPlan({
    startDate: opts.startDate ?? todayISO(),
    restDays: opts.restDays ?? base.profile.restDays,
    minutes: opts.minutes ?? base.profile.minutes,
    scores: opts.scores ?? TEST_SCORES,
    round: opts.round ?? 1,
  });
}

/** 把若干日期记为本轮「实际完成练习」的日期（写入 plan.practiced），用于连续练习/强制休息相关夹具。 */
export function practiceDays(state: VTState, dates: string[]): VTState {
  const plan = state.plan;
  if (!plan) return state;
  const merged = [...new Set([...(plan.practiced ?? []), ...dates])].sort();
  return { ...state, plan: { ...plan, practiced: merged } };
}

/** 带一条今天为待完成日的计划；可覆写任意状态字段（含 plan）。 */
export function stateWithPlan(overrides: Partial<VTState> = {}): VTState {
  const base = defaultState();
  const plan = buildTestPlan({ scores: TEST_SCORES });
  return {
    ...base,
    plan,
    scores: null,
    ...overrides,
  };
}

/** 待完成日的练习项全部勾完（当天可复评）。 */
export function stateWithDayDone(overrides: Partial<VTState> = {}): VTState {
  const state = stateWithPlan(overrides);
  const day = pendingDay(state.plan);
  if (!day) return state;
  const ck: Checkin = {
    done: day.items.map((i) => i.id),
    note: '',
    round: state.plan?.round ?? state.round,
  };
  return { ...state, checkins: { ...state.checkins, [day.date]: ck } };
}

/** 判断某状态是否已把待完成日勾完（页面测试断言用）。 */
export function pendingDone(state: VTState): boolean {
  const day = pendingDay(state.plan);
  return Boolean(
    day && isDayDone(day, day ? state.checkins[day.date] : undefined),
  );
}

/** 直接注入「已完成」夹具：旧勾选项没有课程录音，只用于验证读取侧的展示与统计。 */
export function seedCourseDone(
  state: VTState,
  date: string,
  itemIds: string[],
): VTState {
  const ck: Checkin = state.checkins[date] ?? { done: [], note: '' };
  const done = [...new Set([...ck.done, ...itemIds])];
  return {
    ...state,
    checkins: {
      ...state.checkins,
      [date]: { ...ck, done, round: state.plan?.round ?? state.round },
    },
  };
}

/** 把某个训练日的全部练习项注入完成态（只用于页面读取侧夹具）。 */
export function seedDayDone(state: VTState, day: PlanDay): VTState {
  return seedCourseDone(
    state,
    day.date,
    day.items.map((i) => i.id),
  );
}

/** 一条评估记录夹具，默认绑定当前轮的第 1 天。 */
export function makeAssessment(
  overrides: Partial<Assessment> = {},
): Assessment {
  return {
    kind: 'review',
    at: new Date(2026, 0, 5, 9, 0).getTime(),
    date: todayISO(),
    round: 1,
    dayIndex: 1,
    week: 1,
    self: TEST_SCORES,
    f0: 210,
    goals: ['日常对话'],
    note: '测试评估',
    recording: 'R01/W01/D001-test.webm',
    ...overrides,
  };
}

/** 页面依赖主题上下文；TooltipProvider、toast 与确认框宿主由 ThemeProvider 统一挂载。 */
export function renderPage(ui: ReactElement): RenderResult {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

interface VtOverrides {
  info?: VTApi['info'];
  state?: Partial<VTApi['state']>;
  rec?: Partial<VTApi['rec']>;
  data?: Partial<VTApi['data']>;
  window?: Partial<VTApi['window']>;
  notify?: Partial<VTApi['notify']>;
}

/** 构造一份完整的 window.vt 假实现，个别方法按需覆写。 */
export function installVt(overrides: VtOverrides = {}): VTApi {
  const api: VTApi = {
    info:
      overrides.info ??
      vi.fn(async () => ({
        ok: true as const,
        root: '/data',
        version: 'test',
      })),
    state: {
      load: vi.fn(async () => ({ ok: true as const, state: null })),
      save: vi.fn(async () => ({ ok: true as const, savedAt: 1 })),
      ...overrides.state,
    },
    rec: {
      list: vi.fn(async () => ({ ok: true as const, items: [] })),
      save: vi.fn(async () => ({
        ok: true as const,
        rel: 'R01/W01/a.webm',
        bytes: 1,
      })),
      saveBaseline: vi.fn(async () => ({
        ok: true as const,
        rel: '基线录音/基线录音.webm',
        bytes: 1,
      })),
      remove: vi.fn(async () => ({ ok: true as const })),
      commit: vi.fn(async () => ({ ok: true as const })),
      discard: vi.fn(async () => ({ ok: true as const })),
      sweep: vi.fn(async () => ({
        ok: true as const,
        removed: 0,
        committed: 0,
      })),
      read: vi.fn(async () => ({
        ok: true as const,
        data: new Uint8Array(),
        mime: 'audio/webm',
      })),
      openFolder: vi.fn(async () => ({
        ok: true as const,
        dir: '/recordings',
      })),
      aiList: vi.fn(async () => ({ ok: true as const, items: [] })),
      aiSave: vi.fn(async () => ({ ok: true as const, analyzedAt: 1 })),
      courseList: vi.fn(async () => ({ ok: true as const, items: [] })),
      courseSave: vi.fn(async () => ({
        ok: true as const,
        rel: 'R01/W01/course.webm',
        bytes: 1,
      })),
      ...overrides.rec,
    },
    data: {
      openFolder: vi.fn(async () => ({ ok: true as const, dir: '/data' })),
      exportJson: vi.fn(async () => ({
        ok: true as const,
        path: '/data/export.json',
      })),
      resetAll: vi.fn(async () => ({ ok: true as const })),
      ...overrides.data,
    },
    window: {
      minimize: vi.fn(async () => ({ ok: true as const })),
      toggleMaximize: vi.fn(async () => ({ ok: true as const })),
      close: vi.fn(async () => ({ ok: true as const })),
      isMaximized: vi.fn(async () => ({
        ok: true as const,
        maximized: false,
      })),
      onMaximizedChange: vi.fn(() => () => undefined),
      ...overrides.window,
    },
    notify: {
      aiDone: vi.fn(async () => ({ ok: true as const })),
      ...overrides.notify,
    },
  };
  window.vt = api;
  return api;
}
