import { AnalysisReport } from '@/components/analysis/AnalysisReport';
import { FemininityPanel } from '@/components/analysis/FemininityPanel';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FemininityAnalysisResult, VoiceAnalysisResult } from '@vt/core';
import { describe, expect, it, vi } from 'vitest';

type CompositeRule = FemininityAnalysisResult['composite']['rule'];
type VfpWindows = FemininityAnalysisResult['vfp']['windows'];

interface FemininityOptions {
  rule?: CompositeRule;
  meanHz?: number | null;
  windows?: VfpWindows;
  windowCount?: number;
}

function makeFemininity(
  options: FemininityOptions = {},
): FemininityAnalysisResult {
  const {
    rule = 'continuous',
    meanHz = 185.4,
    windows = [
      { startSec: 0.5, endSec: 2.02, score: 42.5 },
      { startSec: 2.1, endSec: 3.63, score: 78.04 },
    ],
    windowCount = 2,
  } = options;
  return {
    modelVersion: 'test-model',
    vad: {
      sileroSegmentCount: 2,
      segments: [
        { startSec: 0.5, endSec: 2.02 },
        { startSec: 2.1, endSec: 3.63 },
      ],
      discardedBreathLikeCount: 1,
      trimmedSegmentCount: 0,
      speechSeconds: 3.456,
    },
    vfp: {
      standardScore: 62.46,
      windowCount,
      windowDurationSec: 1.515,
      windows,
    },
    naturalness: {
      score: 88.24,
      windowCount: 2,
      windowDurationSec: 1.515,
      windows: windows.map((window) => ({ ...window, score: 86.3 })),
    },
    f0: {
      meanHz,
      standardDeviationHz: 4.2,
      voicedFrameCount: 57,
      voicedWindowCount: 4,
      windowHz: [meanHz, null],
    },
    composite: {
      baseScore: 67.04,
      finalScore: 67.04,
      cap: null,
      rule,
      limited: false,
      boosted: rule === 'pass_boost',
    },
  };
}

const RULE_CASES: readonly (readonly [CompositeRule, string])[] = [
  ['continuous', '综合参考分由音色分、自然度与平均音高三项加权得出'],
  ['f0_unavailable', '没有检测到可靠的平均音高，综合参考分直接采用音色分'],
  ['pass_boost', '综合参考分按 Pass 规则上调'],
  ['high_f0_stylized_cap', '音高已偏高，但自然度偏低'],
  ['low_f0_natural_cap', '平均音高还在参考门槛以下'],
  ['low_f0_stylized_cap', '平均音高与自然度都偏低'],
  ['high_f0_male_cap', '共鸣或语调还不够女性化'],
];

function makeVoiceResult(): VoiceAnalysisResult {
  const frameCount = 20;
  return {
    durationSec: 12.5,
    sampleRate: 48000,
    frameCount,
    voicedFrameCount: 16,
    harmonics: {
      count: 16,
      harmonicsDb: [-14.3, -17.8, -22.5, -30.1, -34.6],
      h1h2: 0.2,
      h1h5: 6.9,
      tilt: -3.5,
      balance: -5.3,
      quadrant: {
        quality: 'pressed',
        brightness: 'bright',
        label: '紧致且明亮',
      },
    },
    pitch: { median: 198.4, p10: 150.2, p90: 261.7, count: 16 },
    volume: {
      rmsDbMedian: -24.3,
      rmsDbP10: -38.2,
      rmsDbP90: -18.4,
      peakDb: -6.1,
    },
    spectrum: { freqsHz: [], magnitudeDb: [] },
    spectralShape: { centroidHz: null, rolloffHz: null, flatness: null },
    pitchHistory: Array.from({ length: frameCount }, (_, index) =>
      index % 5 === 0 ? null : 160 + (index % 60),
    ),
    rmsHistory: Array.from({ length: frameCount }, (_, index) =>
      index % 5 === 0 ? null : -34 + (index % 18),
    ),
    spectrogram: Array.from({ length: frameCount }, (_, row) =>
      Array.from({ length: 72 }, (_, column) => (row % 30) / 30 + column / 100),
    ),
  };
}

describe('FemininityPanel', () => {
  it('显示标题、四项读数、结论文案与区块的可访问名称', () => {
    renderPage(<FemininityPanel result={makeFemininity()} />);

    const heading = screen.getByRole('heading', {
      level: 3,
      name: '女性化参考分',
    });
    expect(heading.tagName).toBe('H3');
    const section = heading.closest('section');
    expect(section).not.toBeNull();
    const labelledBy = section?.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy ?? '')).toBe(heading);

    expect(screen.getByText('综合参考分')).toBeInTheDocument();
    expect(screen.getByText('音色分（VFP）')).toBeInTheDocument();
    expect(screen.getByText('自然度')).toBeInTheDocument();
    expect(screen.getByText('平均音高（F0）')).toBeInTheDocument();
    expect(screen.getByText('67.0')).toHaveTextContent('67.0 / 100');
    expect(screen.getByText('62.5')).toBeInTheDocument();
    expect(screen.getByText('88.2')).toBeInTheDocument();
    expect(screen.getByText('185 Hz')).toBeInTheDocument();
    expect(screen.getByText('训练参考，非医学评估')).toBeInTheDocument();
    expect(screen.getByText('2 个语音窗')).toBeInTheDocument();
    expect(screen.getByText('越低越可能听起来偏挤或刻意')).toBeInTheDocument();
    expect(
      screen.getByText('专用音高模型，范围 75–600 Hz'),
    ).toBeInTheDocument();

    const disclaimer = screen.getByText(/以上由本地 AI 模型/);
    expect(disclaimer).not.toHaveTextContent('Pitchee');
    expect(disclaimer).toHaveTextContent('不代表性别认同');
    expect(disclaimer).toHaveTextContent('不构成医学诊断');
    expect(disclaimer).toHaveTextContent('不上传音频');
  });

  it('没有可靠平均音高时平均音高显示占位符', () => {
    renderPage(<FemininityPanel result={makeFemininity({ meanHz: null })} />);
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ Hz$/)).not.toBeInTheDocument();
  });

  it('七种综合规则各有对应的说明文案，不再把规则 id 展示给用户', () => {
    for (const [rule, note] of RULE_CASES) {
      const { unmount } = renderPage(
        <FemininityPanel result={makeFemininity({ rule })} />,
      );
      const section = screen.getByText('女性化参考分').closest('section');
      expect(section).toHaveTextContent(note);
      expect(section?.textContent ?? '').not.toContain(rule);
      expect(section?.textContent ?? '').not.toContain('（规则');
      unmount();
    }
  });

  it('逐窗音色分标题带手绘下划线，不进入焦点顺序，只在悬停时展示统计 tooltip', async () => {
    const user = userEvent.setup();
    renderPage(<FemininityPanel result={makeFemininity()} />);
    const title = screen.getByRole('heading', { level: 3, name: '逐窗音色分' });
    expect(title.querySelector('svg.vt-sketch-svg')).not.toBeNull();
    expect(title.className).toContain('mb-2');
    expect(title).not.toHaveAttribute('tabindex');
    expect(title.className).not.toContain('focus-visible:ring');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(screen.queryByText(/分析用语音时长/)).not.toBeInTheDocument();

    // 程序化聚焦也不应触发 tooltip（抽屉打开时 Radix 会自动聚焦首个可聚焦元素）
    title.focus();
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    await user.hover(title);
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent('3.46 s');
    expect(tip).toHaveTextContent('共 2 个语音窗');
    expect(tip).toHaveTextContent('检出 2 段语音');
    expect(tip).toHaveTextContent('57 个浊音帧');
  });

  it('悬停柱图的柱子展示该窗口时间与一位小数音色分，移出隐藏', async () => {
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 400,
        bottom: 240,
        width: 400,
        height: 240,
        toJSON: () => ({}),
      } as DOMRect);
    try {
      renderPage(<FemininityPanel result={makeFemininity()} />);
      const figure = await screen.findByRole('figure', {
        name: '逐窗音色分柱图',
      });
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

      // 第一根柱子的柱带内：显示第一窗时间与 42.5
      fireEvent.pointerMove(figure, { clientX: 100, clientY: 120 });
      const first = screen.getByRole('tooltip');
      expect(first).toHaveClass('vt-sketch-tooltip');
      expect(first).toHaveTextContent('0.50–2.02 s');
      expect(first).toHaveTextContent('音色分');
      expect(first).toHaveTextContent('42.5');
      expect(first).not.toHaveTextContent('78.0');

      // 第二根柱子：显示第二窗时间与 78.0（78.04 保留一位小数）
      fireEvent.pointerMove(figure, { clientX: 280, clientY: 120 });
      const second = screen.getByRole('tooltip');
      expect(second).toHaveTextContent('2.10–3.63 s');
      expect(second).toHaveTextContent('78.0');
      expect(second).not.toHaveTextContent('42.5');

      // 柱间留白与坐标轴左侧的 y 轴标签区不命中任何窗口
      fireEvent.pointerMove(figure, { clientX: 200, clientY: 120 });
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
      fireEvent.pointerMove(figure, { clientX: 10, clientY: 120 });
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

      // 指针离开图表或窗口失焦后隐藏
      fireEvent.pointerMove(figure, { clientX: 100, clientY: 120 });
      expect(screen.getByRole('tooltip')).toBeInTheDocument();
      fireEvent.mouseLeave(figure);
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
      fireEvent.pointerMove(figure, { clientX: 100, clientY: 120 });
      fireEvent.pointerLeave(figure);
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
      fireEvent.pointerMove(figure, { clientX: 100, clientY: 120 });
      fireEvent.blur(window);
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });
  it('逐窗音色分渲染手绘柱图并保留读屏数据列表，空窗口不渲染图表', async () => {
    const { unmount } = renderPage(
      <FemininityPanel result={makeFemininity()} />,
    );
    expect(
      screen.getByRole('heading', { level: 3, name: '逐窗音色分' }),
    ).toBeInTheDocument();
    const figure = await screen.findByRole('figure', {
      name: '逐窗音色分柱图',
    });
    expect(figure).toBeInTheDocument();
    const list = screen.getByRole('list');
    expect(list).toHaveClass('sr-only', 'vt-vfp-window-list');
    expect(list).toHaveTextContent('0.50–2.02 s');
    expect(list).toHaveTextContent('2.10–3.63 s');
    expect(list).toHaveTextContent('42.5');
    expect(list).toHaveTextContent('78.0');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    unmount();

    renderPage(
      <FemininityPanel
        result={makeFemininity({ windows: [], windowCount: 0 })}
      />,
    );
    expect(screen.queryByText('逐窗音色分')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('figure', { name: '逐窗音色分柱图' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    expect(screen.getByText('0 个语音窗')).toBeInTheDocument();
  });

  it('四张指标卡带手绘宿主与描边层', () => {
    const { container } = renderPage(
      <FemininityPanel result={makeFemininity()} />,
    );
    const metrics = container.querySelectorAll('[data-slot="metric"]');
    expect(metrics).toHaveLength(4);
    for (const metric of metrics) {
      expect(metric).toHaveClass(
        'vt-sketch-host',
        'vt-sketch-ink-border',
        'relative',
      );
      expect(metric.querySelector('svg.vt-sketch-svg')).not.toBeNull();
    }
  });
});

describe('AnalysisReport 的基础页签', () => {
  it('只显示音高/谐波/音量/声谱图四个页签，不再包含女性化页签', async () => {
    const user = userEvent.setup();
    renderPage(<AnalysisReport result={makeVoiceResult()} />);

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      '音高',
      '谐波',
      '音量',
      '声谱图',
    ]);
    expect(
      screen.queryByRole('tab', { name: '女性化' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('未运行本地 AI 女性化分析。'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('女性化参考分')).not.toBeInTheDocument();

    expect(screen.getByRole('tab', { name: '音高' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('音高中位数')).toBeInTheDocument();
    expect(screen.getByText('198 Hz')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '谐波' }));
    expect(
      screen.getByRole('img', { name: '实时谐波与发声象限图' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '音量' }));
    expect(screen.getByText('RMS 音量')).toBeInTheDocument();
    expect(screen.getByText('-24.3 dBFS')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '声谱图' }));
    expect(
      screen.getByRole('figure', { name: '实时声谱图' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('女性化参考分')).not.toBeInTheDocument();
  });
});
