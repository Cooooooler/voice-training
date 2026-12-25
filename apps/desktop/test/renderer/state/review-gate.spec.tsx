import type { PitchStats } from '@/hooks/usePitchMeter';
import { submitAssessment, vtStore } from '@/lib/store';
import AssessPage from '@/pages/AssessPage';
import {
  installVt,
  makeAssessment,
  renderPage,
  resetStores,
  seedCourseDone,
  stateWithDayDone,
  stateWithPlan,
} from '@test/support/utils';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { allDays, nextDayDate, todayISO } from '@vt/core';
import type { VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withDays } from '../plan-fixtures';

const { pitch } = vi.hoisted(() => ({
  pitch: {
    hz: null as number | null,
    stats: null as PitchStats | null,
    micOpened: false,
    ensureMic: vi.fn(),
    resume: vi.fn(),
    startMeter: vi.fn(),
    stopMeter: vi.fn(),
    resetStats: vi.fn(),
  },
}));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/hooks/usePitchMeter', () => ({ usePitchMeter: () => pitch }));

class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported = (): boolean => true;
  state: 'inactive' | 'recording' = 'inactive';
  ondataavailable: ((e: BlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;
  start = vi.fn(() => (this.state = 'recording'));
  stop = vi.fn(() => {
    if (this.state !== 'recording') return;
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['a']) } as BlobEvent);
    this.onstop?.();
  });
  constructor() {
    FakeMediaRecorder.instances.push(this);
  }
}

const NOT_DONE = '请先完成今天的全部练习，再回来录音、提交复评。';
const SCORES = { size: 50, pitch: 50, melody: 50, artic: 50, comfort: 60 };

/** 直接注入完成态：勾选只能由完整计时保存改变，页面测试不再走动作层 */
function markDone(date: string, ids: string[]): void {
  vtStore.setState((s) => seedCourseDone(s, date, ids));
}

function unmark(date: string, id: string): void {
  vtStore.setState((s) => ({
    ...s,
    checkins: {
      ...s.checkins,
      [date]: {
        ...(s.checkins[date] ?? { done: [], note: '' }),
        done: (s.checkins[date]?.done ?? []).filter((x) => x !== id),
      },
    },
  }));
}

/** 今天已复评并锁定（下一天排在明天），今天这一天练习全部勾完 */
function reviewedTodayLocked(): VTState {
  const base = stateWithDayDone();
  const plan = base.plan!;
  const today = todayISO();
  const tomorrow = nextDayDate(today, today);
  return {
    ...base,
    plan: withDays(plan, [
      { ...plan.weeks[0].days[0], locked: true },
      { date: tomorrow, dayIndex: 2, items: plan.weeks[0].days[0].items },
    ]),
    assessments: [
      makeAssessment({ date: today, round: plan.round, dayIndex: 1 }),
    ],
  };
}

/** 今天已有一条 dayIndex>=1 的复评记录，但练习项一个都没勾 */
function recordedNotPracticed(): VTState {
  const st = stateWithPlan();
  const day = allDays(st.plan)[0];
  return {
    ...st,
    checkins: {},
    assessments: [makeAssessment({ date: day.date, round: 1, dayIndex: 1 })],
  };
}

async function tooltipOf(): Promise<string> {
  const btn = screen.getByRole('button', { name: /提交/ });
  const wrap = btn.parentElement as HTMLElement;
  fireEvent.focus(wrap);
  const text = (await screen.findByRole('tooltip')).textContent ?? '';
  fireEvent.blur(wrap);
  await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  return text;
}

let vt: ReturnType<typeof installVt>;

beforeEach(() => {
  localStorage.clear();
  resetStores();
  vt = installVt();
  pitch.hz = null;
  pitch.stats = { median: 180, p10: 140, p90: 230, count: 10 };
  pitch.ensureMic.mockResolvedValue({ getTracks: () => [] } as never);
  pitch.resume.mockResolvedValue(undefined);
  FakeMediaRecorder.instances = [];
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn((_b: Blob): string => 'blob:test-1'),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});

type U = ReturnType<typeof userEvent.setup>;

async function recordTake(user: U): Promise<void> {
  await user.click(screen.getByRole('button', { name: '开始录音' }));
  await screen.findByRole('button', { name: '停止录音' });
  await user.click(screen.getByRole('button', { name: '停止录音' }));
  await screen.findByRole('button', { name: '试听 本次录音' });
}

function sliderThumbs(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>('[data-slot="slider-thumb"]'),
  );
}

describe('复评解锁条件：练习必须真的全部勾完', () => {
  it('有当天复评记录但练习没勾：复评页禁用并提示先完成当天练习，录音不入库', async () => {
    resetStores(recordedNotPracticed());
    renderPage(<AssessPage />);

    expect(screen.getByRole('button', { name: '提交复评' })).toBeDisabled();
    expect(await tooltipOf()).toBe(NOT_DONE);
    expect(vt.rec.save).not.toHaveBeenCalled();
    expect(vtStore.state.assessments).toHaveLength(1);
  });

  it('只勾了一部分仍禁用；全部勾完后不再被「先完成练习」挡住', async () => {
    resetStores(recordedNotPracticed());
    renderPage(<AssessPage />);
    const day = allDays(vtStore.state.plan)[0];

    markDone(day.date, [day.items[0].id]);
    await waitFor(async () => expect(await tooltipOf()).toBe(NOT_DONE));

    markDone(
      day.date,
      day.items.map((i) => i.id),
    );
    await waitFor(async () =>
      expect(await tooltipOf()).toContain('还不能提交：请先完成一段录音'),
    );
    expect(screen.getByRole('button', { name: '提交复评' })).toBeDisabled();
  });

  it('store 同样拒绝：有记录但练习没勾完不能覆盖提交，勾完后才允许', () => {
    resetStores(recordedNotPracticed());
    const day = allDays(vtStore.state.plan)[0];
    expect(() =>
      submitAssessment({
        self: SCORES,
        f0: 200,
        goals: ['日常对话'],
        note: '想覆盖',
        recording: 'R01/W01/D001-new.webm',
      }),
    ).toThrow('当天练习还没全部完成，完成后再提交复评');
    expect(vtStore.state.assessments[0].note).toBe('测试评估');

    markDone(
      day.date,
      day.items.map((i) => i.id),
    );
    submitAssessment({
      self: SCORES,
      f0: 200,
      goals: ['日常对话'],
      note: '覆盖成功',
      recording: 'R01/W01/D001-new.webm',
    });
    expect(vtStore.state.assessments).toHaveLength(1);
    expect(vtStore.state.assessments[0]).toMatchObject({
      note: '覆盖成功',
      recording: 'R01/W01/D001-new.webm',
      dayIndex: 1,
      date: day.date,
    });
    expect(() =>
      submitAssessment({
        self: SCORES,
        f0: 200,
        goals: [],
        note: '无场景',
        recording: 'R01/W01/D001-new2.webm',
      }),
    ).toThrow('至少选择一个使用场景');
  });
});

describe('练习未完成时整张复评表单禁用', () => {
  it('当天练习被取消勾选后：录音/试听/删除、5 个滑块、场景、备注、提交全部禁用，提示改为先完成练习', async () => {
    resetStores(stateWithDayDone());
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordTake(user);
    const save = vi.mocked(vt.rec.save);
    expect(save).not.toHaveBeenCalled();
    const day = allDays(vtStore.state.plan)[0];

    unmark(day.date, day.items[0].id);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(NOT_DONE),
    );
    const start = screen.getByRole('button', { name: '开始录音' });
    expect(start).toBeDisabled();
    expect(screen.queryByRole('button', { name: '试听 本次录音' })).toBeNull();
    expect(screen.queryByRole('button', { name: '删除重录' })).toBeNull();
    expect(sliderThumbs()).toHaveLength(5);
    sliderThumbs().forEach((t) => expect(t).toHaveAttribute('data-disabled'));
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes.length).toBeGreaterThan(0);
    boxes.forEach((c) => expect(c).toBeDisabled());
    expect(screen.getByRole('textbox')).toBeDisabled();
    const submit = screen.getByRole('button', { name: '提交复评' });
    expect(submit).toBeDisabled();
    expect(await tooltipOf()).toBe(NOT_DONE);

    const micCalls = pitch.ensureMic.mock.calls.length;
    fireEvent.click(start);
    fireEvent.click(submit);
    fireEvent.keyDown(sliderThumbs()[0], { key: 'ArrowRight' });
    expect(sliderThumbs()[0]).toHaveAttribute('aria-valuenow', '50');
    await user.type(screen.getByRole('textbox'), '不该写进去');
    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(pitch.ensureMic).toHaveBeenCalledTimes(micCalls);
    expect(save).not.toHaveBeenCalled();
    expect(vtStore.state.assessments).toHaveLength(0);
  });

  it('勾完全部练习后录音解锁：提示回到原义、可录音，录完后表单才可用并可提交复评', async () => {
    resetStores(stateWithPlan());
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    expect(screen.getByRole('alert')).toHaveTextContent(NOT_DONE);
    expect(screen.getByRole('button', { name: '开始录音' })).toBeDisabled();

    const day = allDays(vtStore.state.plan)[0];
    markDone(
      day.date,
      day.items.map((i) => i.id),
    );
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        '提交后会自动保存本次录音并绑定评估，并按新分数生成下一天的练习',
      ),
    );
    const start = screen.getByRole('button', { name: '开始录音' });
    expect(start).toBeEnabled();
    // 还没录音：自评 / 场景 / 备注仍不可操作
    expect(sliderThumbs()[0]).toHaveAttribute('data-disabled');
    expect(screen.getAllByRole('checkbox')[0]).toBeDisabled();
    expect(screen.getByRole('textbox')).toBeDisabled();
    await recordTake(user);
    expect(sliderThumbs()[0]).not.toHaveAttribute('data-disabled');
    expect(sliderThumbs()[1]).toHaveAttribute('data-disabled');
    expect(screen.getAllByRole('checkbox')[0]).toBeEnabled();
    expect(screen.getByRole('textbox')).toBeEnabled();
    await user.type(screen.getByRole('textbox'), '练完了');
    const submit = screen.getByRole('button', { name: '提交复评' });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);
    await waitFor(() => expect(vt.rec.save).toHaveBeenCalledTimes(1));
    expect(vtStore.state.assessments).toHaveLength(1);
    expect(vtStore.state.assessments[0]).toMatchObject({
      note: '练完了',
      f0: 180,
    });
  });

  it('首次基线没有 plan：先录音，录完后表单解锁并可提交基线', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    expect(screen.getByRole('alert')).not.toHaveTextContent(NOT_DONE);
    expect(screen.getByRole('button', { name: '开始录音' })).toBeEnabled();
    // 没有前置练习，但还没录音时表单仍锁住
    expect(sliderThumbs()[0]).toHaveAttribute('data-disabled');
    expect(screen.getAllByRole('checkbox')[0]).toBeDisabled();
    expect(screen.getByRole('textbox')).toBeDisabled();
    await recordTake(user);
    expect(sliderThumbs()[0]).not.toHaveAttribute('data-disabled');
    expect(sliderThumbs()[1]).toHaveAttribute('data-disabled');
    expect(screen.getAllByRole('checkbox')[0]).toBeEnabled();
    expect(screen.getByRole('textbox')).toBeEnabled();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '提交基线' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: '提交基线' }));
    await waitFor(() => expect(vt.rec.saveBaseline).toHaveBeenCalledTimes(1));
    expect(allDays(vtStore.state.plan)).toHaveLength(1);
    expect(vtStore.state.assessments).toHaveLength(1);
  });

  it('今天已复评并锁定的日子取消勾选一项：整表禁用并提示先完成练习，全部勾回后恢复并可重提', async () => {
    resetStores(reviewedTodayLocked());
    const user = userEvent.setup();
    const view = renderPage(<AssessPage />);
    const today = todayISO();

    expect(screen.getByRole('heading', { name: '复评' })).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).not.toHaveTextContent(NOT_DONE);
    expect(alert).not.toHaveClass('vt-sketch-ink-danger');
    expect(screen.getByRole('button', { name: '开始录音' })).toHaveAttribute(
      'data-variant',
      'default',
    );
    // 已复评锁定但今天没录音：表单仍要等录音后才解锁
    expect(sliderThumbs()[0]).toHaveAttribute('data-disabled');
    expect(screen.getAllByRole('checkbox')[0]).toBeDisabled();
    expect(screen.getByRole('textbox')).toBeDisabled();

    const day = allDays(vtStore.state.plan)[0];
    unmark(today, day.items[0].id);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(NOT_DONE),
    );
    // 未完成提示是红色警示框；录音按钮改为弱化轮廓并禁用，滑块显示禁止光标
    expect(screen.getByRole('alert')).toHaveClass('vt-sketch-ink-danger');
    const start = screen.getByRole('button', { name: '开始录音' });
    expect(start).toBeDisabled();
    expect(start).toHaveAttribute('data-variant', 'outline');
    expect(sliderThumbs()).toHaveLength(5);
    sliderThumbs().forEach((t) => expect(t).toHaveAttribute('data-disabled'));
    expect(sliderThumbs()[0]).toHaveClass('data-[disabled]:cursor-not-allowed');
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes.length).toBeGreaterThan(0);
    boxes.forEach((c) => expect(c).toBeDisabled());
    expect(screen.getByRole('textbox')).toBeDisabled();
    const submit = screen.getByRole('button', { name: '提交复评' });
    expect(submit).toBeDisabled();
    expect(await tooltipOf()).toBe(NOT_DONE);

    markDone(today, [day.items[0].id]);
    await waitFor(() =>
      expect(screen.getByRole('alert')).not.toHaveTextContent(NOT_DONE),
    );
    expect(screen.getByRole('button', { name: '开始录音' })).toHaveAttribute(
      'data-variant',
      'default',
    );
    expect(sliderThumbs()[0]).toHaveAttribute('data-disabled');
    expect(screen.getAllByRole('checkbox')[0]).toBeDisabled();
    expect(screen.getByRole('textbox')).toBeDisabled();
    await recordTake(user);
    expect(sliderThumbs()[0]).not.toHaveAttribute('data-disabled');
    expect(screen.getAllByRole('checkbox')[0]).toBeEnabled();
    expect(screen.getByRole('textbox')).toBeEnabled();
    await user.type(screen.getByRole('textbox'), '补勾后重提');
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);
    await waitFor(() => expect(vt.rec.save).toHaveBeenCalledTimes(1));
    expect(vtStore.state.assessments).toHaveLength(1);
    expect(vtStore.state.assessments[0]).toMatchObject({
      date: today,
      dayIndex: 1,
      note: '补勾后重提',
    });
    view.unmount();
  });

  it('录音后可填表单：但至少要保留一个使用场景，取消到 0 项时提交禁用并说明原因', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordTake(user);
    const submit = screen.getByRole('button', { name: '提交基线' });
    expect(submit).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: '日常对话' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: '日常对话' }));
    expect(submit).toBeDisabled();
    expect(await tooltipOf()).toContain('请至少选择一个主要使用场景');
    await user.click(screen.getByRole('checkbox', { name: '工作/会议' }));
    expect(submit).toBeEnabled();
    expect(await tooltipOf()).toContain('提交后会自动保存');
  });

  it('复评页标题：无 plan 显示「基线」，有 plan 显示「复评」', () => {
    const view = renderPage(<AssessPage />);
    expect(screen.getByRole('heading', { name: '基线' })).toBeInTheDocument();
    view.unmount();

    resetStores(stateWithPlan());
    renderPage(<AssessPage />);
    expect(screen.getByRole('heading', { name: '复评' })).toBeInTheDocument();
  });
});
