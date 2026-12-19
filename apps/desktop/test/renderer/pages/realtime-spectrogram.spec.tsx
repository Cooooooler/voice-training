import {
  SPECTROGRAM_ROWS,
  buildSpectrogramRamp,
  sampleSpectrogramColor,
  spectrogramDisplayLevel,
  spectrogramFrequencyRatio,
} from '@/lib/realtime-analysis';
import RealtimePage from '@/pages/RealtimePage';
import { SpectrogramPanel } from '@/pages/realtime/SpectrogramPanel';
import { SPECTROGRAM_PALETTE, ThemeProvider } from '@/theme';
import { renderPage } from '@test/support/utils';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useRealtimeAudio', () => ({
  useRealtimeAudio: () => ({
    running: false,
    error: null,
    hz: null,
    pitchHistory: [],
    volumeHistory: [],
    rmsDb: null,
    peakDb: null,
    harmonicsSummary: null,
    spectrumDb: [],
    spectrumPeakDb: [],
    history: [],
    sampleRate: 48000,
    fftSize: 2048,
    start: vi.fn(),
    stop: vi.fn(),
  }),
}));

const RAMP = buildSpectrogramRamp(SPECTROGRAM_PALETTE.stops);
const FRAME_WIDTH = 900 / SPECTROGRAM_ROWS;
const PLOT_HEIGHT = 384;

interface FillCall {
  readonly style: string;
  readonly rect: readonly [number, number, number, number];
}

interface FakeContext {
  fillStyle: string;
  imageSmoothingEnabled: boolean;
  imageSmoothingQuality: string;
  readonly fills: FillCall[];
  readonly clearRect: ReturnType<typeof vi.fn>;
  readonly fillRect: ReturnType<typeof vi.fn>;
  readonly drawImage: ReturnType<typeof vi.fn>;
}

function makeContext(): FakeContext {
  const fills: FillCall[] = [];
  let fillStyle = '';
  const clearRect = vi.fn();
  const fillRect = vi.fn(
    (x: number, y: number, width: number, height: number) => {
      fills.push({ style: fillStyle, rect: [x, y, width, height] });
    },
  );
  const drawImage = vi.fn();
  return {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: string) {
      fillStyle = value;
    },
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    fills,
    clearRect,
    fillRect,
    drawImage,
  };
}

function installCanvasContext(): FakeContext[] {
  const contexts: FakeContext[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    const context = makeContext();
    contexts.push(context);
    return context as unknown as CanvasRenderingContext2D;
  });
  return contexts;
}

function row(values: readonly number[]): number[] {
  return [...values];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SpectrogramPanel', () => {
  it('renders the ERB frequency ticks, canvas and empty state', () => {
    renderPage(<SpectrogramPanel history={[]} />);
    const figure = screen.getByRole('figure', { name: '实时声谱图' });
    const canvas = figure.querySelector('canvas');
    expect(canvas).toBeInstanceOf(HTMLCanvasElement);
    expect(canvas?.getAttribute('width')).toBe('900');
    expect(canvas?.getAttribute('height')).toBe('384');
    expect(
      Array.from(
        figure.querySelectorAll('[data-slot="spectrogram-freq-tick"]'),
        (node) => node.textContent,
      ),
    ).toEqual([
      '100Hz',
      '200Hz',
      '300Hz',
      '400Hz',
      '500Hz',
      '1000Hz',
      '1500Hz',
      '2000Hz',
      '2500Hz',
      '3000Hz',
    ]);
    expect(
      figure.querySelector('[data-slot="spectrogram-waiting"]'),
    ).not.toBeNull();
    expect(figure.querySelector('figcaption')?.textContent).toContain(
      '等待音频输入',
    );
    expect(screen.getByText(/最近约 7 秒/)).toBeInTheDocument();
  });

  it('paints a smoothed plasma heatmap from the newest frame and overlays pitch', () => {
    const contexts = installCanvasContext();
    renderPage(
      <SpectrogramPanel
        history={[row([0, 0.5, 1]), row([1, 0.5, 0])]}
        pitchHistory={[180, null, 200, 210]}
      />,
    );
    const figure = screen.getByRole('figure', { name: '实时声谱图' });
    const main = contexts[0];
    const buffer = contexts[1];
    expect(main.clearRect).toHaveBeenCalledWith(0, 0, 900, 384);
    expect(main.fills).toEqual([
      { style: SPECTROGRAM_PALETTE.plot, rect: [0, 0, 900, 384] },
    ]);
    expect(buffer.clearRect).toHaveBeenCalledWith(0, 0, 2, 3);
    expect(buffer.fills).toHaveLength(6);
    expect(buffer.fills[0].rect).toEqual([0, 2, 1, 1]);
    expect(buffer.fills[2].rect).toEqual([0, 0, 1, 1]);
    expect(buffer.fills[5].rect).toEqual([1, 0, 1, 1]);
    expect(buffer.fills[0].style).toBe(
      sampleSpectrogramColor(spectrogramDisplayLevel(0), RAMP),
    );
    expect(buffer.fills[2].style).toBe(
      sampleSpectrogramColor(spectrogramDisplayLevel(1), RAMP),
    );
    expect(main.imageSmoothingEnabled).toBe(true);
    expect(main.imageSmoothingQuality).toBe('high');
    const draw = main.drawImage.mock.calls[0];
    const startX = 900 - 2 * FRAME_WIDTH;
    expect(draw[0]).toBeInstanceOf(HTMLCanvasElement);
    expect(draw.slice(1)).toEqual([
      0,
      0,
      2,
      3,
      startX,
      0,
      2 * FRAME_WIDTH,
      384,
    ]);
    expect(
      figure.querySelector('[data-slot="spectrogram-waiting"]'),
    ).toBeNull();
    const line = figure.querySelector('[data-slot="spectrogram-pitch-line"]');
    expect(line).not.toBeNull();
    expect(line?.getAttribute('points')?.split(' ')).toHaveLength(2);
    const points = Array.from(
      figure.querySelectorAll('[data-slot="spectrogram-pitch-point"]'),
    );
    expect(points).toHaveLength(2);
    expect(Number(points[0].getAttribute('cx'))).toBeCloseTo(
      startX + 0.5 * FRAME_WIDTH,
      6,
    );
    expect(Number(points[0].getAttribute('cy'))).toBeCloseTo(
      392 - spectrogramFrequencyRatio(200) * PLOT_HEIGHT,
      6,
    );
    expect(points[0]).toHaveAttribute('fill', SPECTROGRAM_PALETTE.pitchPoint);
  });

  it('breaks the pitch line across silence and keeps isolated readings as points', () => {
    const view = renderPage(
      <SpectrogramPanel
        history={[row([0.1]), row([0.2]), row([0.3]), row([0.4])]}
        pitchHistory={[180, 200, null, 220]}
      />,
    );
    const figure = screen.getByRole('figure', { name: '实时声谱图' });
    expect(
      figure.querySelectorAll('[data-slot="spectrogram-pitch-line"]'),
    ).toHaveLength(1);
    expect(
      figure.querySelectorAll('[data-slot="spectrogram-pitch-point"]'),
    ).toHaveLength(3);
    view.rerender(
      <ThemeProvider>
        <SpectrogramPanel
          history={[row([0.1]), row([0.2]), row([0.3]), row([0.4])]}
          pitchHistory={[null, 180, null, 220]}
        />
      </ThemeProvider>,
    );
    const updated = screen.getByRole('figure', { name: '实时声谱图' });
    expect(
      updated.querySelectorAll('[data-slot="spectrogram-pitch-line"]'),
    ).toHaveLength(0);
    expect(
      updated.querySelectorAll('[data-slot="spectrogram-pitch-point"]'),
    ).toHaveLength(2);
  });

  it('skips empty rows and paints the background before data arrives', () => {
    const contexts = installCanvasContext();
    const view = renderPage(
      <SpectrogramPanel history={[row([])]} pitchHistory={[190]} />,
    );
    expect(contexts).toHaveLength(1);
    expect(contexts[0].fills).toHaveLength(1);
    expect(contexts[0].fills[0].style).toBe(SPECTROGRAM_PALETTE.plot);
    expect(
      screen
        .getByRole('figure', { name: '实时声谱图' })
        .querySelector('[data-slot="spectrogram-waiting"]'),
    ).not.toBeNull();
    contexts.length = 0;
    view.rerender(
      <ThemeProvider>
        <SpectrogramPanel
          history={[row([]), row([Number.NaN, 0.5])]}
          pitchHistory={[null, 190]}
        />
      </ThemeProvider>,
    );
    const main = contexts[0];
    const buffer = contexts[1];
    expect(buffer.fills).toHaveLength(2);
    expect(buffer.fills[0].rect).toEqual([1, 1, 1, 1]);
    expect(buffer.fills[0].style).toBe(
      sampleSpectrogramColor(spectrogramDisplayLevel(Number.NaN), RAMP),
    );
    expect(buffer.fills[1].style).toBe(
      sampleSpectrogramColor(spectrogramDisplayLevel(0.5), RAMP),
    );
    expect(main.drawImage).toHaveBeenCalledTimes(1);
    expect(
      screen
        .getByRole('figure', { name: '实时声谱图' })
        .querySelector('[data-slot="spectrogram-waiting"]'),
    ).toBeNull();
  });
});

describe('RealtimePage tab switching', () => {
  it('switches realtime page tabs without starting a document view transition', async () => {
    const user = userEvent.setup();
    const startViewTransition = vi.fn();
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: startViewTransition,
    });
    try {
      renderPage(<RealtimePage />);
      await user.click(screen.getByRole('tab', { name: '声谱图' }));
      expect(
        screen.getByRole('figure', { name: '实时声谱图' }),
      ).toBeInTheDocument();
      expect(startViewTransition).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(document, 'startViewTransition');
    }
  });
});
