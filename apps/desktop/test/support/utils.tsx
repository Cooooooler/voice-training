import { defaultState, vtMeta, vtStore } from '@/lib/store';
import { ThemeProvider } from '@/theme';
import { render, type RenderResult } from '@testing-library/react';
import { buildPlan } from '@vt/core';
import type { VTApi, VTState } from '@vt/shared';
import type { ReactElement } from 'react';
import { vi } from 'vitest';

/** 把两个模块级 store 恢复到「刚启动」的样子，避免用例间串状态。 */
export function resetStores(overrides: Partial<VTState> = {}): void {
  vtStore.setState(() => ({ ...defaultState(), ...overrides }));
  vtMeta.setState(() => ({ loading: false, error: null }));
}

/** 以今天为起点、每天都有训练的 12 周计划，供页面测试直接放进 store。 */
export function stateWithPlan(overrides: Partial<VTState> = {}): VTState {
  const base = defaultState();
  const plan = buildPlan({
    startDate: base.profile.startDate,
    trainingDays: [0, 1, 2, 3, 4, 5, 6],
    minutes: base.profile.minutes,
  });
  return { ...base, plan, ...overrides };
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
        rel: 'W01/a.webm',
        bytes: 1,
      })),
      remove: vi.fn(async () => ({ ok: true as const })),
      read: vi.fn(async () => ({
        ok: true as const,
        data: new Uint8Array(),
        mime: 'audio/webm',
      })),
      openFolder: vi.fn(async () => ({
        ok: true as const,
        dir: '/recordings',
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
      setTitleBarTheme: vi.fn(async () => ({ ok: true as const })),
      ...overrides.window,
    },
  };
  window.vt = api;
  return api;
}
