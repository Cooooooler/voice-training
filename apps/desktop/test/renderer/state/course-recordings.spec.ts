import {
  acceptFailure,
  completeCourseRecording,
  courseRecordingsStore,
  defaultState,
  refreshCourseRecordings,
  restartCourseItem,
  vtMeta,
  vtStore,
} from '@/lib/store';
import { buildPlan, todayISO } from '@vt/core';
import type { CourseRecordingItem, VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SCORES = { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 };
const DAY = '2026-01-05';

type SaveResult = { ok: true } | { ok: false; error: string };
type ListResult =
  { ok: true; items: CourseRecordingItem[] } | { ok: false; error: string };

function item(patch: Partial<CourseRecordingItem> = {}): CourseRecordingItem {
  return {
    rel: 'R01/W01/D001-课程-a.webm',
    round: 'R01',
    week: 'W01',
    size: 10,
    mtime: 1,
    roundNo: 1,
    date: DAY,
    dayIndex: 1,
    itemId: 'a',
    savedAt: 1,
    ...patch,
  };
}

function planWith(round = 1) {
  return buildPlan({
    startDate: todayISO(),
    restDays: 2,
    minutes: 20,
    scores: SCORES,
    round,
  });
}

function stateWithCheckin(round = 1): VTState {
  return {
    ...defaultState(),
    plan: planWith(round),
    scores: SCORES,
    checkins: {
      [DAY]: { done: ['a', 'b'], note: '备注', round },
    },
  };
}

describe('课程录音账本与动作', () => {
  const save = vi.fn<(s: VTState) => Promise<SaveResult>>(async () => ({
    ok: true,
  }));
  const remove = vi.fn<(rel: string) => Promise<SaveResult>>(async () => ({
    ok: true,
  }));
  const sweep = vi.fn<
    (
      used: string[],
    ) => Promise<{ ok: true; removed: number; committed: number }>
  >(async () => ({ ok: true, removed: 0, committed: 0 }));
  const courseList = vi.fn<() => Promise<ListResult>>(async () => ({
    ok: true,
    items: [],
  }));

  function stubVt(): void {
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: {
        state: {
          save,
          load: vi.fn(async () => ({ ok: true as const, state: null })),
        },
        rec: {
          courseList,
          remove,
          sweep,
          commit: vi.fn(async () => ({ ok: true as const })),
        },
      },
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    save.mockReset();
    save.mockResolvedValue({ ok: true });
    remove.mockReset();
    remove.mockResolvedValue({ ok: true });
    sweep.mockReset();
    sweep.mockResolvedValue({ ok: true, removed: 0, committed: 0 });
    courseList.mockReset();
    courseList.mockResolvedValue({ ok: true, items: [] });
    stubVt();
    vtStore.setState(() => defaultState());
    vtMeta.setState(() => ({ loading: false, error: null }));
    courseRecordingsStore.setState(() => []);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('refreshCourseRecordings 成功时写入账本并返回列表', async () => {
    const items = [
      item(),
      item({ itemId: 'b', rel: 'R01/W01/D001-课程-b.webm' }),
    ];
    courseList.mockResolvedValueOnce({ ok: true, items });
    const got = await refreshCourseRecordings();
    expect(got).toEqual(items);
    expect(courseRecordingsStore.state).toEqual(items);
  });

  it('refreshCourseRecordings 失败或抛错时保留旧账本且不抛出', async () => {
    const old = [item()];
    courseRecordingsStore.setState(() => old);
    courseList.mockResolvedValueOnce({ ok: false, error: '读不到' });
    await expect(refreshCourseRecordings()).resolves.toEqual(old);
    expect(courseRecordingsStore.state).toEqual(old);
    courseList.mockRejectedValueOnce(new Error('炸了'));
    await expect(refreshCourseRecordings()).resolves.toEqual(old);
    expect(courseRecordingsStore.state).toEqual(old);
  });

  it('completeCourseRecording 要求账本里有该录音，缺失时先刷新再查', async () => {
    vtStore.setState(() => stateWithCheckin());
    courseList.mockResolvedValueOnce({ ok: true, items: [] });
    await expect(
      completeCourseRecording(DAY, 'a', 'R99/W01/x.webm'),
    ).rejects.toThrow(/课程录音/);
    expect(courseList).toHaveBeenCalledTimes(1);
    expect(vtStore.state.checkins[DAY].done).toEqual(['a', 'b']);
    save.mockClear();
    // 账本为空但磁盘有：刷新后放行
    courseList.mockResolvedValueOnce({
      ok: true,
      items: [item({ itemId: 'c' })],
    });
    await completeCourseRecording(DAY, 'c', item().rel);
    expect(vtStore.state.checkins[DAY].done).toEqual(['a', 'b', 'c']);
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('completeCourseRecording 成功后去重写 done、带当前轮与 at，并 saveNow', async () => {
    vtStore.setState(() => stateWithCheckin(2));
    courseRecordingsStore.setState(() => [item()]);
    save.mockClear();
    await completeCourseRecording(DAY, 'b', item().rel);
    await completeCourseRecording(DAY, 'b', item().rel);
    await completeCourseRecording(DAY, 'a', item().rel);
    const ck = vtStore.state.checkins[DAY];
    expect(ck.done).toEqual(['a', 'b']);
    expect(ck.round).toBe(2);
    expect(ck.at).toBeTypeOf('number');
    expect(ck.note).toBe('备注');
    await vi.advanceTimersByTimeAsync(400);
    expect(save).toHaveBeenCalledTimes(3);
    expect(courseList).not.toHaveBeenCalled();
  });

  it('restartCourseItem 删录音、取消勾选、刷新账本并 saveNow', async () => {
    vtStore.setState(() => stateWithCheckin());
    const other = item({ itemId: 'z', rel: 'R01/W01/D001-课程-z.webm' });
    courseRecordingsStore.setState(() => [item(), other]);
    courseList.mockResolvedValueOnce({ ok: true, items: [other] });
    save.mockClear();
    await restartCourseItem(DAY, 'a');
    expect(remove).toHaveBeenCalledWith(item().rel);
    expect(vtStore.state.checkins[DAY]).toMatchObject({
      done: ['b'],
      note: '备注',
      round: 1,
    });
    expect(courseRecordingsStore.state).toEqual([other]);
    expect(courseList).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('restartCourseItem 删除返回失败或抛错时保持勾选、账本且不落盘', async () => {
    vtStore.setState(() => stateWithCheckin());
    courseRecordingsStore.setState(() => [item()]);
    save.mockClear();
    remove.mockResolvedValueOnce({ ok: false, error: '只读' });
    await expect(restartCourseItem(DAY, 'a')).rejects.toThrow('只读');
    expect(vtStore.state.checkins[DAY].done).toEqual(['a', 'b']);
    expect(courseRecordingsStore.state).toHaveLength(1);
    remove.mockRejectedValueOnce(new Error('IPC 断了'));
    await expect(restartCourseItem(DAY, 'a')).rejects.toThrow(
      /删除课程录音失败/,
    );
    expect(vtStore.state.checkins[DAY].done).toEqual(['a', 'b']);
    expect(courseList).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).not.toHaveBeenCalled();
  });

  it('restartCourseItem 无课程录音的旧勾选项只取消勾选并 saveNow', async () => {
    vtStore.setState(() => stateWithCheckin());
    courseRecordingsStore.setState(() => []);
    save.mockClear();
    await restartCourseItem(DAY, 'a');
    expect(remove).not.toHaveBeenCalled();
    expect(courseList).not.toHaveBeenCalled();
    expect(vtStore.state.checkins[DAY]).toMatchObject({
      done: ['b'],
      round: 1,
    });
    expect(vtStore.state.checkins[DAY].at).toBeTypeOf('number');
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('acceptFailure 只删本轮课程录音，保留其它轮，清扫保留剩余课程 rel', async () => {
    const plan = planWith(2);
    vtStore.setState(() => ({
      ...defaultState(),
      plan,
      scores: SCORES,
      assessments: [
        {
          kind: 'review',
          at: 1,
          date: '2025-12-01',
          round: 1,
          dayIndex: 100,
          week: 1,
          self: SCORES,
          f0: 200,
          goals: [],
          note: '旧轮',
          recording: 'R01/W01/D100-old.webm',
        },
        {
          kind: 'review',
          at: 1,
          date: DAY,
          round: 2,
          dayIndex: 1,
          week: 1,
          self: SCORES,
          f0: 200,
          goals: [],
          note: '本轮',
          recording: 'R02/W01/D001-eval.webm',
        },
      ],
    }));
    const cur = [
      item({ round: 'R02', roundNo: 2, rel: 'R02/W01/D001-课程-a.webm' }),
    ];
    const old = [item({ rel: 'R01/W01/D001-课程-a.webm' })];
    // 第一次取列表用于删本轮；删除后主进程表里只剩其它轮，清扫时读到 old
    courseList
      .mockResolvedValueOnce({ ok: true, items: [...cur, ...old] })
      .mockResolvedValue({ ok: true, items: old });
    await acceptFailure();
    const removed = remove.mock.calls.map((c) => c[0]);
    expect(removed).toContain('R02/W01/D001-课程-a.webm');
    expect(removed).toContain('R02/W01/D001-eval.webm');
    expect(removed).not.toContain('R01/W01/D001-课程-a.webm');
    expect(removed).not.toContain('R01/W01/D100-old.webm');
    expect(sweep).toHaveBeenCalledWith([
      'R01/W01/D100-old.webm',
      'R01/W01/D001-课程-a.webm',
    ]);
    expect(courseRecordingsStore.state).toEqual(old);
    expect(courseList).toHaveBeenCalledTimes(2);
  });

  it('acceptFailure 时 courseList 抛错退回已存账本决定删除与保留', async () => {
    vtStore.setState(() => ({ ...defaultState(), plan: planWith(2) }));
    const cur = item({
      round: 'R02',
      roundNo: 2,
      rel: 'R02/W01/D001-课程-a.webm',
    });
    const old = item({ rel: 'R01/W01/D001-课程-a.webm' });
    courseRecordingsStore.setState(() => [cur, old]);
    courseList.mockRejectedValue(new Error('读不到'));
    await acceptFailure();
    expect(remove).toHaveBeenCalledWith(cur.rel);
    expect(remove).not.toHaveBeenCalledWith(old.rel);
    // 本轮课程录音已删，清扫保留集合只剩其它轮；收尾刷新失败时账本维持旧值
    expect(sweep).toHaveBeenCalledWith([old.rel]);
    expect(courseList).toHaveBeenCalledTimes(2);
  });

  it('initFromDisk 先刷新课程账本再清扫，课程 rel 与评估 rel 都进保留集合', async () => {
    vi.resetModules();
    const course = [item({ rel: 'R01/W01/D001-课程-a.webm' })];
    const list = vi.fn(async () => ({ ok: true as const, items: course }));
    const load = vi.fn(async () => ({
      ok: true as const,
      state: {
        ...defaultState(),
        assessments: [
          {
            kind: 'baseline' as const,
            at: 1,
            date: DAY,
            round: 1,
            week: 1,
            self: SCORES,
            f0: 200,
            goals: [],
            note: '',
            recording: 'R01/W01/D000-a.webm',
          },
        ],
      },
    }));
    const localSweep = vi.fn(async () => ({
      ok: true as const,
      removed: 0,
      committed: 0,
    }));
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: {
        state: { load, save },
        rec: { courseList: list, sweep: localSweep },
      },
    });
    const mod = await import('@/lib/store');
    await mod.initFromDisk();
    expect(mod.courseRecordingsStore.state).toEqual(course);
    expect(localSweep).toHaveBeenCalledWith([
      'R01/W01/D000-a.webm',
      'R01/W01/D001-课程-a.webm',
    ]);
    expect(list).toHaveBeenCalledTimes(1);
    expect(list.mock.invocationCallOrder[0]).toBeLessThan(
      localSweep.mock.invocationCallOrder[0],
    );
  });

  it('initFromDisk 在 courseList 失败时退回空账本，sweep 仍以评估引用调用', async () => {
    vi.resetModules();
    const load = vi.fn(async () => ({ ok: true as const, state: null }));
    const list = vi.fn(async () => ({ ok: false as const, error: '无表' }));
    const localSweep = vi.fn(async () => ({
      ok: true as const,
      removed: 0,
      committed: 0,
    }));
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: {
        state: { load, save },
        rec: { courseList: list, sweep: localSweep },
      },
    });
    const mod = await import('@/lib/store');
    await mod.initFromDisk();
    expect(localSweep).toHaveBeenCalledWith([]);
    expect(mod.vtMeta.state).toEqual({ loading: false, error: null });
  });

  it('acceptFailure 合并课程与评估删除：并发发起、去重、逐条容错并收尾刷新账本', async () => {
    const shared = 'R02/W01/D001-课程-a.webm';
    const evalRel = 'R02/W01/D002-eval.webm';
    vtStore.setState(() => ({
      ...defaultState(),
      plan: planWith(2),
      scores: SCORES,
      assessments: [
        {
          kind: 'review',
          at: 1,
          date: DAY,
          round: 2,
          dayIndex: 1,
          week: 1,
          self: SCORES,
          f0: 200,
          goals: [],
          note: '本轮',
          recording: shared,
        },
        {
          kind: 'review',
          at: 1,
          date: DAY,
          round: 2,
          dayIndex: 2,
          week: 1,
          self: SCORES,
          f0: 200,
          goals: [],
          note: '本轮',
          recording: evalRel,
        },
      ],
    }));
    const cur = item({ round: 'R02', roundNo: 2, rel: shared });
    const kept = item({ rel: 'R01/W01/D001-课程-old.webm' });
    const old = [kept];
    courseList
      .mockResolvedValueOnce({ ok: true, items: [cur, kept] })
      .mockResolvedValueOnce({ ok: true, items: old });
    const pending = new Map<
      string,
      { resolve: (v: SaveResult) => void; reject: (e: Error) => void }
    >();
    remove.mockImplementation(
      (rel) =>
        new Promise<SaveResult>((resolve, reject) => {
          pending.set(rel, { resolve, reject });
        }),
    );
    const running = acceptFailure();
    for (let i = 0; i < 20 && pending.size < 2; i += 1) {
      await Promise.resolve();
    }
    // 两条删除同时挂起（课程与评估共享 rel 已去重），未等第一条完成就发起第二条
    expect([...pending.keys()].sort()).toEqual([shared, evalRel].sort());
    expect(remove).toHaveBeenCalledTimes(2);
    pending.get(evalRel)?.reject(new Error('busy'));
    pending.get(shared)?.resolve({ ok: true });
    await running;
    expect(vtStore.state.plan).toBeNull();
    expect(vtStore.state.assessments).toEqual([]);
    expect(sweep).toHaveBeenCalledWith([kept.rel]);
    expect(courseList).toHaveBeenCalledTimes(2);
    expect(courseRecordingsStore.state).toEqual(old);
  });
});
