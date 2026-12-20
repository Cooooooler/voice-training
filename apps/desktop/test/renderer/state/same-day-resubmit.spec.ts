import { defaultState, submitAssessment, vtMeta, vtStore } from '@/lib/store';
import { allDays, buildPlan, todayISO } from '@vt/core';
import type { Assessment, Plan, PlanDay, VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

function doneCheckin(day: PlanDay, round: number) {
  return { done: day.items.map((i) => i.id), note: '', round };
}

function stateWith(plan: Plan | null, extra: Partial<VTState> = {}): VTState {
  return { ...defaultState(), plan, scores: SCORES, ...extra };
}

describe('store 同日再次复评', () => {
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

  it('同日再次提交且录音未变时不删除录音', () => {
    const plan = planWith();
    const day = allDays(plan)[0];
    reset(stateWith(plan, { checkins: { [day.date]: doneCheckin(day, 1) } }));
    submitAssessment(INPUT);
    submitAssessment({ ...INPUT, note: '同录音' });
    expect(remove).not.toHaveBeenCalled();
    expect(vtStore.state.assessments).toHaveLength(1);
  });

  it('旧录音仍被其它评估引用时不删除', () => {
    const plan = planWith();
    const day = allDays(plan)[0];
    const other: Assessment = {
      kind: 'baseline',
      at: 1,
      date: '2025-12-01',
      round: 1,
      week: 1,
      self: INPUT.self,
      f0: 200,
      goals: [],
      note: '基线',
      recording: INPUT.recording,
    };
    reset(
      stateWith(plan, {
        assessments: [other],
        checkins: { [day.date]: doneCheckin(day, 1) },
      }),
    );
    submitAssessment({ ...INPUT, recording: 'R01/W01/D001-new.webm' });
    expect(remove).not.toHaveBeenCalled();
    expect(vtStore.state.assessments).toHaveLength(2);
  });

  it('旧录音删除失败时忽略，评估仍替换成功', async () => {
    const plan = planWith();
    const day = allDays(plan)[0];
    reset(stateWith(plan, { checkins: { [day.date]: doneCheckin(day, 1) } }));
    submitAssessment(INPUT);
    remove.mockRejectedValueOnce(new Error('删除失败'));
    submitAssessment({ ...INPUT, recording: 'R01/W01/D001-next.webm' });
    await vi.advanceTimersByTimeAsync(0);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(vtStore.state.assessments[0].recording).toBe(
      'R01/W01/D001-next.webm',
    );
  });

  it('第 100 天完成后同日再次提交只更新分数与评估，不动 plan 的日程', () => {
    const plan = planWith();
    plan.weeks[0].days[0] = { ...plan.weeks[0].days[0], dayIndex: 100 };
    const day = plan.weeks[0].days[0];
    reset(stateWith(plan, { checkins: { [day.date]: doneCheckin(day, 1) } }));
    submitAssessment(INPUT);
    const finished = vtStore.state.plan;
    expect.assert(finished, 'plan 应存在');
    const snapshot = structuredClone(finished);
    submitAssessment({
      ...INPUT,
      self: { ...SCORES, pitch: 30 },
      recording: 'R01/W01/D100-again.webm',
      note: '完成后再评',
    });
    // plan 的日程/分数原样；变的只有录音账本（新录音待归档，落盘后会移出账本）
    const { pendingRecordings: _ledger, ...rest } = vtStore.state.plan!;
    const { pendingRecordings: _old, ...snapRest } = snapshot;
    expect(rest).toEqual(snapRest);
    expect(vtStore.state.plan?.pendingRecordings).toEqual([
      'R01/W01/D100-again.webm',
    ]);
    expect(vtStore.state.assessments).toHaveLength(1);
    expect(vtStore.state.assessments[0]).toMatchObject({
      dayIndex: 100,
      note: '完成后再评',
      recording: 'R01/W01/D100-again.webm',
    });
    expect(vtStore.state.scores?.pitch).not.toBe(snapshot.scores.pitch);
  });
});
