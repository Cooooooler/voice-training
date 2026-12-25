import { AiAnalysisDrawer } from '@/components/AiAnalysisDrawer';
import { renderPage } from '@test/support/utils';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FemininityAnalysisResult } from '@vt/core';
import { describe, expect, it, vi } from 'vitest';

function makeResult(): FemininityAnalysisResult {
  const windows = [
    { startSec: 0.5, endSec: 2.02, score: 42.5 },
    { startSec: 2.1, endSec: 3.63, score: 78.0 },
  ];
  return {
    modelVersion: 'test-model',
    vad: {
      sileroSegmentCount: 2,
      segments: [
        { startSec: 0.5, endSec: 2.02 },
        { startSec: 2.1, endSec: 3.63 },
      ],
      discardedBreathLikeCount: 0,
      trimmedSegmentCount: 0,
      speechSeconds: 3.456,
    },
    vfp: {
      standardScore: 62.46,
      windowCount: 2,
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
      meanHz: 185.4,
      standardDeviationHz: 4.2,
      voicedFrameCount: 57,
      voicedWindowCount: 4,
      windowHz: [185.4, null],
    },
    composite: {
      baseScore: 67.04,
      finalScore: 67.04,
      cap: null,
      rule: 'continuous',
      limited: false,
      boosted: false,
    },
  };
}

describe('AiAnalysisDrawer', () => {
  it('关闭状态不渲染抽屉内容', () => {
    renderPage(
      <AiAnalysisDrawer
        open={false}
        rel="R01/W01/a.webm"
        state={{ status: 'loading' }}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('正在运行 AI 分析…')).not.toBeInTheDocument();
    expect(screen.queryByText('女性化参考分')).not.toBeInTheDocument();
  });

  it('打开时显示标题、读屏描述与加载态', () => {
    renderPage(
      <AiAnalysisDrawer
        open
        rel="R01/W01/a.webm"
        state={{ status: 'loading' }}
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', {
      name: 'AI 分析 · R01/W01/a.webm',
    });
    expect(
      screen.getByRole('heading', { name: 'AI 分析 · R01/W01/a.webm' }),
    ).toBeInTheDocument();
    const describedBy = dialog.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? '')).toHaveTextContent(
      '录音的本地 AI 分析结果',
    );

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('正在运行 AI 分析…');
    const spinner = status.querySelector('span.animate-spin');
    expect(spinner).not.toBeNull();
    expect(spinner?.querySelector('svg')).toHaveClass(
      'size-5',
      'text-muted-foreground',
    );
    expect(spinner?.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(status.querySelector('svg.animate-spin')).toBeNull();
    expect(screen.queryByText('女性化参考分')).not.toBeInTheDocument();
  });

  it('未选中录音时标题回退为 AI 分析', () => {
    renderPage(
      <AiAnalysisDrawer
        open
        rel={null}
        state={{ status: 'loading' }}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'AI 分析' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'AI 分析' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/AI 分析 ·/)).not.toBeInTheDocument();
  });

  it('就绪态在抽屉内渲染 FemininityPanel 的结果', async () => {
    renderPage(
      <AiAnalysisDrawer
        open
        rel="R01/W01/a.webm"
        state={{ status: 'ready', result: makeResult() }}
        onClose={vi.fn()}
      />,
    );

    expect(await screen.findByText('女性化参考分')).toBeInTheDocument();
    expect(screen.getByText('67.0')).toHaveTextContent('67.0 / 100');
    expect(screen.getByText('62.5')).toBeInTheDocument();
    expect(screen.getByText('88.2')).toBeInTheDocument();
    expect(screen.getByText('185 Hz')).toBeInTheDocument();
    expect(screen.getByText('42.5')).toBeInTheDocument();
    expect(screen.getByText('78.0')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText('正在运行 AI 分析…')).not.toBeInTheDocument();
    // 打开抽屉时 Radix 自动聚焦首个可聚焦元素，逐窗标题不得因此自动弹出 tooltip
    const title = screen.getByRole('heading', { level: 3, name: '逐窗音色分' });
    expect(title).not.toHaveAttribute('tabindex');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('错误态用 destructive alert 显示失败标题与原因', () => {
    renderPage(
      <AiAnalysisDrawer
        open
        rel="R01/W01/a.webm"
        state={{ status: 'error', error: '模型加载失败' }}
        onClose={vi.fn()}
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('分析失败');
    expect(alert).toHaveTextContent('模型加载失败');
    expect(alert.className).toContain('vt-sketch-ink-danger');
    expect(alert.className).toContain('text-destructive');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText('女性化参考分')).not.toBeInTheDocument();
  });

  it('点击关闭按钮或按 Escape 时调用 onClose', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderPage(
      <AiAnalysisDrawer
        open
        rel="R01/W01/a.webm"
        state={{ status: 'loading' }}
        onClose={onClose}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
