import { AudioAnalysisDrawer } from '@/components/AudioAnalysisDrawer';
import { HarmonicsReport } from '@/components/HarmonicsReport';
import { renderPage } from '@test/support/utils';
import { screen } from '@testing-library/react';
import type { HarmonicsSummary, VoiceAnalysisResult } from '@vt/core';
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

function harmonics(quadrant: HarmonicsSummary['quadrant']): HarmonicsSummary {
  return {
    count: 3,
    harmonicsDb: [-14.3, -17.8, -22.5, -30.1, -34.6],
    h1h2: 0.2,
    h1h5: 6.9,
    tilt: -3.5,
    balance: -5.3,
    quadrant,
  };
}

function emptyResult(): VoiceAnalysisResult {
  return {
    durationSec: 30,
    sampleRate: 48000,
    frameCount: 1500,
    voicedFrameCount: 1200,
    harmonics: null,
    pitch: null,
    volume: null,
    spectrum: { freqsHz: [], magnitudeDb: [] },
    spectralShape: { centroidHz: null, rolloffHz: null, flatness: null },
  };
}

beforeEach(() => {
  analysis.analyzeRecording.mockReset();
});

describe('分析类组件无障碍语义', () => {
  it('象限图保留可访问名称并用 desc 说明当前判定', async () => {
    renderPage(
      <HarmonicsReport
        summary={harmonics({
          quality: 'pressed',
          brightness: 'bright',
          label: '紧致且明亮',
        })}
      />,
    );
    const quadrant = screen.getByRole('img', { name: '发声象限参考图' });
    const desc = quadrant.querySelector('desc');
    expect(quadrant.querySelector('title')).toHaveTextContent('发声象限参考图');
    expect(desc).toHaveTextContent('当前判定：紧致且明亮。');
    expect(quadrant).toHaveAttribute('aria-describedby', desc?.id);
    expect(await screen.findByText('-14.3')).toBeInTheDocument();
  });

  it('没有象限结果时 desc 说明暂无判定且可访问名称保持不变', async () => {
    renderPage(<HarmonicsReport summary={harmonics(null)} />);
    const quadrant = screen.getByRole('img', { name: '发声象限参考图' });
    expect(quadrant.querySelector('desc')).toHaveTextContent(
      '当前暂无象限判定。',
    );
    expect(await screen.findByText('-14.3')).toBeInTheDocument();
  });

  it('抽屉加载态以 status 角色和 polite live region 呈现', () => {
    renderPage(
      <AudioAnalysisDrawer
        open
        rel={null}
        sourceUrl={null}
        onClose={vi.fn()}
      />,
    );
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('正在分析录音…');
    expect(analysis.analyzeRecording).not.toHaveBeenCalled();
  });

  it('抽屉三个区块都以 level 5 标题作为可访问名称', async () => {
    analysis.analyzeRecording.mockResolvedValue(emptyResult());
    renderPage(
      <AudioAnalysisDrawer
        open
        rel="W01/a.webm"
        sourceUrl="blob:audio"
        onClose={vi.fn()}
      />,
    );
    for (const name of ['谐波', '音高 · 音量 · 频谱', '声谱图']) {
      const heading = await screen.findByRole('heading', {
        level: 5,
        name,
      });
      expect(heading.closest('section')).toHaveAttribute(
        'aria-labelledby',
        heading.id,
      );
    }
    expect(
      screen.getByText('没有检测到稳定的浊音谐波（需要持续发声的片段）。'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('spectrogram-view')).toHaveTextContent(
      'blob:audio',
    );
  });
});
