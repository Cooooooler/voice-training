import RecordPage from '@/pages/RecordPage';
import {
  installVt,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const pitch = vi.hoisted(() => ({
  hz: null as number | null,
  stats: null as {
    median: number;
    p10: number;
    p90: number;
    count: number;
  } | null,
  micOpened: false,
  ensureMic: vi.fn(),
  resume: vi.fn(),
  startMeter: vi.fn(),
  stopMeter: vi.fn(),
  resetStats: vi.fn(),
}));

vi.mock('@/hooks/usePitchMeter', () => ({
  usePitchMeter: () => pitch,
}));

vi.mock('@/components/AudioAnalysisDrawer', () => ({
  AudioAnalysisDrawer: () => null,
}));

class FakeMediaRecorder {
  static isTypeSupported = vi.fn((): boolean => true);
  state: 'inactive' | 'recording' = 'inactive';
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;
  start = vi.fn((): void => {
    this.state = 'recording';
  });
  stop = vi.fn((): void => {
    if (this.state !== 'recording') return;
    this.state = 'inactive';
    this.ondataavailable?.({
      data: new Blob(['fake-audio'], { type: 'audio/webm' }),
    } as BlobEvent);
    this.onstop?.();
  });
}

beforeEach(() => {
  resetStores(stateWithPlan());
  pitch.hz = null;
  pitch.stats = null;
  pitch.micOpened = false;
  pitch.ensureMic.mockReset();
  pitch.resume.mockReset();
  pitch.startMeter.mockReset();
  pitch.stopMeter.mockReset();
  pitch.resetStats.mockReset();
  pitch.ensureMic.mockResolvedValue({
    getTracks: () => [],
  } as unknown as MediaStream);
  pitch.resume.mockResolvedValue(undefined);
  installVt();
});

describe('RecordPage 实时音高读数与无障碍', () => {
  it('无读数时音高条具备 meter 语义、占位与刻度', () => {
    renderPage(<RecordPage />);
    const meter = screen.getByRole('meter', { name: '录音实时音高' });
    expect(meter).toHaveAttribute('aria-valuemin', '0');
    expect(meter).toHaveAttribute('aria-valuemax', '100');
    expect(meter).toHaveAttribute('aria-valuenow', '0');
    expect(meter).toHaveAttribute('aria-valuetext', '暂无读数');
    const visual = meter.previousElementSibling as HTMLElement;
    expect(visual.className).toContain('h-[10px]');
    expect(visual.style.borderRadius).toBe('6px');
    expect(screen.getByText('—')).toBeInTheDocument();
    const fill = visual.querySelector<HTMLElement>('[data-slot="meter-fill"]');
    expect(fill?.style.width).toBe('100%');
    expect(fill?.style.transformOrigin).toBe('left');
    expect(fill?.style.transform).toBe('scaleX(0)');
    expect(fill?.style.transition).toContain('transform 120ms linear');
    for (const tick of ['100', '165', '220']) {
      expect(screen.getByText(tick)).toBeInTheDocument();
    }
  });

  it('有读数时按 70–320Hz 映射填充并朗读 Hz', () => {
    pitch.hz = 195;
    renderPage(<RecordPage />);
    const meter = screen.getByRole('meter', { name: '录音实时音高' });
    expect(meter).toHaveAttribute('aria-valuenow', '50');
    expect(meter).toHaveAttribute('aria-valuetext', '195 Hz');
    const visual = meter.previousElementSibling as HTMLElement;
    const fill = visual.querySelector<HTMLElement>('[data-slot="meter-fill"]');
    expect(fill?.style.width).toBe('100%');
    expect(fill?.style.transform).toBe('scaleX(0.5)');
    expect(fill?.style.background).toBe('rgb(164, 68, 42)');
    expect(visual.style.background).toBe('rgb(239, 233, 222)');
    expect(screen.getByText('195 Hz')).toBeInTheDocument();
  });

  it('音高为 0 时仍显示暂无读数与零填充', () => {
    pitch.hz = 0;
    renderPage(<RecordPage />);
    const meter = screen.getByRole('meter', { name: '录音实时音高' });
    expect(meter).toHaveAttribute('aria-valuenow', '0');
    expect(meter).toHaveAttribute('aria-valuetext', '暂无读数');
    expect(screen.getByText('—')).toBeInTheDocument();
    const visual = meter.previousElementSibling as HTMLElement;
    const fill = visual.querySelector<HTMLElement>('[data-slot="meter-fill"]');
    expect(fill?.style.width).toBe('100%');
    expect(fill?.style.transform).toBe('scaleX(0)');
  });

  it('有统计时显示中位数与分位帧数，并可重置统计', async () => {
    const user = userEvent.setup();
    pitch.stats = { median: 195.4, p10: 150.2, p90: 260.6, count: 12 };
    renderPage(<RecordPage />);
    expect(
      screen.getByText('中位数 195 Hz · P10 150 · P90 261 · 12 帧'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /重置统计/ }));
    expect(pitch.resetStats).toHaveBeenCalledTimes(1);
  });

  it('停止录音后计时与已保存提示保留', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    renderPage(<RecordPage />);
    await user.click(screen.getByRole('button', { name: '开始录音' }));
    await screen.findByRole('button', { name: '停止并保存' });
    vi.setSystemTime(new Date(2026, 0, 5, 10, 0, 5));
    await user.click(screen.getByRole('button', { name: '停止并保存' }));
    expect(screen.getByText('00:05 (已保存)')).toBeInTheDocument();
    expect(pitch.stopMeter).toHaveBeenCalledTimes(1);
  });
});
