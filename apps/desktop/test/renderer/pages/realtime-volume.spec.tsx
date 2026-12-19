import { ROUGH_STYLE } from '@/components/charts/rough';
import {
  VOLUME_CHART_MAX_DB,
  VOLUME_CHART_MIN_DB,
  VOLUME_HISTORY_POINTS,
} from '@/lib/realtime-analysis';
import { VolumePanel } from '@/pages/realtime/VolumePanel';
import {
  buildVolumeSpec,
  VOLUME_EMPTY_TEXT,
  type VolumeChartToken,
} from '@/pages/realtime/volume-spec';
import { ThemeProvider, useTheme, VOLUME_PALETTE } from '@/theme';
import type { G2Spec } from '@antv/g2';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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
const LEVEL_TICKS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const TOKEN: VolumeChartToken = {
  fontFamily: 'Test Sans',
  colorText: 'rgb(10, 10, 10)',
  colorTextSecondary: 'rgb(90, 90, 90)',
  colorTextTertiary: 'rgb(140, 140, 140)',
  colorBorder: 'rgb(200, 200, 200)',
  colorBorderSecondary: 'rgb(220, 220, 220)',
  fontSize: 14,
  fontSizeSM: 12,
  borderRadiusLG: 14,
};

interface VolumeDatum {
  index: number;
  level: number;
  segment?: number;
  text?: string;
}

interface VolumeMark {
  type?: string;
  animate?: boolean;
  data?: VolumeDatum[];
  encode?: Record<string, unknown>;
  style?: Record<string, unknown>;
}

interface VolumeView {
  type?: string;
  theme?: { type?: string };
  margin?: number;
  style?: Record<string, unknown>;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  legend?: unknown;
  tooltip?: unknown;
  axis?: {
    x?: unknown;
    y?: {
      tickMethod?: () => number[];
      labelFormatter?: (value: number) => string;
      [key: string]: unknown;
    };
  };
  scale?: {
    x?: { domain?: number[] };
    y?: { domain?: number[] };
  };
  children?: VolumeMark[];
}

function viewOf(spec: G2Spec): VolumeView {
  return spec as unknown as VolumeView;
}

function markOf(spec: G2Spec, type: string): VolumeMark {
  const mark = viewOf(spec).children?.find((child) => child.type === type);
  if (!mark) throw new Error('missing mark: ' + type);
  return mark;
}

function hexToRgba(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},1)`;
}

function descriptionOf(chart: HTMLElement): string {
  const id = chart.getAttribute('aria-describedby');
  return id === null ? '' : (document.getElementById(id)?.textContent ?? '');
}

function DarkToggle(): ReactNode {
  const { setMode } = useTheme();
  return (
    <button type="button" onClick={() => setMode('dark')}>
      切换到深色
    </button>
  );
}

describe('buildVolumeSpec', () => {
  it('builds a 10-100 dB G2 view split by silence', () => {
    const spec = buildVolumeSpec(
      [-55, -40, null, -33, -20, null, -10, Number.NaN],
      'light',
      TOKEN,
    );
    const view = viewOf(spec);
    expect(view.type).toBe('view');
    expect(view.theme?.type).toBe('classic');
    expect(view.legend).toBe(false);
    expect(view.tooltip).toBe(false);
    expect(view.margin).toBe(0);
    expect(view.paddingLeft).toBe(78);
    expect(view.axis?.x).toBe(false);
    expect(view.axis?.y?.tickMethod?.()).toEqual(LEVEL_TICKS);
    expect(view.axis?.y?.labelFormatter?.(10)).toBe('10 dB');
    expect(view.axis?.y?.labelFormatter?.(100)).toBe('100 dB');
    expect(view.scale?.x?.domain).toEqual([0, VOLUME_HISTORY_POINTS - 1]);
    expect(view.scale?.y?.domain).toEqual([
      VOLUME_CHART_MIN_DB,
      VOLUME_CHART_MAX_DB,
    ]);
    expect(view.style).toMatchObject({
      viewFill: VOLUME_PALETTE.light.plot,
      viewRadius: TOKEN.borderRadiusLG,
    });
    const line = markOf(spec, 'line');
    expect(line.animate).toBe(false);
    expect(line.encode).toEqual({
      x: 'index',
      y: 'level',
      series: 'segment',
    });
    expect(line.data?.map((d) => [d.index, d.level, d.segment])).toEqual([
      [0, 45, 0],
      [1, 60, 0],
      [3, 67, 1],
      [4, 80, 1],
    ]);
    expect(line.style).toMatchObject({
      stroke: VOLUME_PALETTE.light.line,
      lineWidth: 4,
      lineCap: 'round',
      lineJoin: 'round',
    });
    expect(markOf(spec, 'point').data).toEqual([{ index: 6, level: 90 }]);
    expect(markOf(spec, 'text').data).toEqual([]);
    // 实时图与静态图共用同一套手绘参数；line/point 都用固定 seed，避免逐帧抖动
    expect(line.style).toMatchObject({
      fillStyle: ROUGH_STYLE.fillStyle,
      seed: ROUGH_STYLE.seed,
    });
    expect(markOf(spec, 'point').style).toMatchObject({
      roughness: line.style?.roughness,
      seed: ROUGH_STYLE.seed,
    });
  });

  it('clamps outliers to the axis and keeps only the latest window', () => {
    const outliers = buildVolumeSpec([null, -120, null, 5], 'light', TOKEN);
    expect(markOf(outliers, 'line').data).toEqual([]);
    expect(markOf(outliers, 'point').data).toEqual([
      { index: 1, level: VOLUME_CHART_MIN_DB },
      { index: 3, level: VOLUME_CHART_MAX_DB },
    ]);

    const history = Array.from(
      { length: VOLUME_HISTORY_POINTS + 7 },
      (_, index) => -20 - (index % 3),
    );
    const full = markOf(buildVolumeSpec(history, 'light', TOKEN), 'line');
    const data = full.data ?? [];
    expect(data).toHaveLength(VOLUME_HISTORY_POINTS);
    expect(data[0]).toMatchObject({ index: 0, level: 79, segment: 0 });
    expect(data.at(-1)).toMatchObject({
      index: VOLUME_HISTORY_POINTS - 1,
      level: 78,
    });
  });

  it('shows waiting text without readings and follows the theme palette', () => {
    const emptySpec = buildVolumeSpec([null, Number.NaN], 'light', TOKEN);
    expect(markOf(emptySpec, 'line').data).toEqual([]);
    expect(markOf(emptySpec, 'point').data).toEqual([]);
    expect(markOf(emptySpec, 'text').data).toEqual([
      {
        index: (VOLUME_HISTORY_POINTS - 1) / 2,
        level: (VOLUME_CHART_MIN_DB + VOLUME_CHART_MAX_DB) / 2,
        text: VOLUME_EMPTY_TEXT,
      },
    ]);

    const light = viewOf(buildVolumeSpec([-20, -25], 'light', TOKEN));
    const darkSpec = buildVolumeSpec([-20, -25], 'dark', TOKEN);
    const dark = viewOf(darkSpec);
    expect(light.theme?.type).toBe('classic');
    expect(dark.theme?.type).toBe('classicDark');
    expect(light.style?.viewFill).toBe(VOLUME_PALETTE.light.plot);
    expect(dark.style?.viewFill).toBe(VOLUME_PALETTE.dark.plot);
    expect(markOf(darkSpec, 'line').style?.stroke).toBe(
      VOLUME_PALETTE.dark.line,
    );
  });
});

describe('VolumePanel', () => {
  it('renders metrics and an AntV G2 trace over a 10-100 dB axis', async () => {
    renderPage(
      <VolumePanel rmsDb={-18.24} peakDb={-6.41} volumeHistory={HISTORY} />,
    );
    expect(screen.getByText('-18.2 dBFS')).toBeInTheDocument();
    expect(screen.getByText('-6.4 dBFS')).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    expect(chart).toHaveStyle({ aspectRatio: '960 / 420' });
    expect(descriptionOf(chart)).toContain('当前相对音量 84 dB。');
    expect(descriptionOf(chart)).toContain('纵轴 10 至 100 dB');
    expect(descriptionOf(chart)).toContain('最近约 10 秒的 RMS 音量轨迹');
    await waitFor(() => {
      expect(chart.querySelector('svg')).not.toBeNull();
    });
    for (const tick of TICKS) {
      expect(await within(chart).findByText(tick)).toBeInTheDocument();
    }
    expect(within(chart).queryByText('level')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(chart.querySelectorAll('g.element[data-wrapgroup]')).toHaveLength(
        2,
      );
    });
    expect(
      within(chart).queryByText(VOLUME_EMPTY_TEXT),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/相对刻度（RMS dBFS/)).toBeInTheDocument();
    expect(screen.getByText(/非校准声压级/)).toBeInTheDocument();
    expect(screen.getByText(/保持舒适音量/)).toBeInTheDocument();
  });

  it('keeps isolated readings as points and clamps outliers to the axis', async () => {
    renderPage(
      <VolumePanel
        rmsDb={null}
        peakDb={null}
        volumeHistory={[null, -120, null, 5]}
      />,
    );
    expect(screen.getAllByText('—')).toHaveLength(2);
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    expect(descriptionOf(chart)).toContain('当前相对音量 100 dB。');
    await waitFor(() => {
      expect(chart.querySelectorAll('g.element[data-wrapgroup]')).toHaveLength(
        2,
      );
    });
    expect(chart.querySelectorAll('g.element[data-wrapgroup]')).toHaveLength(2);
  });

  it('shows the waiting state when no usable readings exist', async () => {
    renderPage(<VolumePanel rmsDb={null} peakDb={null} volumeHistory={[]} />);
    expect(screen.getAllByText('—')).toHaveLength(2);
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    expect(descriptionOf(chart)).toContain('等待音频输入。');
    expect(
      await within(chart).findByText(VOLUME_EMPTY_TEXT),
    ).toBeInTheDocument();
    expect(chart.querySelectorAll('g.element[data-wrapgroup]')).toHaveLength(0);
  });

  it('treats a non-finite latest reading as unavailable', async () => {
    renderPage(
      <VolumePanel
        rmsDb={null}
        peakDb={null}
        volumeHistory={[-55, Number.NaN]}
      />,
    );
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    expect(descriptionOf(chart)).toContain('等待音频输入。');
    await waitFor(() => {
      expect(chart.querySelectorAll('g.element[data-wrapgroup]')).toHaveLength(
        1,
      );
    });
  });

  it('updates the same chart when new readings arrive', async () => {
    const { rerender } = renderPage(
      <VolumePanel rmsDb={null} peakDb={null} volumeHistory={[]} />,
    );
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    expect(
      await within(chart).findByText(VOLUME_EMPTY_TEXT),
    ).toBeInTheDocument();
    rerender(
      <ThemeProvider>
        <VolumePanel rmsDb={-20} peakDb={-10} volumeHistory={[-20, -25]} />
      </ThemeProvider>,
    );
    await waitFor(() => {
      expect(chart.querySelector('g.element[data-wrapgroup]')).not.toBeNull();
    });
    expect(
      within(chart).queryByText(VOLUME_EMPTY_TEXT),
    ).not.toBeInTheDocument();
    const before = chart
      .querySelector('g.element[data-wrapgroup] path')
      ?.getAttribute('d');
    rerender(
      <ThemeProvider>
        <VolumePanel
          rmsDb={-40}
          peakDb={-30}
          volumeHistory={[-20, -25, -40, -30, -15]}
        />
      </ThemeProvider>,
    );
    expect(descriptionOf(chart)).toContain('当前相对音量 85 dB。');
    await waitFor(() => {
      expect(
        chart
          .querySelector('g.element[data-wrapgroup] path')
          ?.getAttribute('d'),
      ).not.toBe(before);
    });
  });

  it('switches the G2 palette with the theme', async () => {
    renderPage(
      <>
        <VolumePanel rmsDb={-20} peakDb={-10} volumeHistory={[-20, -25]} />
        <DarkToggle />
      </>,
    );
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    const lightStroke = hexToRgba(VOLUME_PALETTE.light.line);
    const darkStroke = hexToRgba(VOLUME_PALETTE.dark.line);
    await waitFor(() => {
      expect(
        chart
          .querySelector('g.element[data-wrapgroup]')
          ?.getAttribute('stroke'),
      ).toBe(lightStroke);
    });
    fireEvent.click(screen.getByRole('button', { name: '切换到深色' }));
    await waitFor(() => {
      expect(
        chart
          .querySelector('g.element[data-wrapgroup]')
          ?.getAttribute('stroke'),
      ).toBe(darkStroke);
    });
    const label = await within(chart).findByText('100 dB');
    expect(label.parentElement?.getAttribute('transform')).toBeNull();
    expect(descriptionOf(chart)).toContain('当前相对音量 75 dB。');
  });
});
