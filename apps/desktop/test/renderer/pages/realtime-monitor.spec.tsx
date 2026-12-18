import { PITCH_HISTORY_POINTS } from '@/lib/realtime-analysis';
import { HarmonicsPanel } from '@/pages/realtime/HarmonicsPanel';
import RealtimePage from '@/pages/RealtimePage';
import { HARMONICS_PALETTE, ThemeProvider, useTheme } from '@/theme';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HarmonicsSummary } from '@vt/core';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const audio = vi.hoisted(() => ({
  running: false,
  error: null as string | null,
  hz: null as number | null,
  pitchHistory: [] as (number | null)[],
  volumeHistory: [] as (number | null)[],
  rmsDb: null as number | null,
  peakDb: null as number | null,
  harmonicsDb: [null, null, null, null, null] as (number | null)[],
  harmonicsSummary: null as HarmonicsSummary | null,
  spectrumDb: [] as number[],
  spectrumPeakDb: [] as number[],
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
    pitchHistory: [],
    volumeHistory: [],
    rmsDb: null,
    peakDb: null,
    harmonicsDb: [null, null, null, null, null],
    harmonicsSummary: null,
    spectrumDb: [],
    spectrumPeakDb: [],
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

function summary(overrides: Partial<HarmonicsSummary> = {}): HarmonicsSummary {
  return {
    count: 12,
    harmonicsDb: [-12.5, -24.1, -30.2, -42, -50.5],
    h1h2: 11.6,
    h1h5: 38,
    tilt: -8.7,
    balance: -11.6,
    quadrant: { quality: 'soft', brightness: 'bright', label: '轻柔且明亮' },
    ...overrides,
  };
}

function DarkToggle(): ReactNode {
  const { setMode } = useTheme();
  return (
    <button type="button" onClick={() => setMode('dark')}>
      切换到深色
    </button>
  );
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
      pitchHistory: [180, 200, null, 210, 230],
      volumeHistory: [-55, -40, null, -33, -20, -16],
      rmsDb: -18.24,
      peakDb: -6.41,
      harmonicsDb: [-12.5, -24.1, -30.2, -42, -50.5],
      harmonicsSummary: summary(),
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
    const pitchChart = screen.getByRole('img', { name: '实时音高曲线' });
    expect(within(pitchChart).getByText('女性')).toBeInTheDocument();
    expect(within(pitchChart).getByText('中性')).toBeInTheDocument();
    expect(within(pitchChart).getByText('男性')).toBeInTheDocument();
    expect(within(pitchChart).getByText('450 Hz')).toBeInTheDocument();
    expect(within(pitchChart).getByText('50 Hz')).toBeInTheDocument();
    expect(
      pitchChart.querySelectorAll('[data-slot="pitch-zone"]'),
    ).toHaveLength(3);
    expect(
      pitchChart.querySelectorAll('[data-slot="pitch-point"]'),
    ).toHaveLength(4);
    expect(
      pitchChart.querySelectorAll('[data-slot="pitch-line"]'),
    ).toHaveLength(2);

    await user.click(screen.getByRole('tab', { name: '谐波' }));
    const harmonicsChart = screen.getByRole('img', {
      name: '实时谐波与发声象限图',
    });
    for (const label of ['H1', 'H2', 'H3', 'H4', 'H5']) {
      expect(within(harmonicsChart).getByText(label)).toBeInTheDocument();
    }
    expect(
      Array.from(
        harmonicsChart.querySelectorAll('[data-slot="harmonic-value"]'),
        (node) => node.textContent,
      ),
    ).toEqual(['78', '66', '60', '48', '40']);
    expect(
      harmonicsChart.querySelectorAll('[data-slot="harmonic-bar"]'),
    ).toHaveLength(5);
    expect(
      harmonicsChart.querySelectorAll('[data-slot="harmonics-curve"]'),
    ).toHaveLength(1);
    expect(
      harmonicsChart.querySelectorAll('[data-slot="quadrant-dot"]'),
    ).toHaveLength(1);
    expect(screen.getByText('更轻柔、更明亮')).toBeInTheDocument();
    expect(screen.getByText('摘要')).toBeInTheDocument();
    for (const text of [
      '气声 / 压声',
      'H1-H2 表示更带气音的发声模式',
      'H1-H2: +11.6 dB',
      '更暗 / 更亮',
      '高频谐波较丰富，听感更明亮',
      'H1-H5: +38.0 dB',
      '低频/高频平衡 -11.6 dB',
      '频谱倾斜',
      'H1-H5 频段中度倾斜',
      'H1-H5: -8.7 dB/oct',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(
      screen.getByText(/显示最近一次检测到的浊音帧结果/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '音量' }));
    expect(screen.getByText('-18.2 dBFS')).toBeInTheDocument();
    expect(screen.getByText('-6.4 dBFS')).toBeInTheDocument();
    const volumeChart = screen.getByRole('img', { name: '实时音量曲线' });
    expect(within(volumeChart).getAllByText('10 dB')).toHaveLength(1);
    expect(within(volumeChart).getByText('100 dB')).toBeInTheDocument();
    expect(
      volumeChart.querySelectorAll('[data-slot="volume-tick"]'),
    ).toHaveLength(10);
    expect(
      volumeChart.querySelectorAll('[data-slot="volume-line"]'),
    ).toHaveLength(2);

    await user.click(screen.getByRole('tab', { name: '频谱' }));
    expect(screen.getByRole('img', { name: '实时频谱图' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '声谱图' }));
    const spectrogram = screen.getByRole('figure', { name: '实时声谱图' });
    expect(spectrogram).toHaveTextContent(/最近约 7 秒/);
    expect(
      spectrogram.querySelector('[data-slot="spectrogram-pitch-line"]'),
    ).not.toBeNull();
  });

  it('breaks the pitch line across silence and keeps isolated readings as points', () => {
    resetAudio({
      running: true,
      hz: 190,
      pitchHistory: [180, null, 190, 200, 210, null, 220],
    });
    renderPage(<RealtimePage />);
    const pitchChart = screen.getByRole('img', { name: '实时音高曲线' });
    expect(
      pitchChart.querySelectorAll('[data-slot="pitch-point"]'),
    ).toHaveLength(4);
    expect(
      pitchChart.querySelectorAll('[data-slot="pitch-line"]'),
    ).toHaveLength(1);
  });

  it('keeps a readable marker density across the 10-second pitch history', () => {
    resetAudio({
      running: true,
      hz: 322,
      pitchHistory: Array.from(
        { length: PITCH_HISTORY_POINTS },
        (_, index) => 180 + index,
      ),
    });
    renderPage(<RealtimePage />);
    expect(screen.getByText(/滚动显示最近约 10 秒/)).toBeInTheDocument();
    const pitchChart = screen.getByRole('img', { name: '实时音高曲线' });
    expect(
      pitchChart.querySelectorAll('[data-slot="pitch-line"]'),
    ).toHaveLength(1);
    expect(
      pitchChart.querySelectorAll('[data-slot="pitch-point"]'),
    ).toHaveLength(49);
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
    const emptyPitch = screen.getByRole('img', { name: '实时音高曲线' });
    expect(within(emptyPitch).getByText('等待音频输入…')).toBeInTheDocument();
    expect(
      emptyPitch.querySelectorAll('[data-slot="pitch-point"]'),
    ).toHaveLength(0);

    await user.click(screen.getByRole('tab', { name: '谐波' }));
    expect(screen.getAllByText('—').length).toBeGreaterThan(4);
    const emptyHarmonic = screen.getByRole('img', {
      name: '实时谐波与发声象限图',
    });
    expect(
      emptyHarmonic.querySelectorAll('[data-slot="harmonic-bar"]'),
    ).toHaveLength(0);
    expect(
      emptyHarmonic.querySelectorAll('[data-slot="harmonics-curve"]'),
    ).toHaveLength(0);
    expect(
      emptyHarmonic.querySelectorAll('[data-slot="quadrant-dot"]'),
    ).toHaveLength(0);
    expect(screen.getByText('等待稳定发声…')).toBeInTheDocument();
    expect(screen.getByText('等待 H1–H2 读数')).toBeInTheDocument();
    expect(screen.getByText('等待谐波平衡读数')).toBeInTheDocument();
    expect(screen.getByText('等待频谱倾斜读数')).toBeInTheDocument();
    expect(screen.getByText('H1-H2: —')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '音量' }));
    expect(screen.getAllByText('—').length).toBeGreaterThan(1);
    const emptyVolume = screen.getByRole('img', { name: '实时音量曲线' });
    expect(within(emptyVolume).getByText('等待音频输入…')).toBeInTheDocument();
    expect(
      emptyVolume.querySelectorAll('[data-slot="volume-line"]'),
    ).toHaveLength(0);

    await user.click(screen.getByRole('tab', { name: '频谱' }));
    expect(screen.getAllByText('等待音频输入…').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: '声谱图' }));
    expect(screen.getAllByText('等待音频输入…').length).toBeGreaterThan(0);
  });

  it('treats a short harmonics summary as missing readings', async () => {
    const user = userEvent.setup();
    resetAudio({
      harmonicsSummary: summary({
        harmonicsDb: [-12.5],
        h1h2: null,
        h1h5: null,
        tilt: null,
        balance: null,
        quadrant: null,
      }),
    });
    renderPage(<RealtimePage />);
    await user.click(screen.getByRole('tab', { name: '谐波' }));
    const chart = screen.getByRole('img', { name: '实时谐波与发声象限图' });
    const bars = chart.querySelectorAll('[data-slot="harmonic-bar"]');
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveAttribute('data-harmonic', 'H1');
    expect(
      chart.querySelector('[data-slot="harmonic-value"]')?.textContent,
    ).toBe('78');
    expect(within(chart).getAllByText('—')).toHaveLength(5);
    expect(
      chart.querySelectorAll('[data-slot="harmonics-curve"]'),
    ).toHaveLength(0);
    expect(screen.getByText('H1-H2: —')).toBeInTheDocument();
    expect(screen.getAllByText('H1-H5: —')).toHaveLength(2);
    expect(screen.getByText('低频/高频平衡 —')).toBeInTheDocument();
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
      expect(canvas?.getAttribute('height')).toBe('384');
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

  it('renders pressed-dark guidance and places the dot upper-left', async () => {
    const user = userEvent.setup();
    resetAudio({
      harmonicsSummary: summary({
        h1h2: 1.2,
        h1h5: 4.2,
        tilt: -14,
        balance: 8,
        quadrant: {
          quality: 'pressed',
          brightness: 'dark',
          label: '紧致且深色',
        },
      }),
    });
    renderPage(<RealtimePage />);
    await user.click(screen.getByRole('tab', { name: '谐波' }));
    expect(screen.getByText('更紧致、更深色')).toBeInTheDocument();
    expect(screen.getByText('H1-H2 表示更紧绷的发声模式')).toBeInTheDocument();
    expect(
      screen.getByText(
        'H1 和 H2 之间的区别通常与气声有关，间隙越大通常气声越重；间隙越小则声音越紧绷。',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('高次谐波衰减较快，听感更深沉'),
    ).toBeInTheDocument();
    expect(screen.getByText('H1-H5 频段明显倾斜')).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: '实时谐波与发声象限图' });
    const dot = chart.querySelector('[data-slot="quadrant-dot"]');
    expect(dot).not.toBeNull();
    expect(Number(dot?.getAttribute('cx'))).toBeLessThan(748);
    expect(Number(dot?.getAttribute('cy'))).toBeLessThan(181);
  });

  it('falls back to balance for the quadrant dot when tilt is missing', () => {
    renderPage(
      <HarmonicsPanel summary={summary({ tilt: null, balance: -12 })} />,
    );
    expect(screen.getByText('等待频谱倾斜读数')).toBeInTheDocument();
    expect(screen.getByText('更轻柔、更明亮')).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: '实时谐波与发声象限图' });
    const dot = chart.querySelector('[data-slot="quadrant-dot"]');
    expect(dot).not.toBeNull();
    expect(Number(dot?.getAttribute('cx'))).toBeGreaterThan(748);
    expect(Number(dot?.getAttribute('cy'))).toBeGreaterThan(181);
  });

  it('labels gentle tilt and switches to the dark theme palette', () => {
    renderPage(
      <>
        <HarmonicsPanel
          summary={summary({
            h1h2: 6,
            tilt: -1.5,
            quadrant: {
              quality: 'soft',
              brightness: 'bright',
              label: '轻柔且明亮',
            },
          })}
        />
        <DarkToggle />
      </>,
    );
    expect(screen.getByText('H1-H5 频段较为平缓')).toBeInTheDocument();
    expect(
      screen.getByText('H1-H2 表示更带气音的发声模式'),
    ).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: '实时谐波与发声象限图' });
    const quadrant = chart.querySelector('[data-slot="harmonic-quadrant"]');
    expect(quadrant).toHaveAttribute(
      'fill',
      HARMONICS_PALETTE.light.quadrantBg,
    );
    fireEvent.click(screen.getByRole('button', { name: '切换到深色' }));
    expect(quadrant).toHaveAttribute('fill', HARMONICS_PALETTE.dark.quadrantBg);
  });
});
