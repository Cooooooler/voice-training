import { HarmonicsReport, formatSignedDb } from '@/components/HarmonicsReport';
import { renderPage } from '@test/support/utils';
import { screen } from '@testing-library/react';
import type { HarmonicsSummary } from '@vt/core';
import { describe, expect, it } from 'vitest';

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

describe('HarmonicsReport', () => {
  it('formatSignedDb 处理正负值与空值', () => {
    expect(formatSignedDb(null)).toBe('—');
    expect(formatSignedDb(0)).toBe('0.0 dB');
    expect(formatSignedDb(2.34)).toBe('+2.3 dB');
    expect(formatSignedDb(-5.3)).toBe('-5.3 dB');
    expect(formatSignedDb(-3.5, 'dB/oct')).toBe('-3.5 dB/oct');
  });

  it('没有 summary 或没有任何谐波数据时显示提示', () => {
    const { unmount } = renderPage(<HarmonicsReport summary={null} />);
    expect(
      screen.getByText('没有检测到稳定的浊音谐波（需要持续发声的片段）。'),
    ).toBeInTheDocument();
    unmount();

    renderPage(
      <HarmonicsReport
        summary={summary({
          harmonicsDb: [null, null, null, null, null],
          quadrant: null,
        })}
      />,
    );
    expect(
      screen.getByText('没有检测到稳定的浊音谐波（需要持续发声的片段）。'),
    ).toBeInTheDocument();
  });

  it('完整 summary 渲染柱状图、四项摘要与象限点', () => {
    const { container } = renderPage(<HarmonicsReport summary={summary()} />);
    expect(
      screen.getByRole('img', { name: 'H1 到 H5 谐波电平柱状图' }),
    ).toBeInTheDocument();
    for (const label of ['H1', 'H2', 'H3', 'H4', 'H5']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText('-14.3')).toBeInTheDocument();
    expect(screen.getByText('-34.6')).toBeInTheDocument();
    expect(screen.getByText('+0.2 dB')).toBeInTheDocument();
    expect(screen.getByText('+6.9 dB')).toBeInTheDocument();
    expect(screen.getByText('-3.5 dB/oct')).toBeInTheDocument();
    expect(screen.getByText('-5.3 dB')).toBeInTheDocument();
    expect(screen.getByText('紧致且明亮')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: '发声象限参考图' }),
    ).toBeInTheDocument();
    expect(container.querySelectorAll('circle')).toHaveLength(2);
  });

  it('部分谐波缺失时画占位柱，没有斜率时不画象限点', () => {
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
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText('-10.0')).toBeInTheDocument();
    expect(screen.getByText('紧致且明亮')).toBeInTheDocument();
    expect(container.querySelectorAll('circle')).toHaveLength(0);
  });

  it('没有象限结果时显示占位标签', () => {
    renderPage(
      <HarmonicsReport
        summary={summary({
          harmonicsDb: [-10, null, null, null, null],
          h1h2: null,
          tilt: null,
          quadrant: null,
        })}
      />,
    );
    expect(
      screen.getByRole('img', { name: '发声象限参考图' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('紧致且明亮')).not.toBeInTheDocument();
  });
});
