import RealtimePage from '@/pages/RealtimePage';
import { ThemeProvider } from '@/theme';
import { renderPage } from '@test/support/utils';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const audio = vi.hoisted(() => ({
  running: false,
  error: null as string | null,
  hz: null as number | null,
  rmsDb: null as number | null,
  peakDb: null as number | null,
  harmonicsDb: [null, null, null, null, null] as (number | null)[],
  spectrumDb: [] as number[],
  history: [] as number[][],
  sampleRate: 48000,
  fftSize: 2048,
  start: vi.fn(),
  stop: vi.fn(),
}));

vi.mock('@/hooks/useRealtimeAudio', () => ({
  useRealtimeAudio: () => audio,
}));

type AudioState = Omit<typeof audio, 'start' | 'stop'>;

function resetAudio(overrides: Partial<AudioState> = {}): void {
  Object.assign(audio, {
    running: false,
    error: null,
    hz: null,
    rmsDb: null,
    peakDb: null,
    harmonicsDb: [null, null, null, null, null],
    spectrumDb: [],
    history: [],
    sampleRate: 48000,
    fftSize: 2048,
    ...overrides,
  });
  audio.start.mockReset();
  audio.start.mockResolvedValue(undefined);
  audio.stop.mockReset();
}

function populatedSpectrum(): number[] {
  return Array.from({ length: 1025 }, (_, i) => -90 + (i % 20) * 3);
}

function populatedRow(): number[] {
  return Array.from({ length: 72 }, (_, i) => (i % 9) / 10);
}

beforeEach(() => {
  resetAudio();
});

describe('RealtimePage', () => {
  it('renders five top tabs and switches through every visualization', async () => {
    const user = userEvent.setup();
    resetAudio({
      running: true,
      hz: 198.4,
      rmsDb: -18.24,
      peakDb: -6.41,
      harmonicsDb: [-12.5, -24.1, -30.2, -42, -50.5],
      spectrumDb: populatedSpectrum(),
      history: [populatedRow(), populatedRow()],
    });
    renderPage(<RealtimePage />);

    expect(screen.getByText('实时')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '停止监听' }),
    ).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      '音高',
      '谐波',
      '音量',
      '频谱',
      '声谱图',
    ]);
    expect(screen.getByText('198 Hz')).toBeInTheDocument();
    const pitchMeter = screen.getByRole('meter', { name: '实时基频' });
    expect(pitchMeter).toHaveAttribute('aria-valuenow', '51');
    expect(pitchMeter).toHaveAttribute('aria-valuetext', '198 Hz');

    await user.click(screen.getByRole('tab', { name: '谐波' }));
    expect(screen.getByText('H1')).toBeInTheDocument();
    expect(screen.getByText('-12.5 dB')).toBeInTheDocument();
    expect(screen.getByText('-50.5 dB')).toBeInTheDocument();
    const h1Meter = screen.getByRole('meter', { name: 'H1 谐波电平' });
    expect(h1Meter).toHaveAttribute('aria-valuenow', '97');
    expect(h1Meter).toHaveAttribute('aria-valuetext', '-12.5 dB');
    const h5Meter = screen.getByRole('meter', { name: 'H5 谐波电平' });
    expect(h5Meter).toHaveAttribute('aria-valuenow', '49');
    expect(h5Meter).toHaveAttribute('aria-valuetext', '-50.5 dB');

    await user.click(screen.getByRole('tab', { name: '音量' }));
    expect(screen.getByText('-18.2 dBFS')).toBeInTheDocument();
    expect(screen.getByText('-6.4 dBFS')).toBeInTheDocument();
    const volumeMeter = screen.getByRole('meter', { name: 'RMS 音量' });
    expect(volumeMeter).toHaveAttribute('aria-valuenow', '70');
    expect(volumeMeter).toHaveAttribute('aria-valuetext', '-18.2 dBFS');
    expect(
      volumeMeter.previousElementSibling?.querySelector(
        '[data-slot="meter-marker"]',
      ),
    ).not.toBeNull();

    await user.click(screen.getByRole('tab', { name: '频谱' }));
    expect(screen.getByRole('img', { name: '实时频谱图' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '声谱图' }));
    expect(
      screen.getByRole('figure', { name: '实时声谱图' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/最近约 7 秒/)).toBeInTheDocument();
  });

  it('toggles microphone monitoring through the header button', async () => {
    const user = userEvent.setup();
    const view = renderPage(<RealtimePage />);
    await user.click(screen.getByRole('button', { name: '开始监听' }));
    expect(audio.start).toHaveBeenCalledTimes(1);

    resetAudio({ running: true });
    view.rerender(
      <ThemeProvider>
        <RealtimePage />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: '停止监听' }));
    expect(audio.stop).toHaveBeenCalledTimes(1);
  });

  it('shows the microphone error alert when capture fails', () => {
    resetAudio({ error: '麦克风权限被拒绝' });
    renderPage(<RealtimePage />);
    expect(screen.getByText('麦克风不可用')).toBeInTheDocument();
    expect(screen.getByText('麦克风权限被拒绝')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '开始监听' }),
    ).toBeInTheDocument();
  });

  it('shows empty states for every tab before audio arrives', async () => {
    const user = userEvent.setup();
    renderPage(<RealtimePage />);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    const emptyPitch = screen.getByRole('meter', { name: '实时基频' });
    expect(emptyPitch).toHaveAttribute('aria-valuenow', '0');
    expect(emptyPitch).toHaveAttribute('aria-valuetext', '暂无读数');

    await user.click(screen.getByRole('tab', { name: '谐波' }));
    expect(screen.getAllByText('—').length).toBeGreaterThan(4);
    const emptyHarmonic = screen.getByRole('meter', { name: 'H1 谐波电平' });
    expect(emptyHarmonic).toHaveAttribute('aria-valuenow', '0');
    expect(emptyHarmonic).toHaveAttribute('aria-valuetext', '暂无读数');

    await user.click(screen.getByRole('tab', { name: '音量' }));
    expect(screen.getAllByText('—').length).toBeGreaterThan(1);
    const emptyVolume = screen.getByRole('meter', { name: 'RMS 音量' });
    expect(emptyVolume).toHaveAttribute('aria-valuenow', '0');
    expect(emptyVolume).toHaveAttribute('aria-valuetext', '暂无读数');
    expect(
      emptyVolume.previousElementSibling?.querySelector(
        '[data-slot="meter-marker"]',
      ),
    ).toBeNull();

    await user.click(screen.getByRole('tab', { name: '频谱' }));
    expect(screen.getAllByText('等待音频输入…').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: '声谱图' }));
    expect(screen.getAllByText('等待音频输入…').length).toBeGreaterThan(0);
  });

  it('treats a short harmonics array as missing readings', async () => {
    const user = userEvent.setup();
    resetAudio({ harmonicsDb: [-12.5] });
    renderPage(<RealtimePage />);
    await user.click(screen.getByRole('tab', { name: '谐波' }));
    const h1Meter = screen.getByRole('meter', { name: 'H1 谐波电平' });
    expect(h1Meter).toHaveAttribute('aria-valuenow', '97');
    const h2Meter = screen.getByRole('meter', { name: 'H2 谐波电平' });
    expect(h2Meter).toHaveAttribute('aria-valuenow', '0');
    expect(h2Meter).toHaveAttribute('aria-valuetext', '暂无读数');
  });

  it('keeps the spectrogram canvas inert without a 2d context', async () => {
    const user = userEvent.setup();
    resetAudio({ history: [populatedRow()] });
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(null);
    try {
      renderPage(<RealtimePage />);
      await user.click(screen.getByRole('tab', { name: '声谱图' }));
      const canvas = screen
        .getByRole('figure', { name: '实时声谱图' })
        .querySelector('canvas');
      expect(canvas).toBeInstanceOf(HTMLCanvasElement);
      expect(canvas?.getAttribute('width')).toBe('900');
      expect(canvas?.getAttribute('height')).toBe('260');
    } finally {
      getContext.mockRestore();
    }
  });

  it('waits for a non-empty spectrogram row before painting', async () => {
    const user = userEvent.setup();
    resetAudio({ history: [[]] });
    renderPage(<RealtimePage />);
    await user.click(screen.getByRole('tab', { name: '声谱图' }));
    const figure = screen.getByRole('figure', { name: '实时声谱图' });
    expect(figure.querySelector('canvas')).toBeInstanceOf(HTMLCanvasElement);
  });
});
