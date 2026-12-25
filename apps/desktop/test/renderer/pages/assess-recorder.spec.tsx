import type { PitchStats } from '@/hooks/usePitchMeter';
import { vtStore } from '@/lib/store';
import AssessPage from '@/pages/AssessPage';
import {
  installVt,
  makeAssessment,
  renderPage,
  resetStores,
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
import type { Assessment } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
const createObjectURL = vi.fn((_b: Blob): string => 'blob:test-1');
const revokeObjectURL = vi.fn();
let vt: ReturnType<typeof installVt>;
beforeEach(() => {
  localStorage.clear();
  resetStores();
  vt = installVt();
  pitch.hz = null;
  pitch.stats = null;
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
type U = ReturnType<typeof userEvent.setup>;
const btn = (name: string): HTMLElement => screen.getByRole('button', { name });
const qbtn = (n: string) => screen.queryByRole('button', { name: n });
const has = (...ns: string[]) =>
  ns.forEach((n) => expect(btn(n)).toBeInTheDocument());
const gone = (...ns: string[]) => ns.forEach((n) => expect(qbtn(n)).toBeNull());
const txt = (t: string) => expect(screen.getByText(t)).toBeInTheDocument();
const no = (t: string | RegExp) => expect(screen.queryByText(t)).toBeNull();
const dTxt = (d: HTMLElement, t: string) => expect(within(d).getByText(t));
const audio = () => document.querySelector('audio');
const thumbs = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>('[data-slot="slider-thumb"]'),
  );
const dialog = () => screen.findByRole('dialog');
const findTxt = (t: string) =>
  expect(screen.findByText(t)).resolves.toBeInTheDocument();
async function recordOnly(user: U) {
  await user.click(btn('开始录音'));
  await screen.findByRole('button', { name: '停止录音' });
  await user.click(btn('停止录音'));
  await screen.findByRole('button', { name: '试听 本次录音' });
}
async function confirmFlow(user: U, trigger: string, label: string) {
  await user.click(btn(trigger));
  const d = await dialog();
  await user.click(within(d).getByRole('button', { name: label }));
}
const del = (u: U) => confirmFlow(u, '删除重录', '删除');
async function recordAndSubmit(user: U) {
  await recordOnly(user);
  await user.click(btn('提交复评'));
}
describe('AssessRecorder 录音组件', () => {
  let user: U;
  beforeEach(() => {
    renderPage(<AssessPage />);
    user = userEvent.setup();
  });
  it('首次渲染显示开始录音与实时音高占位，无本次录音、无保存按钮与类型下拉；拿不到麦克风时提示且不录音', async () => {
    has('开始录音');
    txt('实时音高');
    txt('—');
    const meter = screen.getByRole('meter', { name: '录音实时音高' });
    expect(meter).toBeInTheDocument();
    no(/本次录音/);
    gone('保存录音', '删除重录');
    expect(screen.queryByRole('combobox')).toBeNull();
    pitch.ensureMic.mockRejectedValueOnce(new Error('没有权限'));
    await user.click(btn('开始录音'));
    await findTxt('拿不到麦克风：没有权限');
    expect(pitch.resume).not.toHaveBeenCalled();
    expect(pitch.startMeter).not.toHaveBeenCalled();
    expect(FakeMediaRecorder.instances).toHaveLength(0);
    has('开始录音');
  });
  it('本次录音：标题独占第一行并标注待提交，试听/删除重录在第二行并右对齐；未播放时也显示时间', async () => {
    await recordOnly(user);
    const title = screen.getByText(/本次录音/);
    expect(screen.getByText('待提交')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '保存录音' })).toBeNull();
    const body = title.parentElement as HTMLElement;
    expect(body.className).toContain('flex-col');
    const controls = btn('试听 本次录音').closest('.justify-end');
    expect(controls).not.toBeNull();
    // 标题独占第一行：控件容器与标题是兄弟，且容器右对齐
    expect(controls?.parentElement).toBe(body);
    expect(controls?.contains(title)).toBe(false);
    // 未点试听、未加载元数据时时间也展示
    const time = screen.getByText('00:00 / --:--');
    expect(time).toBeInTheDocument();
    expect(controls?.contains(time)).toBe(true);
    // 右对齐容器内只有试听与删除重录
    const btns = controls?.querySelectorAll('button') ?? [];
    const labels = Array.from(btns).map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual(['试听 本次录音', '删除重录']);
    await user.click(btn('试听 本次录音'));
    expect(screen.getByText('00:00 / --:--')).toBeInTheDocument();
  });
  it('停止录音得待提交片段：无确认即可试听/删除；提交前不调用 rec.save，计时不带「已保存」', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockReturnValue(
      undefined as never,
    );
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    await user.click(btn('开始录音'));
    await screen.findByRole('button', { name: '停止录音' });
    expect(pitch.ensureMic).toHaveBeenCalledTimes(1);
    expect(pitch.resume).toHaveBeenCalledTimes(1);
    expect(pitch.resetStats).toHaveBeenCalledTimes(1);
    expect(pitch.startMeter).toHaveBeenCalledTimes(1);
    expect(FakeMediaRecorder.instances[0]?.start).toHaveBeenCalledWith(250);
    vi.setSystemTime(new Date(2026, 0, 5, 10, 0, 5));
    await user.click(btn('停止录音'));
    txt('待提交');
    no(/本次录音.*未保存/);
    expect(vt.rec.save).not.toHaveBeenCalled();
    expect(pitch.stopMeter).toHaveBeenCalledTimes(1);
    has('删除重录');
    gone('保存录音');
    txt('0 Hz');
    expect(screen.getByText('00:05')).toHaveClass('vt-num');
    expect(screen.queryByText(/已保存/)).toBeNull();
    await user.click(btn('试听 本次录音'));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(audio()).toHaveAttribute('src', 'blob:test-1');
    const card = screen.getByText(/本次录音/).closest('.vt-sketch-host');
    expect(card?.className).not.toContain('vt-rec-progress');
    const bar = card?.querySelector<HTMLElement>('[data-slot="take-progress"]');
    expect(bar?.className).toMatch(/vt-rec-progress-bar .*h-\[6px\]/);
    expect(bar?.style.getPropertyValue('--vt-rec-pct')).toBe('0%');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });
  it('已有路线录完回填有效 f0，提交时按 D001-复评 自动入库；无帧/超界回填 0 Hz', async () => {
    resetStores(stateWithDayDone());
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    await recordAndSubmit(user);
    await waitFor(() => expect(vt.rec.save).toHaveBeenCalledTimes(1));
    const saved = vi.mocked(vt.rec.save).mock.calls[0]?.[0];
    expect(saved).toMatchObject({ round: 'R01', week: 'W01' });
    expect(saved?.name).toMatch(/^D001-复评-\d{8}-\d{6}$/);
    expect(saved?.data).toBeInstanceOf(Uint8Array);
    expect(saved?.data.byteLength).toBeGreaterThan(0);
    txt('187 Hz');
    cleanup();
    pitch.stats = null;
    renderPage(<AssessPage />);
    await recordOnly(user);
    txt('0 Hz');
    await waitFor(() => expect(btn('提交复评')).toBeDisabled());
    cleanup();
    pitch.stats = { median: 450, p10: 300, p90: 500, count: 4 };
    renderPage(<AssessPage />);
    await recordOnly(user);
    txt('0 Hz');
    await waitFor(() => expect(btn('提交复评')).toBeDisabled());
  });
  it('rec.save 失败时不写评估、保留片段与表单并提示', async () => {
    resetStores(stateWithDayDone());
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    vt.rec.save = vi.fn(async () => ({
      ok: false as const,
      error: '磁盘已满',
    }));
    await recordOnly(user);
    await user.type(screen.getByRole('textbox'), '保留的备注');
    await user.click(btn('提交复评'));
    await findTxt('录音保存失败：磁盘已满');
    expect(vtStore.state.assessments).toHaveLength(0);
    txt('待提交');
    has('试听 本次录音', '删除重录');
    expect(screen.getByRole('textbox')).toHaveValue('保留的备注');
    expect(screen.getByText('187 Hz')).toBeInTheDocument();
    expect(btn('提交复评')).toBeEnabled();
  });
  it('submitAssessment 抛错时删除刚保存的录音并提示，不清空片段与表单', async () => {
    resetStores(stateWithDayDone());
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    vt.rec.save = vi.fn(async () => {
      const s = vtStore.state;
      vtStore.setState(() => ({ ...s, plan: { ...s.plan!, finishedAt: 1 } }));
      return { ok: true as const, rel: 'R01/W01/D001-复评-x.webm', bytes: 1 };
    });
    await recordOnly(user);
    await user.type(screen.getByRole('textbox'), '还要保留');
    await user.click(btn('提交复评'));
    await findTxt('当天练习还没全部完成，完成后再提交复评');
    await waitFor(() =>
      expect(vt.rec.discard).toHaveBeenCalledWith('R01/W01/D001-复评-x.webm'),
    );
    expect(vt.rec.remove).not.toHaveBeenCalled();
    expect(vtStore.state.assessments).toHaveLength(0);
    txt('待提交');
    has('试听 本次录音', '删除重录');
    expect(screen.getByRole('textbox')).toHaveValue('还要保留');
  });
  it('待提交片段删除需确认：取消保留，确认丢弃且不调 rec.remove；新录音前丢弃旧片段', async () => {
    await recordOnly(user);
    await user.click(btn('删除重录'));
    const d = await dialog();
    dTxt(d, '删除本次录音');
    dTxt(d, '丢弃这段尚未提交的录音？');
    await user.click(within(d).getByRole('button', { name: '取消' }));
    txt('待提交');
    await del(user);
    expect(vt.rec.remove).not.toHaveBeenCalled();
    no(/本次录音/);
    gone('保存录音', '试听 本次录音');
    expect(audio()).not.toHaveAttribute('src');
    await recordOnly(user);
    await user.click(btn('开始录音'));
    await screen.findByRole('button', { name: '停止录音' });
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-1');
    expect(vt.rec.remove).not.toHaveBeenCalled();
    no(/本次录音/);
  });
  it('录完测得音高，删除该录音或丢弃重录后读数回到 0 Hz、音高回显 0 且提交禁用', async () => {
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    await recordOnly(user);
    txt('187 Hz');
    expect(screen.getByRole('button', { name: '提交基线' })).toBeEnabled();
    expect(thumbs()[1]).toHaveAttribute('aria-valuenow', '58');
    await del(user);
    await waitFor(() => expect(qbtn('试听 本次录音')).toBeNull());
    txt('0 Hz');
    expect(screen.getByRole('button', { name: '提交基线' })).toBeDisabled();
    expect(thumbs()[1]).toHaveAttribute('aria-valuenow', '0');
  });
});
describe('AssessPage 自评滑杆手绘层', () => {
  it('轨道、填充条与滑块都由手绘层绘制', () => {
    renderPage(<AssessPage />);
    const tracks = document.querySelectorAll('[data-slot="slider-track"]');
    const ranges = document.querySelectorAll('[data-slot="slider-range"]');
    const thumbs = document.querySelectorAll('[data-slot="slider-thumb"]');
    [tracks, ranges, thumbs].forEach((n) => expect(n).toHaveLength(5));
    const svgSel = 'svg.vt-sketch-svg[aria-hidden="true"]';
    tracks.forEach((t) => expect(t.querySelector(svgSel)).not.toBeNull());
    ranges.forEach((range) => {
      expect(range.classList.contains('vt-sketch-host')).toBe(true);
      expect(range.classList.contains('vt-sketch-fill-bar')).toBe(true);
      expect(range.classList.contains('bg-primary')).toBe(false);
      const svg = range.querySelector('svg.vt-sketch-svg');
      expect(svg).not.toBeNull();
      expect(svg?.querySelector('.vt-sketch-wash')).not.toBeNull();
    });
    thumbs.forEach((thumb) => {
      expect(thumb.classList.contains('vt-sketch-host')).toBe(true);
      expect(thumb.classList.contains('vt-sketch-paper')).toBe(true);
      expect(thumb.classList.contains('bg-white')).toBe(false);
      expect(thumb.classList.contains('border')).toBe(false);
      expect(thumb.classList.contains('rounded-full')).toBe(false);
      const svg = thumb.querySelector('svg.vt-sketch-svg');
      expect(svg).not.toBeNull();
      expect(svg?.querySelector('.vt-sketch-wash')).not.toBeNull();
      expect(svg?.querySelector('.vt-sketch-stroke')).not.toBeNull();
    });
  });
});
describe('AssessPage 音高测量分与评估表单', () => {
  const FIRST: Assessment = makeAssessment({
    at: new Date(2026, 0, 10, 9, 30).getTime(),
    date: '2026-01-10',
    week: 2,
    kind: 'baseline',
    f0: 180,
    note: '基线记录',
    recording: 'R01/W02/baseline.webm',
  });
  it('音高行只读：初始 0 且禁止键盘/拖动，187.4 Hz 回显 58 且不能改；其余四项自评仍可调', async () => {
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.queryByRole('button', { name: /去测/ })).toBeNull();
    expect(thumbs()[1]).toHaveAttribute('aria-valuenow', '0');
    expect(thumbs()[0]).toHaveAttribute('aria-valuenow', '50');
    const pitchSlider = thumbs()[1];
    expect(pitchSlider).toHaveAttribute('data-disabled');
    expect(pitchSlider).not.toHaveAttribute('tabindex');
    fireEvent.keyDown(pitchSlider, { key: 'ArrowRight' });
    expect(pitchSlider).toHaveAttribute('aria-valuenow', '0');
    await recordOnly(user);
    // 录完：187.4 Hz → 测量分 round((187.4−100)/150×100) = 58，只读回显
    await waitFor(() =>
      expect(thumbs()[1]).toHaveAttribute('aria-valuenow', '58'),
    );
    expect(thumbs()[1]).toHaveAttribute('data-disabled');
    fireEvent.keyDown(thumbs()[1], { key: 'ArrowRight' });
    fireEvent.pointerDown(thumbs()[1], { clientX: 10, pointerId: 1 });
    expect(thumbs()[1]).toHaveAttribute('aria-valuenow', '58');
    // 其余四项自评滑块仍可修改：钢琴卷帘（size）调到新的值
    fireEvent.keyDown(thumbs()[0], { key: 'ArrowRight' });
    expect(thumbs()[0]).toHaveAttribute('aria-valuenow', '55');
    expect(screen.queryByRole('button', { name: '保存录音' })).toBeNull();
  });
  it('音高不用输入框：悬停/聚焦给出测量分规则 tooltip，没有「去测」按钮', async () => {
    renderPage(<AssessPage />);
    const value = screen.getByText('0 Hz');
    await userEvent.setup().hover(value);
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent('音高分由录音测量得到');
    expect(tip).toHaveTextContent('按 (F0−100)/(250−100)×100 折算并夹到 0–100');
    expect(tip).toHaveTextContent('只能通过重新录音改变，不能手调');
    fireEvent.blur(value);
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    fireEvent.focus(value);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/不能手调/);
    fireEvent.blur(value);
    const hint = screen.getByText(/音高由录音自动测得，不能手调/);
    await waitFor(() => expect(hint).toBeVisible());
  });
  it('基线与复评共用一个播放器：先后试听只保留一条 src，底边样式跟着换行', async () => {
    const rev = makeAssessment({ recording: 'R01/W02/review.webm' });
    resetStores(stateWithPlan({ assessments: [FIRST, rev] }));
    const proto = HTMLMediaElement.prototype;
    vi.spyOn(proto, 'play').mockReturnValue(undefined as never);
    vi.spyOn(proto, 'pause').mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    const base = await screen.findByRole('button', { name: /baseline/ });
    const audios = document.querySelectorAll('audio'); // 录音 1 + 历史区 1
    expect(audios).toHaveLength(2);
    const baseCard = base.closest('[data-slot="card"]') as HTMLElement;
    const bar = () => baseCard.querySelector('[data-slot="baseline-progress"]');
    expect(base.closest('li')?.style.backgroundImage).toBeFalsy();
    await user.click(base);
    expect(audios[1]).toHaveAttribute('src', 'blob:test-1');
    expect(proto.play).toHaveBeenCalledTimes(1);
    expect(btn('暂停 R01/W02/baseline.webm')).toBeInTheDocument();
    const el = bar() as HTMLElement;
    expect(el.className).toMatch(/vt-rec-progress-bar .*bottom-0 .*h-\[6px\]/);
    expect(el.style.getPropertyValue('--vt-rec-pct')).toBe('0%');
    await user.click(btn('试听 R01/W02/review.webm'));
    expect(document.querySelectorAll('audio[src]')).toHaveLength(1);
    expect(proto.play).toHaveBeenCalledTimes(2);
    const revRow = btn('暂停 R01/W02/review.webm').closest('tr');
    expect(revRow?.className).toContain('vt-rec-row-progress');
    expect(revRow?.style.getPropertyValue('--vt-rec-pct')).toBe('0%');
    expect(bar()).toBeNull();
    await user.click(btn('试听 R01/W02/baseline.webm'));
    expect(revRow?.className).not.toContain('vt-rec-row-progress');
    expect(revRow?.getAttribute('style')).toBeFalsy();
  });
  it('修改备注、其余四项自评后提交：self.pitch 用测量分 58，scores.pitch 与 pitchMeasured 一致', async () => {
    const user = userEvent.setup();
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    renderPage(<AssessPage />);
    // 先录音（前置条件）才解锁自评 / 场景 / 备注
    await recordOnly(user);
    await user.type(screen.getByRole('textbox'), '今天状态不错');
    await user.click(screen.getByRole('checkbox', { name: '工作/会议' }));
    // 音高只读 58；调其余四项自评：size 50→40，melody 50→40，artic 50→40，comfort 60→100
    for (const [idx, key, times] of [
      [0, 'ArrowLeft', 2],
      [2, 'ArrowLeft', 2],
      [3, 'ArrowLeft', 2],
      [4, 'ArrowRight', 8],
    ] as const) {
      for (let i = 0; i < times; i += 1)
        fireEvent.keyDown(thumbs()[idx], { key });
    }
    await user.click(btn('提交基线'));
    await waitFor(() => expect(vtStore.state.assessments).toHaveLength(1));
    const rec = vtStore.state.assessments[0];
    expect(rec.recording).toBe('基线录音/基线录音.webm');
    expect(rec.note).toBe('今天状态不错');
    expect(rec.f0).toBe(187);
    expect(rec.goals).toEqual(['日常对话', '工作/会议']);
    expect(rec.self).toEqual({
      size: 40,
      pitch: 58,
      melody: 40,
      artic: 40,
      comfort: 100,
    });
    expect(vtStore.state.scores?.pitch).toBe(58);
    expect(vtStore.state.scores?.pitchMeasured).toBe(58);
  });
});
