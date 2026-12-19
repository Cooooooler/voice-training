import type { PitchStats } from '@/hooks/usePitchMeter';
import { vtStore } from '@/lib/store';
import AssessPage from '@/pages/AssessPage';
import {
  installVt,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DIMS } from '@vt/core';
import type { Assessment } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
const FIRST: Assessment = {
  at: new Date(2026, 0, 10, 9, 30).getTime(),
  date: '2026-01-10',
  weekIndex: 2,
  self: { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
  f0: 180,
  goals: ['日常对话'],
  note: '基线记录',
};
const SECOND: Assessment = {
  at: new Date(2026, 1, 14, 10, 5).getTime(),
  date: '2026-02-14',
  weekIndex: 6,
  self: { size: 55, pitch: 62, melody: 58, artic: 60, comfort: 70 },
  f0: null,
  goals: ['日常对话', '工作/会议'],
  note: '',
};
describe('AssessPage', () => {
  it('首次进入默认自评 50 且 comfort 为 60，并显示基线提示', () => {
    renderPage(<AssessPage />);

    expect(
      screen.getByText(
        '第一次进来先做基线：录一段固定文本 → 填 5 个自评 → 生成 12 周路线。',
      ),
    ).toBeInTheDocument();
    DIMS.forEach((d) => {
      expect(screen.getByText(d.label)).toBeInTheDocument();
    });
    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(5);
    expect(sliders.map((s) => s.getAttribute('aria-valuenow'))).toEqual([
      '50',
      '50',
      '50',
      '50',
      '60',
    ]);
  });

  it('首次提交生成 12 周计划、写入 1 条评估并提示路线已生成', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);

    await user.click(
      screen.getAllByRole('button', { name: '提交并重排路线' })[0],
    );

    expect(vtStore.state.plan?.weeks).toHaveLength(12);
    expect(vtStore.state.assessments).toHaveLength(1);
    expect(vtStore.state.assessments[0].self).toEqual({
      size: 50,
      pitch: 50,
      melody: 50,
      artic: 50,
      comfort: 60,
    });
    expect(
      await screen.findByText('路线已生成：12 周，共 60 个训练日'),
    ).toBeInTheDocument();
    await waitFor(() => expect(vt.state.save).toHaveBeenCalled());
  });

  it('已有 plan 时再次提交追加评估并提示已重排', async () => {
    resetStores(stateWithPlan({ assessments: [FIRST] }));
    const user = userEvent.setup();
    renderPage(<AssessPage />);

    expect(screen.getByText(/这是第 2 次评估/)).toBeInTheDocument();
    await user.click(
      screen.getAllByRole('button', { name: '提交并重排路线' })[0],
    );

    expect(vtStore.state.assessments).toHaveLength(2);
    expect(
      await screen.findByText('已按新分数重排今天及以后的练习'),
    ).toBeInTheDocument();
  });

  it('有历史评估时 ProTable 渲染时间、周次、音高、自评与备注', () => {
    resetStores(stateWithPlan({ assessments: [FIRST, SECOND] }));
    renderPage(<AssessPage />);

    expect(screen.getByText(/这是第 3 次评估/)).toBeInTheDocument();
    expect(screen.getByText('2026-01-10 09:30')).toBeInTheDocument();
    expect(screen.getByText('第 2 周')).toBeInTheDocument();
    expect(screen.getByText('180 Hz')).toBeInTheDocument();
    expect(
      screen.getByText(
        '共鸣/音色 60 · 音高 70 · 语调旋律 50 · 咬字口型 55 · 舒适与耐力 65',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('基线记录')).toBeInTheDocument();
    expect(screen.getByText('2026-02-14 10:05')).toBeInTheDocument();
    expect(screen.getByText('第 6 周')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
  });

  it('点「去测」跳转录音页 /record', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);

    await user.click(screen.getByRole('button', { name: /去测/ }));

    expect(navigate).toHaveBeenCalledWith({ to: '/record' });
  });

  it('修改备注、音高与使用场景后提交，评估记录写入对应值', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);

    const note = screen.getByRole('textbox');
    await user.type(note, '今天状态不错');

    const f0 = screen.getByRole('spinbutton');
    await user.clear(f0);
    await user.type(f0, '185');

    await user.click(screen.getByRole('checkbox', { name: '工作/会议' }));

    await user.click(
      screen.getAllByRole('button', { name: '提交并重排路线' })[0],
    );

    const rec = vtStore.state.assessments[0];
    expect(rec.note).toBe('今天状态不错');
    expect(rec.f0).toBe(185);
    expect(rec.goals).toEqual(['日常对话', '工作/会议']);
    expect(rec.self).toEqual({
      size: 50,
      pitch: 50,
      melody: 50,
      artic: 50,
      comfort: 60,
    });
  });

  it('自评滑杆的轨道、填充条与滑块都由手绘层绘制', () => {
    renderPage(<AssessPage />);

    const tracks = document.querySelectorAll('[data-slot="slider-track"]');
    const ranges = document.querySelectorAll('[data-slot="slider-range"]');
    const thumbs = document.querySelectorAll('[data-slot="slider-thumb"]');
    expect(tracks).toHaveLength(5);
    expect(ranges).toHaveLength(5);
    expect(thumbs).toHaveLength(5);

    tracks.forEach((track) => {
      expect(
        track.querySelector('svg.vt-sketch-svg[aria-hidden="true"]'),
      ).not.toBeNull();
    });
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
type U = ReturnType<typeof userEvent.setup>;
const btn = (name: string): HTMLElement => screen.getByRole('button', { name });
const qbtn = (n: string) => screen.queryByRole('button', { name: n });
const has = (...ns: string[]) =>
  ns.forEach((n) => expect(btn(n)).toBeInTheDocument());
const gone = (...ns: string[]) => ns.forEach((n) => expect(qbtn(n)).toBeNull());
const txt = (t: string) => expect(screen.getByText(t)).toBeInTheDocument();
const no = (t: string | RegExp) => expect(screen.queryByText(t)).toBeNull();
const dTxt = (d: HTMLElement, t: string) => expect(within(d).getByText(t));
const f0 = () => screen.getByRole('spinbutton');
const audio = () => document.querySelector('audio');
const dialog = () => screen.findByRole('dialog');
const findTxt = (t: string) =>
  expect(screen.findByText(t)).resolves.toBeInTheDocument();
async function recordOnly(user: U) {
  await user.click(btn('开始录音'));
  await screen.findByRole('button', { name: '停止录音' });
  await user.click(btn('停止录音'));
  await screen.findByRole('button', { name: '保存录音' });
}
async function confirmFlow(user: U, trigger: string, label: string) {
  await user.click(btn(trigger));
  const d = await dialog();
  await user.click(within(d).getByRole('button', { name: label }));
}
const save = (u: U) => confirmFlow(u, '保存录音', '保存');
const del = (u: U) => confirmFlow(u, '删除重录', '删除');
async function recordAndSave(user: U) {
  await recordOnly(user);
  await save(user);
  await screen.findByRole('button', { name: '试听 W01/a.webm' });
}
describe('AssessRecorder 录音组件', () => {
  let user: U;
  beforeEach(() => {
    renderPage(<AssessPage />);
    user = userEvent.setup();
  });
  it('首次渲染显示开始录音与实时音高占位，无本次录音与类型下拉；拿不到麦克风时提示且不录音', async () => {
    has('开始录音');
    txt('实时音高');
    txt('—');
    expect(
      screen.getByRole('meter', { name: '录音实时音高' }),
    ).toBeInTheDocument();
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
  it('停止录音得待保存片段，保存需确认：取消不写库，确认才写入', async () => {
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
    txt('未保存');
    expect(vt.rec.save).not.toHaveBeenCalled();
    expect(pitch.stopMeter).toHaveBeenCalledTimes(1);
    has('保存录音', '删除重录');
    gone('试听 W01/a.webm');
    no('试听');
    expect(f0()).toHaveValue(null);
    txt('00:05 (已保存)');
    await user.click(btn('试听 本次录音'));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(audio()).toHaveAttribute('src', 'blob:test-1');
    const row = screen.getByText(/本次录音/).closest('[style]') as HTMLElement;
    expect(row.style.backgroundImage).toContain('0%');
    await user.click(btn('保存录音'));
    const d = await dialog();
    dTxt(d, '保存到录音库');
    dTxt(d, '将本次录音保存到录音库 recordings/ 目录？');
    await user.click(within(d).getByRole('button', { name: '取消' }));
    expect(vt.rec.save).not.toHaveBeenCalled();
    has('保存录音');
    txt('未保存');
    await save(user);
    await waitFor(() => expect(vt.rec.save).toHaveBeenCalledTimes(1));
    const saved = vi.mocked(vt.rec.save).mock.calls[0]?.[0];
    expect(saved?.week).toBe('W01');
    expect(saved?.name).toMatch(/^基线-\d{8}-\d{6}$/);
    expect(saved?.data).toBeInstanceOf(Uint8Array);
    expect(saved?.data.byteLength).toBeGreaterThan(0);
    await findTxt('已保存到 recordings/W01/a.webm');
    txt('W01/a.webm');
    has('试听 W01/a.webm');
    gone('保存录音');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    has('开始录音');
    expect(f0()).toHaveValue(null);
  });
  it('已有路线保存为复评并回填有效 f0；无帧/超界不覆盖，失败保持待保存', async () => {
    resetStores(stateWithPlan());
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    await recordOnly(user);
    expect(f0()).toHaveValue(null);
    await save(user);
    await screen.findByRole('button', { name: '试听 W01/a.webm' });
    const saved = vi.mocked(vt.rec.save).mock.calls[0]?.[0];
    expect(saved?.week).toBe('W01');
    expect(saved?.name).toMatch(/^复评-\d{8}-\d{6}$/);
    expect(f0()).toHaveValue(187);
    cleanup();
    pitch.stats = null;
    renderPage(<AssessPage />);
    await user.type(f0(), '185');
    await recordAndSave(user);
    expect(f0()).toHaveValue(185);
    cleanup();
    pitch.stats = { median: 450, p10: 300, p90: 500, count: 4 };
    renderPage(<AssessPage />);
    await recordAndSave(user);
    expect(f0()).toHaveValue(null);
    cleanup();
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    vt.rec.save = vi.fn(async () => ({
      ok: false as const,
      error: '磁盘已满',
    }));
    renderPage(<AssessPage />);
    await recordOnly(user);
    await save(user);
    await findTxt('上传失败：磁盘已满');
    has('保存录音', '试听 本次录音');
    txt('未保存');
    expect(f0()).toHaveValue(null);
  });
  it('待保存时删除需确认：取消保留，确认丢弃且不调 rec.remove；新录音前丢弃旧片段', async () => {
    await recordOnly(user);
    await user.click(btn('删除重录'));
    const d = await dialog();
    dTxt(d, '删除本次录音');
    dTxt(d, '丢弃这段尚未保存的录音？');
    await user.click(within(d).getByRole('button', { name: '取消' }));
    txt('未保存');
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
  it('已保存后删除需确认：取消保留，确认才调 rec.remove，失败时保留卡片', async () => {
    await recordAndSave(user);
    await user.click(btn('删除重录'));
    const d = await dialog();
    dTxt(d, '删除录音');
    dTxt(d, '删除录音库里的 W01/a.webm ？此操作不可恢复。');
    await user.click(within(d).getByRole('button', { name: '取消' }));
    expect(vt.rec.remove).not.toHaveBeenCalled();
    has('试听 W01/a.webm');
    await del(user);
    await waitFor(() =>
      expect(vt.rec.remove).toHaveBeenCalledWith('W01/a.webm'),
    );
    await findTxt('已删除，可重新录音');
    no(/本次录音/);
    gone('删除重录');
    expect(audio()).not.toHaveAttribute('src');
    cleanup();
    vt.rec.remove = vi.fn(async () => ({ ok: false, error: '被占用' }));
    renderPage(<AssessPage />);
    await recordAndSave(user);
    await del(user);
    await findTxt('删除失败：被占用');
    expect(btn('删除重录')).toBeVisible();
    expect(btn('试听 W01/a.webm')).toBeVisible();
  });
});
