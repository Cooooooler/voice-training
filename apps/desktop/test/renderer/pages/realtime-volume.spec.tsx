import { VolumePanel } from '@/pages/realtime/VolumePanel';
import { VOLUME_PALETTE, useTheme } from '@/theme';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

const HISTORY = [-55, -40, null, -33, -20, -16];
const TICKS = [
  '10 dB',
  '20 dB',
  '30 dB',
  '40 dB',
  '50 dB',
  '60 dB',
  '70 dB',
  '80 dB',
  '90 dB',
  '100 dB',
];

function DarkToggle(): ReactNode {
  const { setMode } = useTheme();
  return (
    <button type="button" onClick={() => setMode('dark')}>
      切换到深色
    </button>
  );
}

describe('VolumePanel', () => {
  it('renders metrics and the rolling volume trace over a 10-100 dB axis', () => {
    renderPage(
      <VolumePanel rmsDb={-18.24} peakDb={-6.41} volumeHistory={HISTORY} />,
    );
    expect(screen.getByText('-18.2 dBFS')).toBeInTheDocument();
    expect(screen.getByText('-6.4 dBFS')).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    expect(chart.querySelector('[data-slot="volume-plot"]')).toHaveAttribute(
      'fill',
      VOLUME_PALETTE.light.plot,
    );
    const ticks = chart.querySelectorAll('[data-slot="volume-tick"]');
    expect(Array.from(ticks, (node) => node.textContent)).toEqual(TICKS);
    expect(chart.querySelectorAll('[data-slot="volume-line"]')).toHaveLength(2);
    expect(chart.querySelectorAll('[data-slot="volume-point"]')).toHaveLength(
      0,
    );
    expect(screen.getByText(/相对刻度（RMS dBFS/)).toBeInTheDocument();
    expect(screen.getByText(/非校准声压级/)).toBeInTheDocument();
    expect(screen.getByText(/保持舒适音量/)).toBeInTheDocument();
    expect(chart.querySelector('desc')?.textContent).toContain('84 dB');
  });

  it('keeps isolated readings as points and clamps outliers to the axis', () => {
    renderPage(
      <VolumePanel
        rmsDb={null}
        peakDb={null}
        volumeHistory={[null, -120, null, 5]}
      />,
    );
    expect(screen.getAllByText('—')).toHaveLength(2);
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    const points = chart.querySelectorAll('[data-slot="volume-point"]');
    expect(points).toHaveLength(2);
    expect(points[0]).toHaveAttribute('cy', '402');
    expect(points[1]).toHaveAttribute('cy', '22');
    expect(chart.querySelectorAll('[data-slot="volume-line"]')).toHaveLength(0);
    expect(chart.querySelector('desc')?.textContent).toContain('100 dB');
  });

  it('draws one continuous trace for the latest 143 samples', () => {
    const history = Array.from(
      { length: 150 },
      (_, index) => -55 + (index % 3),
    );
    renderPage(
      <VolumePanel rmsDb={-53} peakDb={-50} volumeHistory={history} />,
    );
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    const lines = chart.querySelectorAll('[data-slot="volume-line"]');
    expect(lines).toHaveLength(1);
    const points = lines[0].getAttribute('points')?.split(' ') ?? [];
    expect(points).toHaveLength(143);
    expect(points[0]).toMatch(/^78\.0,/);
    expect(points[142]).toMatch(/^952\.0,/);
  });

  it('shows the waiting state when no usable readings exist', () => {
    renderPage(<VolumePanel rmsDb={null} peakDb={null} volumeHistory={[]} />);
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    expect(within(chart).getByText('等待音频输入…')).toBeInTheDocument();
    expect(chart.querySelector('desc')?.textContent).toContain(
      '等待音频输入。',
    );
    expect(chart.querySelectorAll('[data-slot="volume-line"]')).toHaveLength(0);
    expect(chart.querySelectorAll('[data-slot="volume-point"]')).toHaveLength(
      0,
    );
  });

  it('treats a non-finite latest reading as unavailable', () => {
    renderPage(
      <VolumePanel
        rmsDb={null}
        peakDb={null}
        volumeHistory={[-55, Number.NaN]}
      />,
    );
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    expect(chart.querySelectorAll('[data-slot="volume-point"]')).toHaveLength(
      1,
    );
    expect(chart.querySelector('desc')?.textContent).toContain(
      '等待音频输入。',
    );
  });

  it('switches the plot and trace palette with the theme', () => {
    renderPage(
      <>
        <VolumePanel rmsDb={-20} peakDb={-10} volumeHistory={[-20, -25]} />
        <DarkToggle />
      </>,
    );
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    const plot = chart.querySelector('[data-slot="volume-plot"]');
    const line = chart.querySelector('[data-slot="volume-line"]');
    expect(plot).toHaveAttribute('fill', VOLUME_PALETTE.light.plot);
    expect(line).toHaveAttribute('stroke', VOLUME_PALETTE.light.line);
    fireEvent.click(screen.getByRole('button', { name: '切换到深色' }));
    expect(plot).toHaveAttribute('fill', VOLUME_PALETTE.dark.plot);
    expect(line).toHaveAttribute('stroke', VOLUME_PALETTE.dark.line);
  });
});
