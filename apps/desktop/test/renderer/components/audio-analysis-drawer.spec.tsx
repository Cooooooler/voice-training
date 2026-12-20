import { AudioAnalysisDrawer } from '@/components/AudioAnalysisDrawer';
import { ThemeProvider } from '@/theme';
import { renderPage } from '@test/support/utils';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FemininityAnalysisResult, VoiceAnalysisResult } from '@vt/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const analysis = vi.hoisted(() => ({
  analyzeRecording: vi.fn(),
  analyzeFemininityRecording: vi.fn(),
}));

vi.mock('@/lib/audio-analysis', () => ({
  analyzeRecording: analysis.analyzeRecording,
}));

vi.mock('@/lib/femininity-analysis', () => ({
  analyzeFemininityRecording: analysis.analyzeFemininityRecording,
}));

function makeFemininity(): FemininityAnalysisResult {
  return {
    modelVersion: 'test',
    vad: {
      sileroSegmentCount: 1,
      segments: [{ startSec: 0.5, endSec: 2 }],
      discardedBreathLikeCount: 0,
      trimmedSegmentCount: 0,
      speechSeconds: 1.5,
    },
    vfp: {
      standardScore: 42.5,
      windowCount: 1,
      windowDurationSec: 1.515,
      windows: [{ startSec: 0.5, endSec: 2, score: 42.5 }],
    },
    naturalness: {
      score: 88.2,
      windowCount: 1,
      windowDurationSec: 1.515,
      windows: [{ startSec: 0.5, endSec: 2, score: 88.2 }],
    },
    f0: {
      meanHz: 185,
      standardDeviationHz: 4.2,
      voicedFrameCount: 60,
      voicedWindowCount: 4,
      windowHz: [185, null, 185, 185],
    },
    composite: {
      baseScore: 42.5,
      finalScore: 42.5,
      cap: null,
      rule: 'pass_boost',
      limited: false,
      boosted: true,
    },
  };
}

const FRAME_COUNT = 1500;
const FRAME_DATA = {
  pitchHistory: Array.from({ length: FRAME_COUNT }, (_, index) =>
    index % 10 === 0 ? null : 150 + (index % 100),
  ),
  rmsHistory: Array.from({ length: FRAME_COUNT }, (_, index) =>
    index % 10 === 0 ? null : -36 + (index % 24),
  ),
  spectrogram: Array.from({ length: FRAME_COUNT }, (_, row) =>
    Array.from({ length: 72 }, (_, column) => (row % 40) / 40 + column / 100),
  ),
};

function makeResult(
  overrides: Partial<VoiceAnalysisResult> = {},
): VoiceAnalysisResult {
  return {
    durationSec: 30,
    sampleRate: 48000,
    frameCount: FRAME_COUNT,
    voicedFrameCount: 1200,
    harmonics: {
      count: 1200,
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
    pitch: { median: 198.4, p10: 150.2, p90: 261.7, count: 1200 },
    volume: {
      rmsDbMedian: -24.3,
      rmsDbP10: -38.2,
      rmsDbP90: -18.4,
      peakDb: -6.1,
    },
    spectrum: { freqsHz: [], magnitudeDb: [] },
    spectralShape: { centroidHz: null, rolloffHz: null, flatness: null },
    ...FRAME_DATA,
    ...overrides,
  };
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function descriptionOf(chart: HTMLElement): string {
  const id = chart.getAttribute('aria-describedby');
  return id === null ? '' : (document.getElementById(id)?.textContent ?? '');
}

async function openWithResult(result: VoiceAnalysisResult): Promise<void> {
  analysis.analyzeRecording.mockResolvedValueOnce(result);
  renderPage(
    <AudioAnalysisDrawer open rel="R01/W01/a.webm" onClose={vi.fn()} />,
  );
  expect(await screen.findByText('音高中位数')).toBeInTheDocument();
}

beforeEach(() => {
  analysis.analyzeRecording.mockReset();
  analysis.analyzeFemininityRecording.mockReset();
  analysis.analyzeFemininityRecording.mockResolvedValue(makeFemininity());
});

describe('AudioAnalysisDrawer', () => {
  it('关闭状态不发起分析，也不显示加载态', () => {
    renderPage(
      <AudioAnalysisDrawer open={false} rel={null} onClose={vi.fn()} />,
    );
    expect(analysis.analyzeRecording).not.toHaveBeenCalled();
    expect(screen.queryByText('正在分析录音…')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('打开后显示加载态与标题，成功后展示概览、默认音高页签与手绘层', async () => {
    const pending = deferred<VoiceAnalysisResult>();
    analysis.analyzeRecording.mockReturnValue(pending.promise);
    renderPage(
      <AudioAnalysisDrawer open rel="R01/W01/a.webm" onClose={vi.fn()} />,
    );
    expect(analysis.analyzeRecording).toHaveBeenCalledWith('R01/W01/a.webm');
    expect(screen.getByText('正在分析录音…')).toBeInTheDocument();
    expect(screen.getByText('声音分析 · R01/W01/a.webm')).toBeInTheDocument();

    await act(async () => {
      pending.resolve(makeResult());
      await pending.promise;
    });

    expect(await screen.findByText('音高中位数')).toBeInTheDocument();
    expect(screen.getByText('30 秒')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.getByText('1200 / 1500 帧')).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      '音高',
      '谐波',
      '音量',
      '声谱图',
      '女性化',
    ]);
    expect(screen.getByRole('tab', { name: '音高' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('198 Hz')).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: '实时音高曲线' });
    expect(descriptionOf(chart)).toBe(
      '整段录音的音高中位数 198 Hz，P10 150 Hz，P90 262 Hz，共 1200 个浊音帧。',
    );
    expect(
      screen.getByText(/整段录音约 30 秒的音高轨迹；色带为 50–450 Hz/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        '以上均为启发式参考指标，仅供训练对比，不构成医学诊断。分析由 essentia.js 在本机完成，不上传任何音频。',
      ),
    ).toBeInTheDocument();
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelectorAll('svg.vt-sketch-svg').length).toBeGreaterThan(
      0,
    );
  });

  it('切到谐波页签显示谐波说明、摘要与象限图', async () => {
    const user = userEvent.setup();
    await openWithResult(makeResult());
    await user.click(screen.getByRole('tab', { name: '谐波' }));
    expect(
      screen.getByRole('img', { name: '实时谐波与发声象限图' }),
    ).toBeInTheDocument();
    expect(screen.getByText('摘要')).toBeInTheDocument();
    expect(screen.getByText('H1-H2: +0.2 dB')).toBeInTheDocument();
    expect(screen.getByText('H1-H5: +6.9 dB')).toBeInTheDocument();
    expect(screen.getByText('低频/高频平衡 -5.3 dB')).toBeInTheDocument();
    expect(screen.getByText('H1-H5: -3.5 dB/oct')).toBeInTheDocument();
    expect(screen.getByText('更紧致、更明亮')).toBeInTheDocument();
    expect(
      screen.getByText(/均取浊音帧中位数；象限与摘要为启发式参考/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: '实时音高曲线' })).toBeNull();
  });

  it('切到音量页签显示 RMS 中位数与峰值读数', async () => {
    const user = userEvent.setup();
    await openWithResult(makeResult());
    await user.click(screen.getByRole('tab', { name: '音量' }));
    expect(screen.getByText('RMS 音量')).toBeInTheDocument();
    expect(screen.getByText('-24.3 dBFS')).toBeInTheDocument();
    expect(screen.getByText('峰值')).toBeInTheDocument();
    expect(screen.getByText('-6.1 dBFS')).toBeInTheDocument();
    expect(screen.getByText('整段录音的 RMS 中位数')).toBeInTheDocument();
    expect(screen.getByText('整段录音的峰值')).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: '实时音量曲线' });
    expect(descriptionOf(chart)).toBe(
      '整段录音的 RMS 音量中位数 -24.3 dBFS，P10 -38.2 dBFS，P90 -18.4 dBFS；峰值 -6.1 dBFS。',
    );
    expect(screen.getByText(/纵轴为 10–100 dB 的相对刻度/)).toBeInTheDocument();
  });

  it('切到声谱图页签显示 caption、figure 与基频轨迹', async () => {
    const user = userEvent.setup();
    await openWithResult(makeResult());
    await user.click(screen.getByRole('tab', { name: '声谱图' }));
    const figure = screen.getByRole('figure', { name: '实时声谱图' });
    expect(figure.querySelector('canvas')).not.toBeNull();
    expect(
      screen.getByText(
        /逐帧数据按时间桶降采样为 96 行（每行 72 列，100–3000 Hz/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /颜色由深可可到浅玫瑰表示能量由低到高；浅粉折线与圆点标记基频轨迹/,
      ),
    ).toBeInTheDocument();
    expect(
      figure.querySelectorAll('[data-slot="spectrogram-pitch-point"]').length,
    ).toBeGreaterThan(0);
    expect(
      figure.querySelector('[data-slot="spectrogram-pitch-line"]'),
    ).not.toBeNull();
  });

  it('分析失败时显示 Error 的 message，也兼容非 Error 拒绝值', async () => {
    analysis.analyzeRecording.mockRejectedValueOnce(new Error('解码失败'));
    const { unmount } = renderPage(
      <AudioAnalysisDrawer open rel="R01/W01/a.webm" onClose={vi.fn()} />,
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('分析失败');
    expect(alert).toHaveTextContent('解码失败');
    unmount();

    analysis.analyzeRecording.mockRejectedValueOnce('未知错误');
    renderPage(
      <AudioAnalysisDrawer open rel="R01/W01/b.webm" onClose={vi.fn()} />,
    );
    expect(await screen.findByText('未知错误')).toBeInTheDocument();
  });

  it('空数据时各页签显示空态与占位', async () => {
    const user = userEvent.setup();
    await openWithResult(
      makeResult({
        harmonics: null,
        pitch: null,
        volume: null,
        voicedFrameCount: 0,
        pitchHistory: [],
        rmsHistory: [],
        spectrogram: [],
      }),
    );
    expect(
      screen.getByText(
        '没有检测到稳定浊音（需要持续发声的片段），音高面板暂无轨迹。',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('整段录音没有检测到稳定浊音。'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('tab', { name: '谐波' }));
    expect(
      screen.getByText('没有检测到稳定浊音，无法估计 H1–H5 谐波结构。'),
    ).toBeInTheDocument();
    expect(screen.getByText('等待稳定发声…')).toBeInTheDocument();
    expect(screen.getByText('等待 H1–H2 读数')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '音量' }));
    expect(screen.getByText('整段录音没有可用电平。')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);

    await user.click(screen.getByRole('tab', { name: '声谱图' }));
    expect(screen.getByText(/降采样为 0 行/)).toBeInTheDocument();
    expect(screen.getByText('等待音频输入…')).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByText('0 / 1500 帧')).toBeInTheDocument();
  });

  it('切换录音后丢弃前一个请求的过期结果', async () => {
    const first = deferred<VoiceAnalysisResult>();
    const second = deferred<VoiceAnalysisResult>();
    analysis.analyzeRecording
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { rerender } = renderPage(
      <AudioAnalysisDrawer open rel="R01/W01/a.webm" onClose={vi.fn()} />,
    );
    rerender(
      <ThemeProvider>
        <AudioAnalysisDrawer open rel="R01/W01/b.webm" onClose={vi.fn()} />
      </ThemeProvider>,
    );
    expect(analysis.analyzeRecording).toHaveBeenCalledTimes(2);

    await act(async () => {
      first.resolve(makeResult());
      await first.promise;
    });
    expect(screen.queryByText('音高中位数')).not.toBeInTheDocument();
    expect(screen.getByText('正在分析录音…')).toBeInTheDocument();

    await act(async () => {
      second.resolve(
        makeResult({
          pitch: { median: 246.2, p10: 200, p90: 300, count: 50 },
        }),
      );
      await second.promise;
    });
    expect(await screen.findByText('246 Hz')).toBeInTheDocument();
    expect(screen.getByText('声音分析 · R01/W01/b.webm')).toBeInTheDocument();
  });
});
