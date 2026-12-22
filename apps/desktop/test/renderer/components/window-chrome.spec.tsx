import WindowTitleBar from '@/components/ui/WindowTitleBar';
import { installVt } from '@test/support/utils';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('WindowTitleBar', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(window, 'vt');
  });

  it('以 banner 语义渲染可拖拽报头并带出 data-slot', () => {
    render(<WindowTitleBar />);

    const bar = screen.getByRole('banner', { name: '窗口标题栏' });
    expect(bar.tagName).toBe('HEADER');
    expect(bar).toHaveAttribute('data-slot', 'window-titlebar');
    expect(bar).toHaveClass('vt-titlebar');
  });

  it('展示品牌名与 100 天训练副标题，但不重复放置隐私说明', () => {
    render(<WindowTitleBar />);

    const bar = screen.getByRole('banner', { name: '窗口标题栏' });
    expect(within(bar).getByText('声音训练')).toBeInTheDocument();
    expect(within(bar).getByText('100 天自我训练')).toBeInTheDocument();
    expect(
      within(bar).queryByText('本地运行 · 不上传'),
    ).not.toBeInTheDocument();
  });

  it('非 macOS 渲染最小化 / 最大化 / 关闭三个手绘按钮，点击走 window.vt', async () => {
    const api = installVt();
    render(<WindowTitleBar />);

    const bar = screen.getByRole('banner', { name: '窗口标题栏' });
    const minimize = within(bar).getByRole('button', { name: '最小化窗口' });
    const maximize = within(bar).getByRole('button', { name: '最大化窗口' });
    const close = within(bar).getByRole('button', { name: '关闭窗口' });
    for (const btn of [minimize, maximize, close]) {
      expect(btn).toHaveClass('vt-sketch-host');
      expect(btn.closest('.vt-titlebar-controls')).not.toBeNull();
      expect(btn.querySelector('svg.vt-sketch-svg')).not.toBeNull();
    }
    expect(close).toHaveClass('vt-titlebar-close');

    await waitFor(() => expect(api.window.isMaximized).toHaveBeenCalled());
    fireEvent.click(minimize);
    fireEvent.click(maximize);
    fireEvent.click(close);
    expect(api.window.minimize).toHaveBeenCalledTimes(1);
    expect(api.window.toggleMaximize).toHaveBeenCalledTimes(1);
    expect(api.window.close).toHaveBeenCalledTimes(1);
  });

  it('订阅最大化状态：已最大化时按钮显示还原窗口，收到推送后切换标签', async () => {
    let push: ((value: boolean) => void) | undefined;
    const api = installVt({
      window: {
        isMaximized: vi.fn(async () => ({
          ok: true as const,
          maximized: true,
        })),
        onMaximizedChange: vi.fn((listener: (value: boolean) => void) => {
          push = listener;
          return () => undefined;
        }),
      },
    });
    render(<WindowTitleBar />);

    const bar = screen.getByRole('banner', { name: '窗口标题栏' });
    await waitFor(() =>
      expect(
        within(bar).getByRole('button', { name: '还原窗口' }),
      ).toBeInTheDocument(),
    );
    expect(api.window.onMaximizedChange).toHaveBeenCalledTimes(1);

    push?.(false);
    await waitFor(() =>
      expect(
        within(bar).getByRole('button', { name: '最大化窗口' }),
      ).toBeInTheDocument(),
    );
  });

  it('isMaximized 返回失败不更新按钮；点击遇到 rejected Promise 静默吞错', async () => {
    const api = installVt({
      window: {
        isMaximized: vi.fn(async () => ({
          ok: false as const,
          error: 'no window',
        })),
        minimize: vi.fn(() => Promise.reject(new Error('min'))),
        toggleMaximize: vi.fn(() => Promise.reject(new Error('max'))),
        close: vi.fn(() => Promise.reject(new Error('close'))),
      },
    });
    render(<WindowTitleBar />);
    const bar = screen.getByRole('banner', { name: '窗口标题栏' });
    await waitFor(() => expect(api.window.isMaximized).toHaveBeenCalled());
    expect(
      within(bar).getByRole('button', { name: '最大化窗口' }),
    ).toBeInTheDocument();
    for (const name of ['最小化窗口', '最大化窗口', '关闭窗口']) {
      fireEvent.click(within(bar).getByRole('button', { name }));
    }
    await waitFor(() => expect(api.window.close).toHaveBeenCalled());
    // 让 rejected Promise 的 catch 回调执行完，不出现未处理拒绝
    await Promise.resolve();
  });

  it('卸载后收到最大化推送不再更新状态', async () => {
    let push: ((value: boolean) => void) | undefined;
    installVt({
      window: {
        onMaximizedChange: vi.fn((listener: (value: boolean) => void) => {
          push = listener;
          return () => undefined;
        }),
      },
    });
    const view = render(<WindowTitleBar />);
    view.unmount();
    expect(() => push?.(true)).not.toThrow();
  });

  it('没有 window.vt 时点击按钮不抛错', () => {
    render(<WindowTitleBar />);
    const bar = screen.getByRole('banner', { name: '窗口标题栏' });
    expect(() => {
      for (const name of ['最小化窗口', '最大化窗口', '关闭窗口']) {
        fireEvent.click(within(bar).getByRole('button', { name }));
      }
    }).not.toThrow();
  });

  it('macOS 保留原生红绿灯，不渲染自绘按钮', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    installVt();
    render(<WindowTitleBar />);

    const bar = screen.getByRole('banner', { name: '窗口标题栏' });
    expect(within(bar).queryByRole('button')).toBeNull();
    expect(within(bar).getByText('声音训练')).toBeInTheDocument();
  });

  it('不把窗口标题暴露为标题层级，品牌图标与品牌标记对辅助技术隐藏', () => {
    render(<WindowTitleBar />);

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    const bar = screen.getByRole('banner', { name: '窗口标题栏' });
    const svg = bar.querySelector('svg');
    expect(svg).not.toBeNull();
    const brandMark = svg?.parentElement;
    expect(brandMark).toHaveAttribute('aria-hidden', 'true');
    expect(
      bar.querySelectorAll('[aria-hidden="true"]').length,
    ).toBeGreaterThanOrEqual(2);
  });
});
