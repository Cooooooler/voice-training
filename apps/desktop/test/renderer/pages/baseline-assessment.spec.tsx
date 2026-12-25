import type { PitchStats } from '@/hooks/usePitchMeter';
import { submitAssessment, vtStore } from '@/lib/store';
import AssessPage from '@/pages/AssessPage';
import {
  installVt,
  makeAssessment,
  renderPage,
  resetStores,
  seedDayDone,
  stateWithDayDone,
  stateWithPlan,
} from '@test/support/utils';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { allDays, DIMS } from '@vt/core';
import type { Assessment } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { daysOf } from '../plan-fixtures';
const { navigate, pitch } = vi.hoisted(() => ({
  navigate: vi.fn(),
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
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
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
const createObjectURL = vi.fn((_b: Blob): string => 'blob:test-1');
const revokeObjectURL = vi.fn();
let vt: ReturnType<typeof installVt>;
beforeEach(() => {
  localStorage.clear();
  resetStores();
  vt = installVt();
  navigate.mockReset();
  pitch.hz = null;
  // 默认给一段有效测量，提交类用例不必各自重复；需要「测不到」的用例自行置 null
  pitch.stats = { median: 180, p10: 140, p90: 230, count: 10 };
  for (const k of [
    'ensureMic',
    'resume',
    'startMeter',
    'stopMeter',
    'resetStats',
  ] as const)
    pitch[k].mockReset();
  pitch.ensureMic.mockResolvedValue({ getTracks: () => [] } as never);
  pitch.resume.mockResolvedValue(undefined);
  FakeMediaRecorder.instances = [];
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  Object.defineProperty(URL, 'createObjectURL', {
    value: createObjectURL,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: revokeObjectURL,
    configurable: true,
  });
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});
const BASELINE_HINT =
  '第一次进来先做基线：录一段固定文本 → 填 5 个自评 → 提交后自动保存录音，生成 100 天训练日路线。基线当天就进入第 1 天；完成当天练习并提交复评后，才记作完成一天并进入下一天。';
const FIRST_TOAST =
  '路线已生成：基线当天就进入第 1 天；完成当天练习并提交复评后，今天算完成第 1 天，明天进入第 2 天';
const PLAN_HINT =
  '提交后会自动保存本次录音并绑定评估，并按新分数生成下一天的练习';
const OVERWRITE_TOAST = '已覆盖当天复评记录，下一天的练习已按新分数重新生成';
const NO_TAKE =
  '还不能提交：请先完成一段录音；提交后会自动保存并绑定这次评估。';
const NOT_DONE = '请先完成今天的全部练习，再回来录音、提交复评。';
const FIRST: Assessment = makeAssessment({
  at: new Date(2026, 0, 10, 9, 30).getTime(),
  date: '2026-01-10',
  week: 2,
  kind: 'baseline',
  self: { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
  f0: 180,
  note: '基线记录',
  recording: 'R01/W02/baseline.webm',
});
const SECOND: Assessment = makeAssessment({
  kind: 'review',
  at: new Date(2026, 1, 14, 10, 5).getTime(),
  date: '2026-02-14',
  week: 6,
  dayIndex: 6,
  self: { size: 55, pitch: 62, melody: 58, artic: 60, comfort: 70 },
  f0: null,
  note: '',
  recording: 'R01/W06/second.webm',
});
describe('AssessPage', () => {
  it('首次进入默认自评 50/0/50/50/60，音高滑块只读为 0，并显示基线提示', () => {
    renderPage(<AssessPage />);
    expect(screen.getByText(BASELINE_HINT)).toBeInTheDocument();
    DIMS.forEach((d) => expect(screen.getByText(d.label)).toBeInTheDocument());
    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(5);
    expect(sliders.map((s) => s.getAttribute('aria-valuenow')).join(',')).toBe(
      '50,0,50,50,60',
    );
    expect(sliders[1]).toHaveAttribute('data-disabled');
    expect(sliders[1]).not.toHaveAttribute('tabindex');
    expect(screen.getByText('0', { selector: '.vt-num' })).toBeInTheDocument();
    expect(screen.getByText('还没有评估记录。')).toBeInTheDocument();
  });
  it('首次提交生成第 1 天路线、写入 dayIndex 0 的评估并提示路线已生成', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordTake(user);
    expect(btn('提交基线')).toBeEnabled();
    await user.click(btn('提交基线'));
    await waitFor(() => expect(vt.rec.saveBaseline).toHaveBeenCalledTimes(1));
    const { plan, assessments, scores } = vtStore.state;
    expect(plan?.round).toBe(1);
    expect(daysOf(plan)).toHaveLength(1);
    expect(daysOf(plan)[0]).toMatchObject({ dayIndex: 1 });
    expect(daysOf(plan)[0].date).toBe('2026-01-05');
    expect(plan?.weeks[0].week).toBe(1);
    expect(plan?.restDays).toBe(2);
    expect(assessments).toHaveLength(1);
    expect(assessments[0]).toMatchObject({
      round: 1,
      kind: 'baseline',
      week: 1,
      recording: '基线录音/基线录音.webm',
      self: { size: 50, pitch: 53, melody: 50, artic: 50, comfort: 60 },
    });
    expect(assessments[0].f0).toBe(180);
    expect(scores?.pitch).toBe(53);
    expect(scores?.pitchMeasured).toBe(53);
    const saved = vi.mocked(vt.rec.saveBaseline).mock.calls[0]?.[0];
    expect(saved?.data).toBeInstanceOf(Uint8Array);
    expect(await screen.findByText(FIRST_TOAST)).toBeInTheDocument();
    // 提交后表单与待录音区归零，按钮切换为「提交复评」
    expect(btn('提交复评')).toBeDisabled();
    expect(screen.queryByText('待提交')).toBeNull();
    const cur = screen
      .getAllByRole('slider')
      .map((s) => s.getAttribute('aria-valuenow'));
    expect(cur).toEqual(['50', '0', '50', '50', '60']);
    // 只有基线、没有复评：不渲染复评历史卡，也不出现空表头
    expect(screen.getByText('基线录音')).toBeInTheDocument();
    expect(screen.queryByText('复评历史')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: '试听' })).toBeNull();
    await waitFor(() => expect(vt.state.save).toHaveBeenCalled());
  });
  it('基线落在基线录音卡、复评历史表只放复评，训练日列不再标「基线」', () => {
    resetStores(stateWithPlan({ assessments: [FIRST, SECOND] }));
    renderPage(<AssessPage />);
    expect(screen.getByText('第 3 次评估')).toBeInTheDocument();
    const card = screen.getByText('基线录音').closest('[data-slot="card"]');
    const inCard = within(card as HTMLElement);
    for (const t of ['2026-01-10 09:30', 'W02', '180 Hz', '基线记录'])
      expect(inCard.getByText(t)).toBeInTheDocument();
    const self =
      '共鸣/音色 60 · 音高 70 · 语调旋律 50 · 咬字口型 55 · 舒适与耐力 65';
    expect(inCard.getByText(self)).toBeInTheDocument();
    const wrap = card?.parentElement as HTMLElement;
    expect(wrap.className).toMatch(/flex-col.*gap-4/);
    expect(wrap.querySelectorAll('[data-slot="card"]')).toHaveLength(2);
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(heads.join(',')).toBe(
      '时间,周次,训练日,音高（F0）,自评（五项）,备注,试听',
    );
    const table = screen.getByRole('table');
    const inTable = within(table);
    expect(inTable.getByText('2026-02-14 10:05')).toBeInTheDocument();
    expect(inTable.getByText('W06')).toBeInTheDocument();
    expect(inTable.getByText('第 6 天')).toBeInTheDocument();
    expect(inTable.getAllByText('—')).toHaveLength(2);
    expect(inTable.queryByText('2026-01-10 09:30')).toBeNull();
    expect(table.textContent).not.toContain('基线');
  });
});
type U = ReturnType<typeof userEvent.setup>;
const btn = (name: string): HTMLElement => screen.getByRole('button', { name });
const qbtn = (n: string) => screen.queryByRole('button', { name: n });
const sliderThumbs = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>('[data-slot="slider-thumb"]'),
  );
async function recordTake(user: U) {
  await user.click(btn('开始录音'));
  await screen.findByRole('button', { name: '停止录音' });
  await user.click(btn('停止录音'));
  await screen.findByRole('button', { name: '试听 本次录音' });
}
describe('短复评必须绑定录音', () => {
  it('首次基线只有一个「提交基线」按钮；没有录音时禁用并说明新原因', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    const buttons = screen.getAllByRole('button', { name: '提交基线' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toBeDisabled();
    const header = screen.getByRole('banner');
    expect(
      within(header).queryByRole('button', { name: '提交基线' }),
    ).toBeNull();
    // 默认不展示说明，只作为 tooltip 在悬停/聚焦时出现
    expect(screen.queryByText(NO_TAKE)).toBeNull();
    await user.hover(buttons[0]);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(NO_TAKE);
    fireEvent.blur(buttons[0].parentElement as HTMLElement);
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(vt.rec.save).not.toHaveBeenCalled();
    expect(vtStore.state.plan).toBeNull();
    expect(vtStore.state.assessments).toHaveLength(0);
  });
  it('录完即有有效音高即可提交（无需先保存）；提交前不写库，tooltip 说明会保存并按新分数生成下一天', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordTake(user);
    expect(screen.getByText('待提交')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '保存录音' })).toBeNull();
    expect(vt.rec.save).not.toHaveBeenCalled();
    expect(vtStore.state.assessments).toHaveLength(0);
    await waitFor(() => expect(btn('提交基线')).toBeEnabled());
    expect(screen.queryByRole('button', { name: '提交复评' })).toBeNull();
    await user.hover(btn('提交基线'));
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent(PLAN_HINT);
    // 气泡按内容收缩：不带 text-balance（否则 w-fit + max-w 下右侧留空）
    expect(tip).not.toHaveClass('text-balance');
    expect(tip).toHaveClass('vt-sketch-tooltip', 'w-fit', 'text-pretty');
    fireEvent.blur(btn('提交基线').parentElement as HTMLElement);
  });
  it('测不到有效音高时读数显示 0 Hz、提交禁用，悬停给出缺音高说明也不写库', async () => {
    pitch.stats = null;
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordTake(user);
    expect(screen.getByText('0 Hz')).toBeInTheDocument();
    const submit = btn('提交基线');
    expect(submit).toBeDisabled();
    await user.hover(submit);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '还不能提交：这段录音没测到有效音高（需 60–400 Hz）。请重新录一段、正常说话，测出音高后再提交。',
    );
    fireEvent.blur(submit.parentElement as HTMLElement);
    expect(vt.rec.save).not.toHaveBeenCalled();
    expect(vtStore.state.assessments).toHaveLength(0);
  });
});
describe('复评按训练日滚动推进', () => {
  it('当天已全部完成：提交复评后生成下一天、记录 dayIndex 1，并重置表单与录音', async () => {
    resetStores(stateWithDayDone());
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    expect(screen.getByText(PLAN_HINT)).toBeInTheDocument();
    await recordTake(user);
    await user.click(screen.getByRole('checkbox', { name: '工作/会议' }));
    await user.type(screen.getByRole('textbox'), '复评备注');
    await user.click(btn('提交复评'));
    await waitFor(() => expect(vtStore.state.assessments).toHaveLength(1));
    const { plan, assessments } = vtStore.state;
    expect(daysOf(plan)).toHaveLength(2);
    expect(daysOf(plan)[0]).toMatchObject({ dayIndex: 1, locked: true });
    expect(daysOf(plan)[0].date).toBe('2026-01-05');
    expect(daysOf(plan)[1]).toMatchObject({ dayIndex: 2, date: '2026-01-06' });
    expect(plan?.finishedAt).toBeUndefined();
    expect(assessments[0]).toMatchObject({
      round: 1,
      dayIndex: 1,
      week: 1,
      f0: 180,
      note: '复评备注',
      recording: 'R01/W01/a.webm',
    });
    const saved = vi.mocked(vt.rec.save).mock.calls[0]?.[0];
    expect(saved).toMatchObject({ round: 'R01', week: 'W01' });
    expect(saved?.name).toMatch(/^D001-复评-\d{8}-\d{6}$/);
    await screen.findAllByText('复评已提交，下一天的练习已按新分数生成');
    // 提交后本地表单与待录音区归零，历史表刷新出新记录
    await waitFor(() => expect(qbtn('试听 本次录音')).toBeNull());
    expect(
      screen.getAllByRole('slider').map((s) => s.getAttribute('aria-valuenow')),
    ).toEqual(['50', '0', '50', '50', '60']);
    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(await screen.findByText('复评备注')).toBeInTheDocument();
    expect(screen.getByText('W01')).toBeInTheDocument();
    expect(screen.getByText('第 1 天')).toBeInTheDocument();
    expect(btn('提交复评')).toBeDisabled();
    fireEvent.focus(btn('提交复评').parentElement as HTMLElement);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(NO_TAKE);
    fireEvent.blur(btn('提交复评').parentElement as HTMLElement);
  });
  it('基线当天：第 1 天练完即可提交复评，记作完成第 1 天并生成第 2 天，不覆盖基线评估', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordTake(user);
    await user.click(btn('提交基线'));
    await waitFor(() => expect(allDays(vtStore.state.plan)).toHaveLength(1));
    expect(vtStore.state.assessments).toHaveLength(1);
    const reviewBtn = () => btn('提交复评');
    expect(btn('提交复评')).toBeDisabled();
    fireEvent.focus(btn('提交复评').parentElement as HTMLElement);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(NOT_DONE);
    fireEvent.blur(btn('提交复评').parentElement as HTMLElement);
    // 把第 1 天全部勾完；录音是新的复评片段
    const cur = allDays(vtStore.state.plan)[0];
    vtStore.setState((s) => seedDayDone(s, cur));
    vi.mocked(vt.rec.save).mockResolvedValueOnce({
      ok: true,
      rel: 'R01/W01/D001-eval.webm',
      bytes: 1,
    });
    await recordTake(user);
    await waitFor(() => expect(reviewBtn()).toBeEnabled());
    await user.click(reviewBtn());
    await waitFor(() => expect(vtStore.state.assessments).toHaveLength(2));
    const { plan, assessments } = vtStore.state;
    expect(assessments[0]).toMatchObject({
      kind: 'baseline',
      recording: '基线录音/基线录音.webm',
    });
    expect(assessments[1]).toMatchObject({
      date: '2026-01-05',
      round: 1,
      dayIndex: 1,
      week: 1,
      recording: 'R01/W01/D001-eval.webm',
    });
    expect(daysOf(plan)).toHaveLength(2);
    expect(daysOf(plan)[0]).toMatchObject({ dayIndex: 1, locked: true });
    expect(daysOf(plan)[1]).toMatchObject({ dayIndex: 2, date: '2026-01-06' });
    await screen.findAllByText('复评已提交，下一天的练习已按新分数生成');
    // 不是同日覆盖：没有覆盖提示，也不删任何录音
    expect(screen.queryByText(/已覆盖当天复评记录/)).toBeNull();
    expect(screen.queryByText(/再次提交会覆盖当天记录/)).toBeNull();
    expect(vt.rec.remove).not.toHaveBeenCalled();
    expect(vt.rec.saveBaseline).toHaveBeenCalledTimes(1);
    expect(vi.mocked(vt.rec.save).mock.calls[0]?.[0].name).toMatch(
      /^D001-复评-\d{8}-\d{6}$/,
    );
  });
  it('当天未完成：复评页不隐藏但整张表单锁住并提示先完成练习，录音不入库', async () => {
    resetStores(stateWithPlan());
    renderPage(<AssessPage />);
    expect(screen.getByText('基线录音与自评')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(NOT_DONE);
    expect(btn('开始录音')).toBeDisabled();
    expect(sliderThumbs().every((t) => t.hasAttribute('data-disabled'))).toBe(
      true,
    );
    const submit = btn('提交复评');
    expect(submit).toBeDisabled();
    await fireEvent.click(submit);
    expect(vt.rec.save).not.toHaveBeenCalled();
    expect(pitch.ensureMic).not.toHaveBeenCalled();
    expect(vtStore.state.assessments).toHaveLength(0);
    expect(daysOf(vtStore.state.plan)).toHaveLength(1);
  });
  it('第 100 天完成并复评（本轮已完成）：按钮禁用并提示去今日页进入下一轮', async () => {
    const st = stateWithDayDone();
    st.plan = { ...st.plan!, finishedAt: Date.now() };
    resetStores(st);
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordTake(user);
    const submit = btn('提交复评');
    expect(submit).toBeDisabled();
    await user.hover(submit);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '本轮已完成，可在今日页进入下一轮',
    );
    fireEvent.blur(submit.parentElement as HTMLElement);
    expect(vt.rec.save).not.toHaveBeenCalled();
    expect(vtStore.state.assessments).toHaveLength(0);
  });
  it('同一天再次提交：覆盖当天那条评估并重新生成下一天，不新增记录', async () => {
    resetStores(stateWithDayDone());
    submitAssessment({
      self: { size: 50, pitch: 50, melody: 50, artic: 50, comfort: 60 },
      f0: 170,
      goals: ['日常对话'],
      note: '第一次',
      recording: 'R01/W01/D001-first.webm',
    });
    const firstPitch = vtStore.state.scores?.pitch;
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordTake(user);
    const submit = btn('提交复评');
    expect(submit).toBeEnabled();
    await user.hover(submit);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '今天已提交过，再次提交会覆盖当天记录并重新生成下一天',
    );
    fireEvent.blur(submit.parentElement as HTMLElement);
    await user.type(screen.getByRole('textbox'), '第二次');
    await user.click(submit);
    await waitFor(() => expect(vtStore.state.assessments).toHaveLength(1));
    expect(vtStore.state.assessments[0]).toMatchObject({
      date: '2026-01-05',
      round: 1,
      dayIndex: 1,
      week: 1,
      f0: 180,
      note: '第二次',
      recording: 'R01/W01/a.webm',
    });
    expect(allDays(vtStore.state.plan)).toHaveLength(2);
    expect(allDays(vtStore.state.plan)[1].dayIndex).toBe(2);
    expect(allDays(vtStore.state.plan)[1].locked).toBeUndefined();
    expect(vtStore.state.scores?.pitch).not.toBe(firstPitch);
    expect(allDays(vtStore.state.plan)[1].items.length).toBeGreaterThan(0);
    expect(await screen.findByText(OVERWRITE_TOAST)).toBeInTheDocument();
    await waitFor(() =>
      expect(vt.rec.remove).toHaveBeenCalledWith('R01/W01/D001-first.webm'),
    );
  });
});
