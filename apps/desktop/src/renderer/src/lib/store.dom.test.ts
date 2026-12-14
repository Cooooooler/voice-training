import type { VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDay,
  defaultState,
  flushNow,
  markAll,
  setNote,
  submitAssessment,
  toggleItem,
  vtMeta,
  vtStore,
} from './store';

// store 只在 initFromDisk/flushNow 里碰 window，所以这里给一个假 window 就够跑纯逻辑
const save = vi.fn(async () => ({ ok: true as const }));
vi.stubGlobal('window', {
  addEventListener: vi.fn(),
  vt: {
    state: {
      save,
      load: vi.fn(async () => ({ ok: true as const, state: null })),
    },
  },
});

const DAY = '2026-01-05';

function savedSnapshot(index: number): VTState {
  const call = save.mock.calls[index] as unknown as [VTState];
  return call[0];
}

beforeEach(() => {
  vi.useFakeTimers();
  save.mockClear();
  vtStore.setState(() => defaultState());
  vtMeta.setState(() => ({ loading: false, error: null }));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('打卡动作', () => {
  it('勾选会写入 checkins 并立即落盘（不等防抖）', async () => {
    toggleItem(DAY, 'w1d1-1', true);
    expect(vtStore.state.checkins[DAY].done).toEqual(['w1d1-1']);

    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
    expect(savedSnapshot(0).checkins[DAY].done).toEqual(['w1d1-1']);
  });

  it('取消勾选只摘掉对应项', () => {
    toggleItem(DAY, 'a', true);
    toggleItem(DAY, 'b', true);
    toggleItem(DAY, 'a', false);
    expect(vtStore.state.checkins[DAY].done).toEqual(['b']);
  });

  it('markAll 与已有的勾选去重', () => {
    toggleItem(DAY, 'x', true);
    markAll({
      date: DAY,
      weekIndex: 1,
      items: [
        { id: 'x', min: 5 },
        { id: 'y', min: 5 },
      ],
    } as never);
    expect(vtStore.state.checkins[DAY].done).toEqual(['x', 'y']);
  });

  it('clearDay 清空勾选但保留当天备注', () => {
    toggleItem(DAY, 'x', true);
    setNote(DAY, '今天嗓子有点干');
    clearDay(DAY);
    expect(vtStore.state.checkins[DAY]).toEqual({
      done: [],
      note: '今天嗓子有点干',
    });
  });
});

describe('备注防抖', () => {
  it('400ms 内不落盘，到点才写一次', async () => {
    setNote(DAY, '闷');
    setNote(DAY, '闷 / 挤');
    await vi.advanceTimersByTimeAsync(399);
    expect(save).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(savedSnapshot(0).checkins[DAY].note).toBe('闷 / 挤');
  });

  it('flushNow 跳过防抖立即落盘（关窗兜底走这条）', async () => {
    setNote(DAY, '疼');
    await flushNow();
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(400);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('复评', () => {
  const input = {
    self: { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
    f0: 210,
    goals: ['日常对话'],
    note: '第一次',
  };

  it('首次提交会建出 12 周计划并算出五维分', () => {
    const res = submitAssessment(input);
    expect(res.first).toBe(true);
    expect(vtStore.state.plan?.weeks).toHaveLength(12);
    expect(vtStore.state.scores).not.toBeNull();
    expect(vtStore.state.assessments).toHaveLength(1);
  });

  it('再次提交只追加记录并重排后续，first 变 false', () => {
    submitAssessment(input);
    const res = submitAssessment({ ...input, note: '第二次' });
    expect(res.first).toBe(false);
    expect(vtStore.state.assessments).toHaveLength(2);
    expect(vtStore.state.assessments[1].note).toBe('第二次');
  });
});
