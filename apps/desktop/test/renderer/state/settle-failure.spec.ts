import {
  acceptFailure,
  defaultState,
  settleFailure,
  vtMeta,
  vtStore,
} from '@/lib/store';
import { allDays, buildPlan, todayISO } from '@vt/core';
import type { Assessment, Plan, VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withDays } from '../plan-fixtures';

const SCORES = { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 };
const INPUT = {
  self: { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
  f0: 210,
  goals: ['日常对话'],
  note: '第一次',
  recording: 'R01/W01/D001-take.webm',
};

function planWith(opts: Partial<Parameters<typeof buildPlan>[0]> = {}): Plan {
  return buildPlan({
    startDate: todayISO(),
    restDays: 2,
    minutes: 20,
    scores: SCORES,
    ...opts,
  });
}

function stateWith(plan: Plan | null, extra: Partial<VTState> = {}): VTState {
  return { ...defaultState(), plan, scores: SCORES, ...extra };
}

describe('store 的结算与失败重置', () => {
  const save = vi.fn<(snapshot: VTState) => Promise<{ ok: true }>>(
    async () => ({ ok: true }),
  );
  const remove = vi.fn<(rel: string) => Promise<{ ok: true }>>(async () => ({
    ok: true,
  }));

  function reset(state: VTState = defaultState()): void {
    vtStore.setState(() => state);
    vtMeta.setState(() => ({ loading: false, error: null }));
  }

  beforeEach(() => {
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: {
        state: { save, load: vi.fn() },
        rec: { remove },
      },
    });
    vi.useFakeTimers();
    save.mockReset();
    save.mockResolvedValue({ ok: true });
    remove.mockReset();
    remove.mockResolvedValue({ ok: true });
    reset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('settleFailure 与 acceptFailure', () => {
    it('无 plan 时返回 failed: false', () => {
      expect(settleFailure()).toEqual({ failed: false });
      expect(save).not.toHaveBeenCalled();
    });

    it('结算到昨天：写回 missed，本日不结算', () => {
      const plan = planWith();
      allDays(plan)[0].date = todayISO();
      reset(stateWith(plan));
      expect(settleFailure()).toEqual({ failed: false });
      expect(vtStore.state.plan?.missed).toEqual([]);
    });

    /** 上一周（2025-12-29 周一起）有若干已锁定的未完成日，当前待完成日就是今天（不产生顺延） */
    function weekWithMissed(dates: number[], restDays = 2): Plan {
      const plan = planWith({ restDays });
      plan.startDate = '2025-12-29';
      const first = allDays(plan)[0];
      const locked = dates.map((day, i) => ({
        ...first,
        dayIndex: i + 1,
        date: '2025-12-' + ('0' + (29 + day)).slice(-2),
        locked: true,
      }));
      return withDays(plan, [
        ...locked,
        {
          ...first,
          dayIndex: locked.length + 1,
          date: todayISO(),
        },
      ]);
    }

    it('周一、周二未完成、restDays=2：2 次未超过余量，不失败', () => {
      reset(stateWith(weekWithMissed([0, 1])));
      expect(settleFailure()).toEqual({ failed: false });
      expect(vtStore.state.plan?.missed).toEqual(['2025-12-29', '2025-12-30']);
    });

    it('周一至周三未完成、restDays=2：3 次 > 2，失败', () => {
      reset(stateWith(weekWithMissed([0, 1, 2])));
      expect(settleFailure()).toEqual({ failed: true });
      expect(vtStore.state.plan?.missed).toEqual([
        '2025-12-29',
        '2025-12-30',
        '2025-12-31',
      ]);
    });

    it('restDays=1 时同周 2 次未完成即失败', () => {
      reset(stateWith(weekWithMissed([0, 1], 1)));
      expect(settleFailure()).toEqual({ failed: true });
      expect(vtStore.state.plan?.missed).toEqual(['2025-12-29', '2025-12-30']);
    });

    it('已勾完的已锁定日不计入未完成', () => {
      const plan = weekWithMissed([0, 1]);
      const doneDay = allDays(plan)[0];
      reset(
        stateWith(plan, {
          checkins: {
            '2025-12-29': {
              done: doneDay.items.map((i) => i.id),
              note: '',
              round: 1,
            },
          },
        }),
      );
      expect(settleFailure()).toEqual({ failed: false });
      expect(vtStore.state.plan?.missed).toEqual(['2025-12-30']);
    });

    it('顺延的待完成日从原定日逐日结算未完成', () => {
      const plan = planWith({ restDays: 2 });
      plan.startDate = '2025-12-29';
      allDays(plan)[0].date = '2026-01-03';
      reset(stateWith(plan));
      // 1-03、1-04 两天都未完成（都在同一自然周）
      expect(settleFailure()).toEqual({ failed: false });
      expect(vtStore.state.plan?.missed).toEqual(['2026-01-03', '2026-01-04']);
    });

    it('acceptFailure 删除本轮录音并清空本轮数据，保留历史与其它轮', async () => {
      const plan = planWith({ round: 2 });
      plan.startDate = '2026-01-05';
      plan.weeks[0].days[0] = {
        ...plan.weeks[0].days[0],
        date: todayISO(),
        locked: true,
        dayIndex: 1,
      };
      const hist = planWith({ round: 1 });
      const oldRound: Assessment = {
        kind: 'review',
        at: 1,
        date: '2025-12-01',
        round: 1,
        dayIndex: 100,
        week: 1,
        self: INPUT.self,
        f0: 200,
        goals: [],
        note: '上一轮',
        recording: 'R01/W01/D100-old.webm',
      };
      const curA: Assessment = {
        ...oldRound,
        round: 2,
        date: todayISO(),
        recording: 'R02/W01/D001-a.webm',
      };
      const curB: Assessment = { ...curA };
      reset(
        stateWith(plan, {
          round: 2,
          history: [hist],
          assessments: [oldRound, curA, curB],
          checkins: {
            '2026-01-04': { done: ['x'], note: '', round: 1 },
            '2026-01-05': { done: ['y'], note: '', round: 2 },
            [todayISO()]: { done: [], note: '今', round: 2 },
          },
        }),
      );
      remove.mockRejectedValueOnce(new Error('删除失败'));
      await acceptFailure();

      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledWith('R02/W01/D001-a.webm');
      expect(vtStore.state.plan).toBeNull();
      expect(vtStore.state.scores).toBeNull();
      expect(vtStore.state.round).toBe(2);
      expect(vtStore.state.history).toEqual([hist]);
      expect(vtStore.state.assessments).toEqual([oldRound]);
      expect(vtStore.state.checkins).toEqual({
        '2026-01-04': { done: ['x'], note: '', round: 1 },
      });
      expect(vtStore.state.profile.startDate).toBe(todayISO());
      await vi.advanceTimersByTimeAsync(0);
      expect(save).toHaveBeenCalledTimes(1);
      expect(save.mock.calls[0][0].plan).toBeNull();
    });

    it('无 plan 时 acceptFailure 直接返回', async () => {
      await acceptFailure();
      expect(remove).not.toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
    });
  });
});
