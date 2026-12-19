import { HarmonicsPanel } from '@/pages/realtime/HarmonicsPanel';
import { ThemeProvider } from '@/theme';
import { renderPage } from '@test/support/utils';
import { screen } from '@testing-library/react';
import type { HarmonicsSummary } from '@vt/core';
import { describe, expect, it } from 'vitest';

const CHART_NAME = '实时谐波与发声象限图';

function summary(overrides: Partial<HarmonicsSummary> = {}): HarmonicsSummary {
  return {
    count: 1,
    harmonicsDb: [-12.5, -24.1, -30.2, -42, -50.5],
    h1h2: 11.6,
    h1h5: 38,
    tilt: -8.7,
    balance: -11.6,
    quadrant: { quality: 'soft', brightness: 'bright', label: '轻柔且明亮' },
    ...overrides,
  };
}

describe('HarmonicsPanel chart', () => {
  it('orders the y-axis ticks 20 to 80 from bottom to top', () => {
    renderPage(<HarmonicsPanel summary={summary()} />);
    const chart = screen.getByRole('img', { name: CHART_NAME });
    const ticks = Array.from(
      chart.querySelectorAll('[data-slot="harmonics-tick"]'),
    );
    expect(ticks.map((tick) => tick.textContent)).toEqual([
      '20',
      '40',
      '60',
      '80',
    ]);
    const tickY = ticks.map((tick) => Number(tick.getAttribute('y')));
    expect(tickY[0]).toBeGreaterThan(tickY[1]);
    expect(tickY[1]).toBeGreaterThan(tickY[2]);
    expect(tickY[2]).toBeGreaterThan(tickY[3]);
  });

  it('applies eased transitions to bars, badges, curve, dot and banner', () => {
    const { container } = renderPage(<HarmonicsPanel summary={summary()} />);
    const chart = screen.getByRole('img', { name: CHART_NAME });
    const moving: readonly [string, string][] = [
      ['[data-slot="harmonic-bar"]', 'height 300ms'],
      ['[data-slot="harmonic-badge"]', 'transform 300ms'],
      ['[data-slot="harmonics-curve"]', 'd 300ms'],
      ['[data-slot="quadrant-dot"]', 'cx 300ms'],
    ];
    for (const [selector, expected] of moving) {
      const node = chart.querySelector(selector) as SVGElement;
      expect(node.style.transition).toContain(expected);
      expect(node.style.transition).toContain('cubic-bezier(0.16, 1, 0.3, 1)');
    }
    const banner = container.querySelector('[data-slot="harmonics-banner"]');
    expect(banner).not.toBeNull();
    expect(banner?.getAttribute('style')).toContain('background-color 150ms');
  });

  it('updates the displayed values when the next detection summary arrives', () => {
    const view = renderPage(<HarmonicsPanel summary={summary()} />);
    const badgeValues = (): (string | null)[] =>
      Array.from(
        screen
          .getByRole('img', { name: CHART_NAME })
          .querySelectorAll('[data-slot="harmonic-value"]'),
        (node) => node.textContent,
      );
    expect(badgeValues()).toEqual(['78', '66', '60', '48', '40']);
    view.rerender(
      <ThemeProvider>
        <HarmonicsPanel
          summary={summary({
            harmonicsDb: [-20, -30, -40, -50, -60],
            h1h2: 10,
            h1h5: 40,
            quadrant: {
              quality: 'soft',
              brightness: 'dark',
              label: '轻柔且深色',
            },
          })}
        />
      </ThemeProvider>,
    );
    expect(badgeValues()).toEqual(['70', '60', '50', '40', '30']);
    expect(screen.getByText('H1-H2: +10.0 dB')).toBeInTheDocument();
    expect(screen.getByText('更轻柔、更深色')).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: CHART_NAME });
    const bar = chart.querySelector('[data-slot="harmonic-bar"]');
    expect(bar?.getAttribute('style')).toContain('300ms');
  });
});
