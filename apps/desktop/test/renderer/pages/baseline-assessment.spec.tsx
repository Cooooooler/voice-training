import type { PitchStats } from '@/hooks/usePitchMeter';
import { submitAssessment, vtStore } from '@/lib/store';
import AssessPage from '@/pages/AssessPage';
import {
  installVt,
  renderPage,
  resetStores,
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
const FIRST: Assessment = {
  at: new Date(2026, 0, 10, 9, 30).getTime(),
  date: '2026-01-10',
  weekIndex: 2,
  self: { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
  f0: 180,
  goals: ['日常对话'],
  note: '基线记录',
  recording: 'W02/baseline.webm',
};
const SECOND: Assessment = {
  at: new Date(2026, 1, 14, 10, 5).getTime(),
  date: '2026-02-14',
  weekIndex: 6,
  self: { size: 55, pitch: 62, melody: 58, artic: 60, comfort: 70 },
  f0: null,
  goals: ['日常对话', '工作/会议'],
  note: '',
  recording: 'W06/second.webm',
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
    await recordAndSave(user);

    await user.click(screen.getByRole('button', { name: '提交并重排路线' }));

    expect(vtStore.state.plan?.weeks).toHaveLength(12);
    expect(vtStore.state.assessments).toHaveLength(1);
    expect(vtStore.state.assessments[0].recording).toBe('W01/a.webm');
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
    await recordAndSave(user);
    await user.click(screen.getByRole('button', { name: '提交并重排路线' }));

    expect(vtStore.state.assessments).toHaveLength(2);
    expect(vtStore.state.assessments[1].recording).toBe('W01/a.webm');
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

  it('音高不用输入框：显示只读读数，悬停/聚焦给出生成规则 tooltip，没有「去测」按钮', async () => {
    renderPage(<AssessPage />);
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.queryByRole('button', { name: /去测/ })).toBeNull();
    const value = screen.getByText('0 Hz');
    const user = userEvent.setup();
    await user.hover(value);
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent('保存录音后自动回填：取刚录下的音频');
    expect(tip).toHaveTextContent('仅 60–400 Hz 视为有效');
    expect(tip).toHaveTextContent('(F0−100)/(250−100)×100');
    expect(tip).toHaveTextContent('45% 测量分 + 55% 自评');
    fireEvent.blur(value);
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    fireEvent.focus(value);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/60–400 Hz/);
    fireEvent.blur(value);
  });

  it('复评历史用「试听」列和录音库同一套播放器：点击播放、时间常在', async () => {
    resetStores(stateWithPlan({ assessments: [FIRST] }));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockReturnValue(
      undefined as never,
    );
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    expect(
      screen.getByRole('columnheader', { name: '试听' }),
    ).toBeInTheDocument();
    const btn = await screen.findByRole('button', {
      name: '试听 W02/baseline.webm',
    });
    expect(screen.getByText('00:00 / --:--')).toBeInTheDocument();
    await user.click(btn);
    // 页面里还有录音组件的隐藏 audio；取历史表格自己的那个
    const audios = document.querySelectorAll('audio');
    expect(audios[audios.length - 1]).toHaveAttribute('src', 'blob:test-1');
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('button', { name: '暂停 W02/baseline.webm' }),
    ).toBeInTheDocument();
    const rowEl = screen
      .getByText('2026-01-10 09:30')
      .closest('tr') as HTMLElement;
    expect(rowEl.style.backgroundImage).toContain('var(--destructive)');
  });

  it('修改备注与使用场景后提交，评估记录写入对应值，音高来自录音测量', async () => {
    const user = userEvent.setup();
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    renderPage(<AssessPage />);

    const note = screen.getByRole('textbox');
    await user.type(note, '今天状态不错');

    await user.click(screen.getByRole('checkbox', { name: '工作/会议' }));

    await recordAndSave(user);
    await user.click(screen.getByRole('button', { name: '提交并重排路线' }));

    const rec = vtStore.state.assessments[0];
    expect(rec.recording).toBe('W01/a.webm');
    expect(rec.note).toBe('今天状态不错');
    expect(rec.f0).toBe(187);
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
    [tracks, ranges, thumbs].forEach((n) => expect(n).toHaveLength(5));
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
async function recordOnly(user: U) {
  await user.click(btn('开始录音'));
  await screen.findByRole('button', { name: '停止录音' });
  await user.click(btn('停止录音'));
  await screen.findByRole('button', { name: '保存录音' });
}
async function confirmFlow(user: U, trigger: string, label: string) {
  await user.click(btn(trigger));
  const d = await screen.findByRole('dialog');
  await user.click(within(d).getByRole('button', { name: label }));
}
const save = (u: U) => confirmFlow(u, '保存录音', '保存');
async function recordAndSave(user: U) {
  await recordOnly(user);
  await save(user);
  await screen.findByRole('button', { name: '试听 W01/a.webm' });
}

describe('评估必须绑定录音', () => {
  it('页面只有一个提交按钮（页头不再放按钮）；没有录音时提交禁用，鼠标移入按钮出现说明 tooltip，store 也会拒绝', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    const buttons = screen.getAllByRole('button', { name: '提交并重排路线' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toBeDisabled();
    const header = screen.getByRole('banner');
    expect(
      within(header).queryByRole('button', { name: '提交并重排路线' }),
    ).toBeNull();
    // 默认不展示说明，只作为 tooltip 在悬停/聚焦时出现
    expect(
      screen.queryByText(
        /还不能提交：请先录音，并点录音条里的「保存到录音库」按钮/,
      ),
    ).toBeNull();
    await user.hover(buttons[0]);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '还不能提交：请先录音，并点录音条里的「保存到录音库」按钮；评估必须绑定音频。',
    );
    fireEvent.blur(buttons[0].parentElement as HTMLElement);
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(() =>
      submitAssessment({
        self: { size: 50, pitch: 50, melody: 50, artic: 50, comfort: 60 },
        f0: null,
        goals: ['日常对话'],
        note: '',
        recording: '',
      }),
    ).toThrow('没有录音不能提交评估');
    expect(vtStore.state.plan).toBeNull();
    expect(vtStore.state.assessments).toHaveLength(0);
  });

  it('录音仅录完未保存时仍不能提交；保存到录音库后才启用', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordOnly(user);
    const submitBtn = screen.getByRole('button', { name: '提交并重排路线' });
    expect(submitBtn).toBeDisabled();
    await user.hover(submitBtn);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '还不能提交：请先录音，并点录音条里的「保存到录音库」按钮；评估必须绑定音频。',
    );
    fireEvent.blur(submitBtn.parentElement as HTMLElement);
    expect(vtStore.state.assessments).toHaveLength(0);
    await save(user);
    await screen.findByRole('button', { name: '试听 W01/a.webm' });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '提交并重排路线' }),
      ).toBeEnabled(),
    );
    expect(screen.getByText('本次录音已绑定：W01/a.webm')).toBeInTheDocument();
    await user.hover(screen.getByRole('button', { name: '提交并重排路线' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '提交后今天及以后的练习会按新分数重排',
    );
    fireEvent.blur(
      screen.getByRole('button', { name: '提交并重排路线' })
        .parentElement as HTMLElement,
    );
  });

  it('提交后绑定路径写入评估，并清空本次录音等待下一次复评重新录制', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordAndSave(user);
    await user.click(screen.getByRole('button', { name: '提交并重排路线' }));
    expect(vtStore.state.assessments).toHaveLength(1);
    expect(vtStore.state.assessments[0].recording).toBe('W01/a.webm');
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '提交并重排路线' }),
      ).toBeDisabled(),
    );
    expect(screen.queryByText(/本次录音/)).toBeNull();
    expect(screen.queryByText(/还不能提交/)).toBeNull();
    const submit = screen.getByRole('button', { name: '提交并重排路线' });
    const wrapper = submit.parentElement as HTMLElement;
    expect(wrapper).toHaveAttribute('tabindex', '0');
    fireEvent.focus(wrapper);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/还不能提交/);
    fireEvent.blur(wrapper);
  });

  it('测不到有效音高时读数显示 0 Hz、提交禁用，悬停给出缺音高说明也不写库', async () => {
    pitch.stats = null;
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordAndSave(user);
    expect(screen.getByText('0 Hz')).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: '提交并重排路线' });
    expect(submit).toBeDisabled();
    await user.hover(submit);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '还不能提交：这段录音没测到有效音高（需 60–400 Hz）。请重新录一段、正常说话，测出音高后再提交。',
    );
    fireEvent.blur(submit.parentElement as HTMLElement);
    expect(vtStore.state.assessments).toHaveLength(0);
  });

  it('已绑定评估的录音：删除重录按钮禁用，悬停 tooltip 说明被引用，不弹框也不调 rec.remove', async () => {
    const withRef = stateWithPlan();
    withRef.assessments = [{ ...FIRST, recording: 'W01/a.webm' }];
    resetStores(withRef);
    const user = userEvent.setup();
    renderPage(<AssessPage />);
    await recordOnly(user);
    await save(user);
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: '保存录音' }),
      ).not.toBeInTheDocument(),
    );
    const del = screen.getByRole('button', { name: '删除重录' });
    expect(del).toBeDisabled();
    await user.hover(del);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      /录音 W01\/a\.webm 已被评估记录/,
    );
    fireEvent.blur(del.parentElement as HTMLElement);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(vt.rec.remove).not.toHaveBeenCalled();
  });
});
