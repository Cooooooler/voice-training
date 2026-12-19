import { AnalysisReport } from '@/components/analysis/AnalysisReport';
import { FemininityPanel } from '@/components/analysis/FemininityPanel';
import { renderPage } from '@test/support/utils';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FemininityAnalysisResult, VoiceAnalysisResult } from '@vt/core';
import { describe, expect, it } from 'vitest';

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
  it('显示标题、四项读数、统计行与区块的可访问名称', () => {
    renderPage(<FemininityPanel result={makeFemininity()} />);

    const heading = screen.getByText('女性化参考分');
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

    expect(screen.getByText('3.46 s')).toBeInTheDocument();
    const stats = screen.getByText(/分析用语音时长/);
    expect(stats).toHaveTextContent('语音时长 3.46 s');
    expect(stats).toHaveTextContent('共 2 个语音窗');
    expect(stats).toHaveTextContent('检出 2 段语音');
    expect(stats).toHaveTextContent('57 个浊音帧');

    const disclaimer = screen.getByText(/以上由本地 AI 模型/);
    expect(disclaimer).toHaveTextContent('不代表性别认同');
    expect(disclaimer).toHaveTextContent('不构成医学诊断');
    expect(disclaimer).toHaveTextContent('不上传音频');
  });

  it('没有可靠平均音高时平均音高显示占位符', () => {
    renderPage(<FemininityPanel result={makeFemininity({ meanHz: null })} />);
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ Hz$/)).not.toBeInTheDocument();
    expect(screen.getByText('57')).toBeInTheDocument();
  });

  it('七种综合规则各有对应的说明文案与规则名', () => {
    for (const [rule, note] of RULE_CASES) {
      const { unmount } = renderPage(
        <FemininityPanel result={makeFemininity({ rule })} />,
      );
      const section = screen.getByText('女性化参考分').closest('section');
      expect(section).toHaveTextContent(rule);
      expect(section).toHaveTextContent(note);
      unmount();
    }
  });

  it('逐窗音色分列出每个窗口的起止秒与分数，空列表不渲染该区块', () => {
    const { unmount } = renderPage(
      <FemininityPanel result={makeFemininity()} />,
    );
    expect(screen.getByText('逐窗音色分')).toBeInTheDocument();
    expect(screen.getByText('0.50–2.02 s')).toBeInTheDocument();
    expect(screen.getByText('2.10–3.63 s')).toBeInTheDocument();
    expect(screen.getByText('42.5')).toBeInTheDocument();
    expect(screen.getByText('78.0')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    unmount();

    renderPage(
      <FemininityPanel
        result={makeFemininity({ windows: [], windowCount: 0 })}
      />,
    );
    expect(screen.queryByText('逐窗音色分')).not.toBeInTheDocument();
    expect(screen.queryByText('0.50–2.02 s')).not.toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    expect(screen.getByText('0 个语音窗')).toBeInTheDocument();
  });
});

describe('AnalysisReport 的女性化页签', () => {
  it('不传或传 null 时显示未运行提示，其余四个页签仍正常', async () => {
    const user = userEvent.setup();
    const { unmount } = renderPage(
      <AnalysisReport result={makeVoiceResult()} />,
    );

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

    await user.click(screen.getByRole('tab', { name: '女性化' }));
    expect(screen.getByText('未运行本地 AI 女性化分析。')).toBeInTheDocument();
    expect(screen.queryByText('女性化参考分')).not.toBeInTheDocument();
    unmount();

    renderPage(<AnalysisReport result={makeVoiceResult()} femininity={null} />);
    await user.click(screen.getByRole('tab', { name: '女性化' }));
    expect(screen.getByText('未运行本地 AI 女性化分析。')).toBeInTheDocument();
  });

  it('错误态以 role=status 显示失败原因', async () => {
    const user = userEvent.setup();
    renderPage(
      <AnalysisReport
        result={makeVoiceResult()}
        femininity={{ status: 'error', error: '模型加载失败' }}
      />,
    );
    await user.click(screen.getByRole('tab', { name: '女性化' }));
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('女性化分析暂不可用：模型加载失败');
    expect(screen.queryByText('女性化参考分')).not.toBeInTheDocument();
  });

  it('就绪态在页签内渲染 FemininityPanel 的标题与综合分', async () => {
    const user = userEvent.setup();
    renderPage(
      <AnalysisReport
        result={makeVoiceResult()}
        femininity={{ status: 'ready', result: makeFemininity() }}
      />,
    );
    expect(screen.queryByText('女性化参考分')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '女性化' }));
    expect(screen.getByText('女性化参考分')).toBeInTheDocument();
    expect(screen.getByText('67.0')).toHaveTextContent('67.0 / 100');
    expect(screen.getByText('185 Hz')).toBeInTheDocument();
    expect(screen.getByText('逐窗音色分')).toBeInTheDocument();
  });
});
