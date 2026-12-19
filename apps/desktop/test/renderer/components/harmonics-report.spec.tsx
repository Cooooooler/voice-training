import {
  buildHarmonicsSpec,
  formatSignedDb,
  HarmonicsReport,
  type HarmonicsPalette,
} from '@/components/HarmonicsReport';
import { catColor, ThemeProvider, useTheme } from '@/theme';
import type { G2Spec } from '@antv/g2';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { HarmonicsSummary } from '@vt/core';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

const CHART_NAME = 'H1 到 H5 谐波电平柱状图';
const QUADRANT_NAME = '发声象限参考图';
const EMPTY_HINT = '没有检测到稳定的浊音谐波（需要持续发声的片段）。';
const BAR_CATS = ['size', 'pitch', 'carry', 'relax', 'artic'] as const;
const TOKEN: HarmonicsPalette = {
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

interface HarmonicBarDatum {
  label: string;
  value: number | null;
  color: string;
  height: number;
  valueText: string;
  valueY: number;
  categoryY: number;
}

interface HarmonicsMark {
  type?: string;
  data?: HarmonicBarDatum[];
  encode?: Record<string, unknown>;
  scale?: Record<string, { type?: string }>;
  style?: Record<string, unknown>;
  tooltip?: {
    title?: { field?: string };
    items?: { field?: string; name?: string }[];
  };
}

interface HarmonicsView {
  type?: string;
  theme?: { type?: string };
  legend?: unknown;
  axis?: unknown;
  scale?: {
    x?: { type?: string; domain?: string[] };
    y?: { type?: string; domain?: number[] };
  };
  children?: HarmonicsMark[];
}

function viewOf(spec: G2Spec): HarmonicsView {
  return spec as unknown as HarmonicsView;
}

function hexToRgba(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},1)`;
}

function summary(overrides: Partial<HarmonicsSummary> = {}): HarmonicsSummary {
  return {
    count: 3,
    harmonicsDb: [-14.3, -17.8, -22.5, -30.1, -34.6],
    h1h2: 0.2,
    h1h5: 6.9,
    tilt: -3.5,
    balance: -5.3,
    quadrant: { quality: 'pressed', brightness: 'bright', label: '紧致且明亮' },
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

afterEach(() => {
  localStorage.clear();
});

describe('HarmonicsReport', () => {
  it('formatSignedDb 处理正负值与空值', () => {
    expect(formatSignedDb(null)).toBe('—');
    expect(formatSignedDb(0)).toBe('0.0 dB');
    expect(formatSignedDb(2.34)).toBe('+2.3 dB');
    expect(formatSignedDb(-5.3)).toBe('-5.3 dB');
    expect(formatSignedDb(-3.5, 'dB/oct')).toBe('-3.5 dB/oct');
  });

  it('buildHarmonicsSpec 按类别着色并沿用非零基线归一化', () => {
    const spec = viewOf(buildHarmonicsSpec(summary(), 'light', TOKEN));
    expect(spec.type).toBe('view');
    expect(spec.theme?.type).toBe('classic');
    expect(spec.legend).toBe(false);
    expect(spec.axis).toEqual({ x: false, y: false });
    expect(spec.scale?.x).toMatchObject({
      type: 'band',
      domain: ['H1', 'H2', 'H3', 'H4', 'H5'],
    });
    expect(spec.scale?.y).toMatchObject({
      type: 'linear',
      domain: [-20, 150],
    });
    expect(spec.children).toHaveLength(3);
    const [bars, valueLabels, categoryLabels] = spec.children ?? [];
    expect(bars.type).toBe('interval');
    expect(bars.data?.map((bar) => bar.label)).toEqual([
      'H1',
      'H2',
      'H3',
      'H4',
      'H5',
    ]);
    expect(bars.data?.map((bar) => bar.color)).toEqual(
      BAR_CATS.map((cat) => catColor(cat, 'light')),
    );
    expect(bars.data?.map((bar) => bar.height)).toEqual([128, 109, 84, 42, 18]);
    expect(bars.data?.map((bar) => bar.valueText)).toEqual([
      '-14.3',
      '-17.8',
      '-22.5',
      '-30.1',
      '-34.6',
    ]);
    expect(bars.encode).toEqual({ x: 'label', y: 'height', color: 'color' });
    expect(bars.scale?.color?.type).toBe('identity');
    expect(bars.style).toMatchObject({
      fillOpacity: 1,
      maxWidth: 44,
      radiusTopLeft: TOKEN.borderRadiusLG,
      radiusTopRight: TOKEN.borderRadiusLG,
    });
    expect(bars.tooltip?.title).toEqual({ field: 'label' });
    expect(bars.tooltip?.items).toEqual([
      { field: 'value', name: '电平 (dB)' },
    ]);

    expect(valueLabels.type).toBe('text');
    expect(valueLabels.encode).toEqual({
      x: 'label',
      y: 'valueY',
      text: 'valueText',
    });
    expect(valueLabels.data?.map((bar) => bar.valueText)).toEqual([
      '-14.3',
      '-17.8',
      '-22.5',
      '-30.1',
      '-34.6',
    ]);
    expect(valueLabels.style).toMatchObject({
      fontSize: TOKEN.fontSizeSM,
      fill: TOKEN.colorTextSecondary,
    });
    expect(categoryLabels.type).toBe('text');
    expect(categoryLabels.encode).toEqual({
      x: 'label',
      y: 'categoryY',
      text: 'label',
    });
    expect(categoryLabels.data?.map((bar) => bar.label)).toEqual([
      'H1',
      'H2',
      'H3',
      'H4',
      'H5',
    ]);
    expect(categoryLabels.style).toMatchObject({
      fontSize: TOKEN.fontSize,
      fontWeight: 600,
      fill: TOKEN.colorText,
    });

    const darkSpec = viewOf(buildHarmonicsSpec(summary(), 'dark', TOKEN));
    expect(darkSpec.theme?.type).toBe('classicDark');
    expect(darkSpec.children?.[0].data?.map((bar) => bar.color)).toEqual(
      BAR_CATS.map((cat) => catColor(cat, 'dark')),
    );
  });

  it('buildHarmonicsSpec 跳过空值柱且在跨度很小时仍有可见柱高', () => {
    const single = viewOf(
      buildHarmonicsSpec(
        summary({ harmonicsDb: [-10, null, null, null, null] }),
        'light',
        TOKEN,
      ),
    );
    expect(single.children?.[0].data).toHaveLength(1);
    expect(single.children?.[0].data?.[0]).toMatchObject({
      label: 'H1',
      value: -10,
      height: 18,
      valueText: '-10.0',
    });
    expect(single.children?.[1].data?.map((bar) => bar.valueText)).toEqual([
      '-10.0',
      '—',
      '—',
      '—',
      '—',
    ]);
    expect(single.children?.[1].data?.map((bar) => bar.height)).toEqual([
      18, 0, 0, 0, 0,
    ]);

    const close = viewOf(
      buildHarmonicsSpec(
        summary({ harmonicsDb: [-10, -10.2, null, null, null] }),
        'light',
        TOKEN,
      ),
    );
    const closeBars = close.children?.[0].data ?? [];
    expect(closeBars.map((bar) => bar.label)).toEqual(['H1', 'H2']);
    expect(closeBars.map((bar) => bar.height)).toEqual([40, 18]);
  });

  it('没有 summary 或没有任何谐波数据时显示提示且不建图', () => {
    const { unmount } = renderPage(<HarmonicsReport summary={null} />);
    expect(screen.getByText(EMPTY_HINT)).toBeInTheDocument();
    expect(
      screen.queryByRole('figure', { name: CHART_NAME }),
    ).not.toBeInTheDocument();
    unmount();

    renderPage(
      <HarmonicsReport
        summary={summary({
          harmonicsDb: [null, null, null, null, null],
          quadrant: null,
        })}
      />,
    );
    expect(screen.getByText(EMPTY_HINT)).toBeInTheDocument();
    expect(
      screen.queryByRole('figure', { name: CHART_NAME }),
    ).not.toBeInTheDocument();
  });

  it('完整 summary 渲染 G2 柱图、四项摘要与象限点', async () => {
    const { container } = renderPage(<HarmonicsReport summary={summary()} />);
    const host = screen.getByRole('figure', { name: CHART_NAME });
    expect(host).toHaveStyle({ height: '196px' });
    expect(await screen.findByText('-14.3')).toBeInTheDocument();
    await waitFor(() => {
      expect(host.querySelectorAll('g.element[data-wrapgroup]')).toHaveLength(
        5,
      );
    });
    for (const label of ['H1', 'H2', 'H3', 'H4', 'H5']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    for (const value of ['-14.3', '-17.8', '-22.5', '-30.1', '-34.6']) {
      expect(screen.getByText(value)).toBeInTheDocument();
    }
    const fills = Array.from(
      host.querySelectorAll('g.element[data-wrapgroup]'),
    ).map((node) => node.querySelector('path')?.getAttribute('stroke'));
    expect(fills).toEqual(
      BAR_CATS.map((cat) => hexToRgba(catColor(cat, 'light'))),
    );

    for (const text of [
      '气声 / 压声',
      'H1–H2 表示更紧绷的发声模式',
      'H1 与 H2 的差距越大通常气声越重；差距越小则声音越紧绷。',
      '+0.2 dB',
      '更暗 / 更亮',
      'H1–H5 与高频谐波强弱',
      '衰减速率越快，听感通常越暗沉；高频谐波越强，听感通常越明亮。',
      '+6.9 dB',
      '频谱倾斜',
      'H1–H5 频段的谱线倾斜度',
      '负斜率越陡，高次谐波衰减越快；斜率越平缓，高次谐波保留越强。',
      '-3.5 dB/oct',
      '低频 / 高频平衡',
      '以 1 kHz 为分界的谱能量比',
      '10·log10(1 kHz 以下能量 / 1 kHz 以上能量)；负值表示高频能量更强。',
      '-5.3 dB',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.queryByText('—')).not.toBeInTheDocument();

    expect(screen.getByText('紧致且明亮')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: QUADRANT_NAME }),
    ).toBeInTheDocument();
    const circles = container.querySelectorAll('circle');
    expect(circles).toHaveLength(2);
    expect(circles[0]).toHaveAttribute('r', '14');
    expect(circles[1]).toHaveAttribute('r', '7');
    expect(Number(circles[1].getAttribute('cx'))).toBeCloseTo(202.6, 2);
    expect(Number(circles[1].getAttribute('cy'))).toBeCloseTo(41.52, 2);
  });

  it('部分谐波缺失时画占位柱，没有斜率时不画象限点', async () => {
    const { container } = renderPage(
      <HarmonicsReport
        summary={summary({
          harmonicsDb: [-10, null, null, null, null],
          h1h2: 0.2,
          h1h5: null,
          tilt: null,
          balance: null,
          quadrant: {
            quality: 'pressed',
            brightness: 'bright',
            label: '紧致且明亮',
          },
        })}
      />,
    );
    const host = screen.getByRole('figure', { name: CHART_NAME });
    expect(await screen.findByText('-10.0')).toBeInTheDocument();
    await waitFor(() => {
      expect(host.querySelectorAll('g.element[data-wrapgroup]')).toHaveLength(
        1,
      );
    });
    for (const label of ['H1', 'H2', 'H3', 'H4', 'H5']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getAllByText('—')).toHaveLength(7);
    expect(screen.getByText('紧致且明亮')).toBeInTheDocument();
    expect(container.querySelectorAll('circle')).toHaveLength(0);
  });

  it('没有象限结果时显示占位标签', async () => {
    const { container } = renderPage(
      <HarmonicsReport
        summary={summary({
          harmonicsDb: [-10, null, null, null, null],
          h1h2: null,
          tilt: null,
          quadrant: null,
        })}
      />,
    );
    expect(await screen.findByText('-10.0')).toBeInTheDocument();
    const quadrant = screen.getByRole('img', { name: QUADRANT_NAME });
    expect(screen.queryByText('紧致且明亮')).not.toBeInTheDocument();
    const quadrantBlock = quadrant.parentElement as HTMLElement;
    expect(within(quadrantBlock).getByText('—')).toBeInTheDocument();
    expect(container.querySelectorAll('circle')).toHaveLength(0);
  });

  it('soft 象限的参考点落在象限图下方', async () => {
    const { container } = renderPage(
      <HarmonicsReport
        summary={summary({
          quadrant: {
            quality: 'soft',
            brightness: 'dark',
            label: '柔和且偏暗',
          },
          tilt: -8,
        })}
      />,
    );
    expect(await screen.findByText('-14.3')).toBeInTheDocument();
    expect(screen.getByText('柔和且偏暗')).toBeInTheDocument();
    const circles = container.querySelectorAll('circle');
    expect(circles).toHaveLength(2);
    expect(Number(circles[1].getAttribute('cx'))).toBeCloseTo(74.8, 2);
    expect(Number(circles[1].getAttribute('cy'))).toBeCloseTo(158.48, 2);
  });

  it('summary 数据变化时按新数值重建柱图', async () => {
    const { rerender } = renderPage(<HarmonicsReport summary={summary()} />);
    expect(await screen.findByText('-14.3')).toBeInTheDocument();
    rerender(
      <ThemeProvider>
        <HarmonicsReport
          summary={summary({ harmonicsDb: [-9.1, -20, null, null, null] })}
        />
      </ThemeProvider>,
    );
    expect(await screen.findByText('-9.1')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('-14.3')).not.toBeInTheDocument();
    });
    expect(screen.getAllByText('—')).toHaveLength(3);
  });

  it('明暗主题切换时重建柱图并改用深色分类色', async () => {
    renderPage(
      <>
        <HarmonicsReport summary={summary()} />
        <DarkToggle />
      </>,
    );
    const host = screen.getByRole('figure', { name: CHART_NAME });
    const lightFill = hexToRgba(catColor('size', 'light'));
    const darkFill = hexToRgba(catColor('size', 'dark'));
    expect(lightFill).not.toBe(darkFill);
    await waitFor(() => {
      expect(
        host
          .querySelector('g.element[data-wrapgroup] path')
          ?.getAttribute('stroke'),
      ).toBe(lightFill);
    });
    fireEvent.click(screen.getByRole('button', { name: '切换到深色' }));
    await waitFor(() => {
      expect(
        host
          .querySelector('g.element[data-wrapgroup] path')
          ?.getAttribute('stroke'),
      ).toBe(darkFill);
    });
    expect(await screen.findByText('-14.3')).toBeInTheDocument();
  });
});
