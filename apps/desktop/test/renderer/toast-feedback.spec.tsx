import { Toaster } from '@/components/ui/sonner';
import { toast, ToastCard } from '@/components/ui/toast';
import { renderPage } from '@test/support/utils';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

function card(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="toast-card"]');
}

describe('手绘 Toast 提示卡', () => {
  it('ToastCard 是纸面手绘气泡：vt-sketch-host + wash/stroke 路径 + 消息文本', () => {
    renderPage(<ToastCard kind="success" message="已保存" />);
    const node = card();
    expect(node).not.toBeNull();
    expect(node).toHaveClass(
      'vt-sketch-host',
      'vt-sketch-tooltip',
      'vt-sketch-ink-accent',
    );
    const svg = node?.querySelector('svg.vt-sketch-svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(
      node?.querySelector('.vt-sketch-wash')?.getAttribute('d'),
    ).toBeTruthy();
    expect(
      node?.querySelector('.vt-sketch-stroke')?.getAttribute('d'),
    ).toBeTruthy();
    expect(node).toHaveTextContent('已保存');
  });

  it('四类提示按语气换墨色：info 用边框墨、warning 用强调墨、error 用危险墨', () => {
    const { rerender } = renderPage(<ToastCard kind="info" message="已取消" />);
    expect(card()).toHaveClass('vt-sketch-ink-border');
    expect(card()).toHaveTextContent('已取消');

    rerender(<ToastCard kind="warning" message="还没有路线" />);
    expect(card()).toHaveClass('vt-sketch-ink-accent');
    expect(card()).toHaveTextContent('还没有路线');

    rerender(<ToastCard kind="error" message="打开失败" />);
    expect(card()).toHaveClass('vt-sketch-ink-danger');
    expect(card()).toHaveTextContent('打开失败');
    expect(card()?.querySelector('svg.vt-sketch-svg')).not.toBeNull();
  });

  it('toast.success 经 sonner 自定义渲染出手绘提示卡', async () => {
    renderPage(<Toaster />);
    toast.success('已按当前分数重建全部日程（打卡记录保留）');

    expect(
      await screen.findByText('已按当前分数重建全部日程（打卡记录保留）'),
    ).toBeInTheDocument();
    const node = card();
    expect(node).not.toBeNull();
    expect(node).toHaveClass('vt-sketch-host', 'vt-sketch-tooltip');
    expect(node?.querySelector('svg.vt-sketch-svg')).not.toBeNull();
  });

  it('toast.error 同样走手绘卡片并带危险墨色', async () => {
    renderPage(<Toaster />);
    toast.error('导出失败：磁盘已满');

    expect(await screen.findByText('导出失败：磁盘已满')).toBeInTheDocument();
    expect(card()).toHaveClass('vt-sketch-ink-danger');
    expect(card()?.querySelector('svg.vt-sketch-svg')).not.toBeNull();
  });
});
