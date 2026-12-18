import { spectrumFrequencyRatio } from '@/lib/realtime-analysis';
import { SpectrumPanel } from '@/pages/realtime/SpectrumPanel';
import { SPECTRUM_PALETTE, ThemeProvider, useTheme } from '@/theme';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

const CHART_NAME = '实时频谱图';
const FREQ_TICKS = ['0', '500', '1k', '1.5k', '2k', '2.5k', '3k', '3.5k', '4k'];
const LEVEL_TICKS = ['0', '20', '40', '60', '80', '100'];

function spectrum(peakDb = -20): number[] {
  const bins = new Array<number>(1025).fill(-80);
  bins[7] = peakDb;
  bins[40] = peakDb - 10;
  return bins;
}

interface PanelProps {
  readonly spectrumDb: readonly number[];
  readonly spectrumPeakDb: readonly number[];
  readonly hz: number | null;
}

function Panel({ spectrumDb, spectrumPeakDb, hz }: PanelProps): ReactNode {
  return (
    <SpectrumPanel
      spectrumDb={spectrumDb}
      spectrumPeakDb={spectrumPeakDb}
      sampleRate={48000}
      fftSize={2048}
      hz={hz}
    />
  );
}

function DarkToggle(): ReactNode {
  const { setMode } = useTheme();
  return (
    <button type="button" onClick={() => setMode('dark')}>
      切换到深色
    </button>
  );
}

describe('SpectrumPanel', () => {
  it('renders ERB frequency ticks, dB ticks, both curves and the pitch marker', () => {
    renderPage(
      <Panel spectrumDb={spectrum()} spectrumPeakDb={spectrum(-10)} hz={175} />,
    );
    const chart = screen.getByRole('img', { name: CHART_NAME });
    expect(chart.querySelector('[data-slot="spectrum-plot"]')).toHaveAttribute(
      'fill',
      SPECTRUM_PALETTE.light.plot,
    );
    expect(
      Array.from(
        chart.querySelectorAll('[data-slot="spectrum-freq-tick"]'),
        (node) => node.textContent,
      ),
    ).toEqual(FREQ_TICKS);
    expect(
      Array.from(
        chart.querySelectorAll('[data-slot="spectrum-level-tick"]'),
        (node) => node.textContent,
      ),
    ).toEqual(LEVEL_TICKS);
    const area = chart.querySelector('[data-slot="spectrum-envelope"]');
    expect(area).toHaveAttribute('fill', SPECTRUM_PALETTE.light.area);
    expect(area?.getAttribute('d')).toMatch(/^M\d/);
    expect(
      chart.querySelector('[data-slot="spectrum-envelope-line"]'),
    ).toHaveAttribute('stroke', SPECTRUM_PALETTE.light.envelope);
    const current = chart.querySelector('[data-slot="spectrum-current"]');
    expect(current).toHaveAttribute('stroke', SPECTRUM_PALETTE.light.line);
    expect(current?.getAttribute('points')?.split(' ')).toHaveLength(170);
    const marker = chart.querySelector('[data-slot="spectrum-marker"]');
    expect(marker).not.toBeNull();
    expect(Number(marker?.getAttribute('cx'))).toBeCloseTo(
      52 + spectrumFrequencyRatio(175) * 900,
      1,
    );
    expect(Number(marker?.getAttribute('cy'))).toBeGreaterThan(14);
    expect(Number(marker?.getAttribute('cy'))).toBeLessThan(386);
    expect(within(chart).getByText('175 Hz')).toBeInTheDocument();
    expect(chart.querySelector('desc')?.textContent).toContain(
      '当前基频标记 175 Hz',
    );
  });

  it('draws the marker only for a valid pitch and keeps it anchored to the envelope', () => {
    const view = renderPage(
      <Panel
        spectrumDb={spectrum()}
        spectrumPeakDb={spectrum(-10)}
        hz={null}
      />,
    );
    const chart = screen.getByRole('img', { name: CHART_NAME });
    expect(chart.querySelector('[data-slot="spectrum-marker"]')).toBeNull();
    expect(chart.querySelector('desc')?.textContent).not.toContain(
      '当前基频标记',
    );

    view.rerender(
      <ThemeProvider>
        <Panel
          spectrumDb={spectrum()}
          spectrumPeakDb={spectrum(-10)}
          hz={220}
        />
      </ThemeProvider>,
    );
    expect(within(chart).getByText('220 Hz')).toBeInTheDocument();
    const before = chart.querySelector('[data-slot="spectrum-marker"]');
    expect(before).not.toBeNull();

    view.rerender(
      <ThemeProvider>
        <Panel spectrumDb={spectrum()} spectrumPeakDb={spectrum(-10)} hz={0} />
      </ThemeProvider>,
    );
    expect(chart.querySelector('[data-slot="spectrum-marker"]')).toBeNull();
  });

  it('shows the waiting state inside the chart before audio arrives', () => {
    const view = renderPage(
      <SpectrumPanel
        spectrumDb={[]}
        spectrumPeakDb={[]}
        sampleRate={48000}
        fftSize={4096}
        hz={null}
      />,
    );
    const chart = screen.getByRole('img', { name: CHART_NAME });
    expect(within(chart).getByText('等待音频输入…')).toBeInTheDocument();
    expect(chart.querySelector('desc')?.textContent).toContain(
      '等待音频输入。',
    );
    expect(
      chart.querySelectorAll(
        '[data-slot="spectrum-envelope"], [data-slot="spectrum-current"]',
      ),
    ).toHaveLength(0);
    expect(chart.querySelector('[data-slot="spectrum-marker"]')).toBeNull();
    expect(
      chart.querySelectorAll('[data-slot="spectrum-freq-tick"]'),
    ).toHaveLength(FREQ_TICKS.length);
    view.unmount();
  });

  it('updates the curves and marker label when the next frame arrives', () => {
    const view = renderPage(
      <Panel spectrumDb={spectrum()} spectrumPeakDb={spectrum(-10)} hz={175} />,
    );
    const chart = screen.getByRole('img', { name: CHART_NAME });
    const firstPoints = chart
      .querySelector('[data-slot="spectrum-current"]')
      ?.getAttribute('points');
    view.rerender(
      <ThemeProvider>
        <Panel
          spectrumDb={spectrum(-40)}
          spectrumPeakDb={spectrum(-30)}
          hz={220}
        />
      </ThemeProvider>,
    );
    expect(
      chart
        .querySelector('[data-slot="spectrum-current"]')
        ?.getAttribute('points'),
    ).not.toBe(firstPoints);
    expect(within(chart).getByText('220 Hz')).toBeInTheDocument();
  });

  it('switches the plot, curves and marker palette with the theme', () => {
    renderPage(
      <>
        <Panel
          spectrumDb={spectrum()}
          spectrumPeakDb={spectrum(-10)}
          hz={175}
        />
        <DarkToggle />
      </>,
    );
    const chart = screen.getByRole('img', { name: CHART_NAME });
    const plot = chart.querySelector('[data-slot="spectrum-plot"]');
    expect(plot).toHaveAttribute('fill', SPECTRUM_PALETTE.light.plot);
    fireEvent.click(screen.getByRole('button', { name: '切换到深色' }));
    expect(plot).toHaveAttribute('fill', SPECTRUM_PALETTE.dark.plot);
    expect(
      chart.querySelector('[data-slot="spectrum-envelope"]'),
    ).toHaveAttribute('fill', SPECTRUM_PALETTE.dark.area);
    expect(
      chart.querySelector('[data-slot="spectrum-envelope-line"]'),
    ).toHaveAttribute('stroke', SPECTRUM_PALETTE.dark.envelope);
    expect(
      chart.querySelector('[data-slot="spectrum-current"]'),
    ).toHaveAttribute('stroke', SPECTRUM_PALETTE.dark.line);
    const marker = chart.querySelector('[data-slot="spectrum-marker"]');
    expect(marker).toHaveAttribute('fill', SPECTRUM_PALETTE.dark.marker);
    expect(marker).toHaveAttribute('stroke', SPECTRUM_PALETTE.dark.markerRing);
  });
});
