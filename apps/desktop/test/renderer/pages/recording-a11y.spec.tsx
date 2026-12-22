import AssessPage from '@/pages/AssessPage';
import {
  installVt,
  renderPage,
  resetStores,
  stateWithDayDone,
} from '@test/support/utils';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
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

let originalCreate: PropertyDescriptor | undefined;
let originalRevoke: PropertyDescriptor | undefined;

beforeEach(() => {
  resetStores(stateWithDayDone());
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
  originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:a11y-1'),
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
  for (const [key, desc] of [
    ['createObjectURL', originalCreate],
    ['revokeObjectURL', originalRevoke],
  ] as const) {
    if (desc) Object.defineProperty(URL, key, desc);
    else Reflect.deleteProperty(URL, key);
  }
});

describe('AssessPage 实时音高读数与无障碍', () => {
  it('无读数时音高条具备 meter 语义、占位与刻度', () => {
    renderPage(<AssessPage />);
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
    renderPage(<AssessPage />);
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
    renderPage(<AssessPage />);
    const meter = screen.getByRole('meter', { name: '录音实时音高' });
    expect(meter).toHaveAttribute('aria-valuenow', '0');
    expect(meter).toHaveAttribute('aria-valuetext', '暂无读数');
    expect(screen.getByText('—')).toBeInTheDocument();
    const visual = meter.previousElementSibling as HTMLElement;
    const fill = visual.querySelector<HTMLElement>('[data-slot="meter-fill"]');
    expect(fill?.style.width).toBe('100%');
    expect(fill?.style.transform).toBe('scaleX(0)');
  });

  it('有统计帧时实时读数取整显示为 Hz 且音高条仍按读数映射', () => {
    pitch.stats = { median: 195.4, p10: 150.2, p90: 260.6, count: 12 };
    pitch.hz = 195;
    renderPage(<AssessPage />);
    expect(screen.getByText('195 Hz')).toBeInTheDocument();
    const meter = screen.getByRole('meter', { name: '录音实时音高' });
    expect(meter).toHaveAttribute('aria-valuenow', '50');
    expect(meter).toHaveAttribute('aria-valuetext', '195 Hz');
    const visual = meter.previousElementSibling as HTMLElement;
    const fill = visual.querySelector<HTMLElement>('[data-slot="meter-fill"]');
    expect(fill?.style.transform).toBe('scaleX(0.5)');
  });

  it('停止录音后计时冻结，但不显示「已保存」（提交前未真正落盘）', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    renderPage(<AssessPage />);
    await user.click(screen.getByRole('button', { name: '开始录音' }));
    await screen.findByRole('button', { name: '停止录音' });
    vi.setSystemTime(new Date(2026, 0, 5, 10, 0, 5));
    await user.click(screen.getByRole('button', { name: '停止录音' }));
    expect(await screen.findByText('00:05')).toBeInTheDocument();
    expect(screen.queryByText(/已保存/)).toBeNull();
    expect(pitch.stopMeter).toHaveBeenCalledTimes(1);
  });
});
