import WindowTitleBar from '@/components/ui/WindowTitleBar';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

describe('WindowTitleBar', () => {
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

  it('不包含交互控件，也不把窗口标题暴露为标题层级', () => {
    render(<WindowTitleBar />);

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('装饰性图标与分隔点对辅助技术隐藏', () => {
    render(<WindowTitleBar />);

    const bar = screen.getByRole('banner', { name: '窗口标题栏' });
    const svg = bar.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    const brandMark = svg?.parentElement;
    expect(brandMark).toHaveAttribute('aria-hidden', 'true');
    const decoratives = bar.querySelectorAll('[aria-hidden="true"]');
    expect(decoratives.length).toBeGreaterThanOrEqual(2);
  });
});
