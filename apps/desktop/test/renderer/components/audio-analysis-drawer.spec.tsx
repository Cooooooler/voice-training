import {
  AudioAnalysisDrawer,
  buildSpectrumSpec,
} from '@/components/AudioAnalysisDrawer';
import { buildG2Theme, ThemeProvider, type G2Palette } from '@/theme';
import { renderPage } from '@test/support/utils';
import { act, screen, waitFor } from '@testing-library/react';
import type { VoiceAnalysisResult } from '@vt/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const analysis = vi.hoisted(() => ({
  analyzeRecording: vi.fn(),
}));

vi.mock('@/lib/audio-analysis', () => ({
  analyzeRecording: analysis.analyzeRecording,
}));
vi.mock('@/components/SpectrogramView', () => ({
  SpectrogramView: ({ url }: { url: string | null }) => (
    <div data-testid="spectrogram-view">{url ?? 'null'}</div>
  ),
}));

function makeResult(
  overrides: Partial<VoiceAnalysisResult> = {},
): VoiceAnalysisResult {
  return {
    durationSec: 30,
    sampleRate: 48000,
    frameCount: 1500,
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
    spectrum: {
      freqsHz: [31.25, 93.75, 156.25, 218.75],
      magnitudeDb: [-90, -20, -35, -110],
    },
    spectralShape: { centroidHz: 812.4, rolloffHz: 2310.7, flatness: 0.0123 },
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

beforeEach(() => {
  analysis.analyzeRecording.mockReset();
});

describe('AudioAnalysisDrawer', () => {
  it('关闭状态不发起分析', () => {
    renderPage(
      <AudioAnalysisDrawer
        open={false}
        rel={null}
        sourceUrl={null}
        onClose={vi.fn()}
      />,
    );
    expect(analysis.analyzeRecording).not.toHaveBeenCalled();
    expect(screen.queryByText('正在分析录音…')).not.toBeInTheDocument();
  });

  it('打开后显示加载态，成功后展示完整分析结果', async () => {
    const pending = deferred<VoiceAnalysisResult>();
    analysis.analyzeRecording.mockReturnValue(pending.promise);
    renderPage(
      <AudioAnalysisDrawer
        open
        rel="W01/a.webm"
        sourceUrl="blob:audio"
        onClose={vi.fn()}
      />,
    );
    expect(analysis.analyzeRecording).toHaveBeenCalledWith('W01/a.webm');
    expect(screen.getByText('正在分析录音…')).toBeInTheDocument();
    expect(screen.getByText('声音分析 · W01/a.webm')).toBeInTheDocument();

    await act(async () => {
      pending.resolve(makeResult());
      await pending.promise;
    });

    expect(screen.getByText('紧致且明亮')).toBeInTheDocument();
    expect(screen.getByText('198 Hz')).toBeInTheDocument();
    expect(
      screen.getByText('P10 150 Hz · P90 262 Hz · 1200 帧'),
    ).toBeInTheDocument();
    expect(screen.getByText('-24.3 dBFS')).toBeInTheDocument();
    expect(
      screen.getByText('P10 -38.2 · P90 -18.4 · 峰值 -6.1 dBFS'),
    ).toBeInTheDocument();
    expect(screen.getByText('812 Hz')).toBeInTheDocument();
    expect(screen.getByText('2311 Hz')).toBeInTheDocument();
    expect(screen.getByText('平坦度 0.0123')).toBeInTheDocument();
    expect(screen.getByTestId('spectrogram-view')).toHaveTextContent(
      'blob:audio',
    );
    const spectrumChart = await screen.findByRole('figure', {
      name: '平均频谱图',
    });
    await waitFor(() => {
      expect(spectrumChart.querySelector('svg')).not.toBeNull();
    });
    expect(spectrumChart.querySelector('polyline')).toBeNull();
    expect(screen.getByText(/0–219 Hz/)).toBeInTheDocument();
  });

  it('分析失败时显示 Error 的 message，也兼容非 Error 拒绝值', async () => {
    analysis.analyzeRecording.mockRejectedValueOnce(new Error('解码失败'));
    const { unmount } = renderPage(
      <AudioAnalysisDrawer
        open
        rel="W01/a.webm"
        sourceUrl={null}
        onClose={vi.fn()}
      />,
    );
    expect(await screen.findByText('分析失败')).toBeInTheDocument();
    expect(screen.getByText('解码失败')).toBeInTheDocument();
    unmount();

    analysis.analyzeRecording.mockRejectedValueOnce('未知错误');
    renderPage(
      <AudioAnalysisDrawer
        open
        rel="W01/b.webm"
        sourceUrl={null}
        onClose={vi.fn()}
      />,
    );
    expect(await screen.findByText('未知错误')).toBeInTheDocument();
  });

  it('没有任何浊音数据时显示占位信息', async () => {
    analysis.analyzeRecording.mockResolvedValue(
      makeResult({
        harmonics: null,
        pitch: null,
        volume: null,
        spectrum: { freqsHz: [], magnitudeDb: [] },
        spectralShape: { centroidHz: null, rolloffHz: null, flatness: null },
      }),
    );
    renderPage(
      <AudioAnalysisDrawer
        open
        rel="W01/c.webm"
        sourceUrl={null}
        onClose={vi.fn()}
      />,
    );
    expect(
      await screen.findByText(
        '没有检测到稳定的浊音谐波（需要持续发声的片段）。',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('未检测到稳定浊音')).toBeInTheDocument();
    expect(screen.getByText('没有可用电平')).toBeInTheDocument();
    expect(
      screen.getByText('没有可用的频谱数据（需要浊音片段）。'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByTestId('spectrogram-view')).toHaveTextContent('null');
  });

  it('单点且平坦的频谱也能绘制', async () => {
    analysis.analyzeRecording.mockResolvedValue(
      makeResult({
        spectrum: { freqsHz: [100], magnitudeDb: [-30] },
      }),
    );
    renderPage(
      <AudioAnalysisDrawer
        open
        rel="W01/d.webm"
        sourceUrl="blob:d"
        onClose={vi.fn()}
      />,
    );
    expect(
      await screen.findByRole('figure', { name: '平均频谱图' }),
    ).toBeInTheDocument();
    const spectrumChart = screen.getByRole('figure', { name: '平均频谱图' });
    await waitFor(() => {
      expect(spectrumChart.querySelector('svg')).not.toBeNull();
    });
    expect(
      spectrumChart.querySelectorAll('path, circle').length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/0–100 Hz/)).toBeInTheDocument();
  });

  it('切换录音后丢弃前一个请求的过期结果', async () => {
    const first = deferred<VoiceAnalysisResult>();
    const second = deferred<VoiceAnalysisResult>();
    analysis.analyzeRecording
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { rerender } = renderPage(
      <AudioAnalysisDrawer
        open
        rel="W01/a.webm"
        sourceUrl="blob:a"
        onClose={vi.fn()}
      />,
    );
    rerender(
      <ThemeProvider>
        <AudioAnalysisDrawer
          open
          rel="W01/b.webm"
          sourceUrl="blob:b"
          onClose={vi.fn()}
        />
      </ThemeProvider>,
    );
    expect(analysis.analyzeRecording).toHaveBeenCalledTimes(2);

    await act(async () => {
      first.resolve(makeResult());
      await first.promise;
    });
    expect(screen.queryByText('紧致且明亮')).not.toBeInTheDocument();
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
  });
});

const palette: G2Palette & { colorPrimary: string } = {
  colorPrimary: 'var(--color-primary)',
  fontFamily: 'sans-serif',
  colorText: 'var(--color-text)',
  colorTextSecondary: 'var(--color-text-secondary)',
  colorTextTertiary: 'var(--color-text-tertiary)',
  colorBorder: 'var(--color-border)',
  colorBorderSecondary: 'var(--color-border-secondary)',
};

describe('buildSpectrumSpec', () => {
  it('把幅度夹到 max−80..max 的窗口并隐藏坐标轴、图例与提示', () => {
    const spec = buildSpectrumSpec(
      {
        freqsHz: [100, 200, 300, 400],
        magnitudeDb: [-200, -30, -60, -10],
      },
      'light',
      palette,
    );
    expect(spec).toMatchObject({
      type: 'view',
      theme: buildG2Theme('light', palette),
      axis: false,
      legend: false,
      tooltip: false,
      scale: { y: { domain: [-90, -10] } },
      children: [
        {
          type: 'line',
          data: [
            { freq: 100, db: -90 },
            { freq: 200, db: -30 },
            { freq: 300, db: -60 },
            { freq: 400, db: -10 },
          ],
          encode: { x: 'freq', y: 'db' },
          style: { stroke: palette.colorPrimary, lineWidth: 1.5 },
        },
      ],
    });
  });

  it('单点数据改用实心 point mark，并沿用深色主题', () => {
    const spec = buildSpectrumSpec(
      { freqsHz: [100], magnitudeDb: [-30] },
      'dark',
      palette,
    );
    expect(spec).toMatchObject({
      type: 'view',
      theme: buildG2Theme('dark', palette),
      axis: false,
      legend: false,
      tooltip: false,
      scale: { y: { domain: [-110, -30] } },
      children: [
        {
          type: 'point',
          data: [{ freq: 100, db: -30 }],
          encode: {
            x: 'freq',
            y: 'db',
            shape: { type: 'constant', value: 'point' },
          },
          style: {
            fill: palette.colorPrimary,
            stroke: palette.colorPrimary,
          },
        },
      ],
    });
  });
});
