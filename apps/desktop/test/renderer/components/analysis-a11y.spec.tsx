import { AudioAnalysisDrawer } from '@/components/AudioAnalysisDrawer';
import { renderPage } from '@test/support/utils';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { VoiceAnalysisResult } from '@vt/core';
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

function makeResult(
  overrides: Partial<VoiceAnalysisResult> = {},
): VoiceAnalysisResult {
  const frameCount = 240;
  return {
    durationSec: 12.5,
    sampleRate: 48000,
    frameCount,
    voicedFrameCount: 180,
    harmonics: {
      count: 180,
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
    pitch: { median: 198.4, p10: 150.2, p90: 261.7, count: 180 },
    volume: {
      rmsDbMedian: -24.3,
      rmsDbP10: -38.2,
      rmsDbP90: -18.4,
      peakDb: -6.1,
    },
    spectrum: { freqsHz: [], magnitudeDb: [] },
    spectralShape: { centroidHz: null, rolloffHz: null, flatness: null },
    pitchHistory: Array.from({ length: frameCount }, (_, index) =>
      index % 8 === 0 ? null : 160 + (index % 60),
    ),
    rmsHistory: Array.from({ length: frameCount }, (_, index) =>
      index % 8 === 0 ? null : -34 + (index % 18),
    ),
    spectrogram: Array.from({ length: frameCount }, (_, row) =>
      Array.from({ length: 72 }, (_, column) => (row % 30) / 30 + column / 100),
    ),
    ...overrides,
  };
}

async function openDrawer(result = makeResult()): Promise<void> {
  analysis.analyzeRecording.mockResolvedValueOnce(result);
  renderPage(
    <AudioAnalysisDrawer open rel="R01/W01/a.webm" onClose={vi.fn()} />,
  );
  expect(await screen.findByText('音高中位数')).toBeInTheDocument();
}

beforeEach(() => {
  analysis.analyzeRecording.mockReset();
  analysis.analyzeFemininityRecording.mockReset();
  analysis.analyzeFemininityRecording.mockRejectedValue(new Error('未启用'));
});

describe('分析抽屉无障碍语义', () => {
  it('抽屉以 dialog 呈现，标题是可访问名称的来源', async () => {
    await openDrawer();
    const dialog = screen.getByRole('dialog', {
      name: '声音分析 · R01/W01/a.webm',
    });
    expect(dialog).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '声音分析 · R01/W01/a.webm' }),
    ).toBeInTheDocument();
    expect(dialog).toHaveAttribute('aria-labelledby');
  });

  it('抽屉加载态以 status 角色和 polite live region 呈现', () => {
    renderPage(<AudioAnalysisDrawer open rel={null} onClose={vi.fn()} />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('正在分析录音…');
    expect(analysis.analyzeRecording).not.toHaveBeenCalled();
  });

  it('五个模块页签以 role=tab 暴露，点击可切到对应面板的可访问名称', async () => {
    const user = userEvent.setup();
    await openDrawer();
    for (const name of ['音高', '谐波', '音量', '声谱图', '女性化']) {
      expect(screen.getByRole('tab', { name })).toBeInTheDocument();
    }
    expect(
      screen.getByRole('img', { name: '实时音高曲线' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '谐波' }));
    expect(screen.getByRole('tab', { name: '谐波' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      screen.getByRole('img', { name: '实时谐波与发声象限图' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '音量' }));
    expect(
      screen.getByRole('img', { name: '实时音量曲线' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '声谱图' }));
    expect(
      screen.getByRole('figure', { name: '实时声谱图' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '女性化' }));
    expect(
      await screen.findByText(/女性化分析暂不可用：未启用/),
    ).toBeInTheDocument();
  });

  it('页签可用方向键切换并同步 aria-selected 与焦点', async () => {
    const user = userEvent.setup();
    await openDrawer();
    const pitchTab = screen.getByRole('tab', { name: '音高' });
    pitchTab.focus();
    await user.keyboard('{ArrowRight}');
    const harmonicsTab = screen.getByRole('tab', { name: '谐波' });
    expect(harmonicsTab).toHaveAttribute('aria-selected', 'true');
    expect(harmonicsTab).toHaveFocus();
    expect(
      screen.getByRole('img', { name: '实时谐波与发声象限图' }),
    ).toBeInTheDocument();

    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: '音量' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: '女性化' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: '声谱图' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      screen.getByRole('figure', { name: '实时声谱图' }),
    ).toBeInTheDocument();
    await user.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: '音高' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});
