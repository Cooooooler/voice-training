import { LoadingState } from '@/components/ui/LoadingState';
import { Meter } from '@/components/ui/Meter';
import { Metric } from '@/components/ui/Metric';
import {
  DirectionalTransition,
  RevealTransition,
  SwapTransition,
  startDirectionalTransition,
} from '@/components/ui/Motion';
import { PageHeader } from '@/components/ui/PageHeader';
import { Section } from '@/components/ui/Section';
import { cn } from '@/lib/cn';
import { renderPage } from '@test/support/utils';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

describe('ui primitives', () => {
  it('cn 合并条件类名并按 Tailwind 冲突规则去重', () => {
    const hidden = false as boolean;
    expect(cn('px-2', hidden && 'hidden', 'px-4')).toBe('px-4');
    expect(cn('flex', ['items-center', undefined])).toBe('flex items-center');
  });

  it('Metric 组合原语渲染标签/数值/提示，并支持字号档位', () => {
    renderPage(
      <Metric.Root className="custom-surface" data-testid="metric">
        <Metric.Label>音高中位数</Metric.Label>
        <Metric.Value>198 Hz</Metric.Value>
        <Metric.Hint>P10 150 Hz · P90 262 Hz</Metric.Hint>
      </Metric.Root>,
    );
    const root = screen.getByTestId('metric');
    expect(root).toHaveClass('custom-surface');
    expect(root).toHaveAttribute('data-slot', 'metric');
    const value = screen.getByText('198 Hz');
    expect(value).toHaveClass('vt-num');
    expect(value.className).toContain(
      'text-[calc(18px*var(--vt-font-scale,1))]',
    );
    expect(screen.getByText('音高中位数').tagName).toBe('SPAN');
    expect(screen.getByText('P10 150 Hz · P90 262 Hz')).toHaveClass(
      'text-muted-foreground',
    );
  });

  it('Metric 支持 md 档位与自定义类名覆盖', () => {
    renderPage(
      <Metric.Root size="md">
        <Metric.Label className="text-destructive">峰值</Metric.Label>
        <Metric.Value className="text-primary">-6.1 dBFS</Metric.Value>
        <Metric.Hint className="text-muted-foreground">当前帧</Metric.Hint>
      </Metric.Root>,
    );
    const value = screen.getByText('-6.1 dBFS');
    expect(value.className).toContain(
      'text-[calc(22px*var(--vt-font-scale,1))]',
    );
    expect(value).toHaveClass('text-primary');
    expect(screen.getByText('峰值')).toHaveClass('text-destructive');
    expect(screen.getByText('当前帧')).toHaveClass('text-muted-foreground');
  });

  it('Section 自动把标题与 section 用 aria-labelledby 关联', () => {
    renderPage(
      <Section.Root data-testid="section">
        <Section.Title>谐波</Section.Title>
        <Section.Content className="content-extra">
          <span>内容</span>
        </Section.Content>
      </Section.Root>,
    );
    const section = screen.getByTestId('section');
    const heading = screen.getByRole('heading', { name: '谐波' });
    expect(section).toHaveAttribute('aria-labelledby', heading.id);
    expect(heading).toHaveAttribute('id');
    expect(heading).toHaveClass('vt-display');
    expect(screen.getByText('内容').parentElement).toHaveClass('content-extra');
  });

  it('Section.Title 支持自定义标题级别，脱离 Root 时抛出明确错误', () => {
    renderPage(
      <Section.Root>
        <Section.Title level={2} className="mt-1">
          自定义级别
        </Section.Title>
      </Section.Root>,
    );
    const heading = screen.getByRole('heading', {
      level: 2,
      name: '自定义级别',
    });
    expect(heading).toBeInTheDocument();
    expect(heading).toHaveClass('mt-1');

    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Section.Title>孤立标题</Section.Title>)).toThrow(
      'Section.Title 必须在 <Section.Root> 内使用',
    );
    spy.mockRestore();
  });

  it('Meter 横向读数：role=meter、aria 数值、填充比例与峰值标记', () => {
    renderPage(
      <Meter
        value={50}
        label="实时基频"
        valueText="198 Hz"
        track="#eeeeee"
        fill="#123456"
        marker={80}
        markerColor="#999999"
        className="h-[12px]"
      />,
    );
    const meter = screen.getByRole('meter', { name: '实时基频' });
    expect(meter).toHaveAttribute('aria-valuemin', '0');
    expect(meter).toHaveAttribute('aria-valuemax', '100');
    expect(meter).toHaveAttribute('aria-valuenow', '50');
    expect(meter).toHaveAttribute('aria-valuetext', '198 Hz');
    expect(meter).toHaveAttribute('data-orientation', 'horizontal');
    expect(meter.tagName).toBe('METER');
    const visual = meter.previousElementSibling as HTMLElement;
    expect(visual).toHaveAttribute('data-slot', 'meter-visual');
    expect(visual).toHaveAttribute('aria-hidden', 'true');
    expect(visual.style.background).toBe('rgb(238, 238, 238)');
    expect(visual.style.borderRadius).toBe('6px');
    const fill = visual.querySelector<HTMLElement>('[data-slot="meter-fill"]');
    expect(fill?.style.width).toBe('100%');
    expect(fill?.style.height).toBe('100%');
    expect(fill?.style.borderRadius).toBe('6px');
    expect(fill?.style.transformOrigin).toBe('left');
    expect(fill?.style.transform).toBe('scaleX(0.5)');
    expect(fill?.style.transition).toBe('');
    const marker = visual.querySelector<HTMLElement>(
      '[data-slot="meter-marker"]',
    );
    expect(marker?.style.left).toContain('80%');
    expect(marker?.style.width).toBe('2px');
  });

  it('Meter 默认填充与标记颜色来自主题变量', () => {
    renderPage(<Meter value={30} label="默认配色" marker={60} />);
    const meter = screen.getByRole('meter', { name: '默认配色' });
    const visual = meter.previousElementSibling as HTMLElement;
    const fill = visual.querySelector<HTMLElement>('[data-slot="meter-fill"]');
    expect(fill?.style.background).toContain('var(--primary)');
    const marker = visual.querySelector<HTMLElement>(
      '[data-slot="meter-marker"]',
    );
    expect(marker?.style.background).toContain('var(--muted-foreground)');

    renderPage(
      <Meter value={40} label="纵向默认配色" orientation="vertical" />,
    );
    const vertical = screen.getByRole('meter', { name: '纵向默认配色' });
    const verticalVisual = vertical.previousElementSibling as HTMLElement;
    const verticalFill = verticalVisual.querySelector<HTMLElement>(
      '[data-slot="meter-fill"]',
    );
    expect(verticalFill?.style.background).toContain('var(--primary)');
    expect(verticalFill?.style.transform).toBe('scaleY(0.4)');
  });

  it('Meter 空读数与实时过渡：无值时归零，live 只过渡 transform', () => {
    renderPage(<Meter value={null} label="峰值" live />);
    const meter = screen.getByRole('meter', { name: '峰值' });
    expect(meter).toHaveAttribute('aria-valuenow', '0');
    expect(meter).toHaveAttribute('aria-valuetext', '暂无读数');
    const visual = meter.previousElementSibling as HTMLElement;
    const fill = visual.querySelector<HTMLElement>('[data-slot="meter-fill"]');
    expect(fill?.style.width).toBe('100%');
    expect(fill?.style.transform).toBe('scaleX(0)');
    expect(fill?.style.transition).toContain('transform 120ms linear');
    expect(fill?.style.transition).not.toContain('width');
    expect(visual.querySelector('[data-slot="meter-marker"]')).toBeNull();
  });

  it('Meter 数值钳制、百分比缺省文本与纵向柱形', () => {
    const first = renderPage(<Meter value={150} label="超界" />);
    const clamped = screen.getByRole('meter', { name: '超界' });
    expect(clamped).toHaveAttribute('aria-valuenow', '100');
    expect(clamped).toHaveAttribute('aria-valuetext', '100%');
    first.unmount();

    const second = renderPage(<Meter value={-5} label="负值" />);
    expect(screen.getByRole('meter', { name: '负值' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    );
    second.unmount();

    renderPage(
      <Meter
        value={40}
        label="H1 谐波"
        orientation="vertical"
        fill="#abcdef"
        radius={8}
        live
        marker={50}
        markerColor="#222222"
      />,
    );
    const vertical = screen.getByRole('meter', { name: 'H1 谐波' });
    expect(vertical).toHaveAttribute('data-orientation', 'vertical');
    const visual = vertical.previousElementSibling as HTMLElement;
    expect(visual.style.borderRadius).toBe('8px');
    const fill = visual.querySelector<HTMLElement>('[data-slot="meter-fill"]');
    expect(fill?.style.width).toBe('100%');
    expect(fill?.style.height).toBe('100%');
    expect(fill?.style.borderRadius).toBe('');
    expect(fill?.style.transformOrigin).toBe('bottom');
    expect(fill?.style.transform).toBe('scaleY(0.4)');
    expect(fill?.style.transition).toContain('transform 120ms linear');
    expect(fill?.style.transition).not.toContain('height');
    const marker = visual.querySelector<HTMLElement>(
      '[data-slot="meter-marker"]',
    );
    expect(marker?.style.background).toBe('rgb(34, 34, 34)');
  });

  it('LoadingState 暴露 status 语义并支持自定义 label 与行数', () => {
    const first = renderPage(<LoadingState />);
    const status = screen.getByRole('status', { name: '加载中' });
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveClass('flex');
    expect(status.querySelectorAll('[data-slot="skeleton"]').length).toBe(9);
    first.unmount();

    renderPage(<LoadingState label="读取中" rows={2} className="extra" />);
    const custom = screen.getByRole('status', { name: '读取中' });
    expect(custom).toHaveClass('extra');
    expect(custom.querySelectorAll('[data-slot="skeleton"]').length).toBe(5);
  });
});

describe('PageHeader', () => {
  it('渲染标题、副标题与操作区', () => {
    renderPage(
      <PageHeader
        title="今日"
        subTitle="第 2 周 · 放松与感知"
        extra={<button type="button">开始练习</button>}
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: '今日' })).toHaveClass(
      'vt-display',
    );
    expect(screen.getByText('第 2 周 · 放松与感知')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '开始练习' }),
    ).toBeInTheDocument();
  });

  it('允许省略副标题与操作区', () => {
    const minimal = renderPage(<PageHeader title="进度" />);
    expect(
      screen.getByRole('heading', { level: 1, name: '进度' }),
    ).toBeInTheDocument();
    expect(minimal.container.querySelector('header > div > p')).toBeNull();
  });
});

describe('动效原语', () => {
  it('RevealTransition 与 SwapTransition 正常渲染子节点', () => {
    renderPage(
      <RevealTransition>
        <span>揭示内容</span>
      </RevealTransition>,
    );
    expect(screen.getByText('揭示内容')).toBeInTheDocument();

    renderPage(
      <SwapTransition>
        <span>替换面板</span>
      </SwapTransition>,
    );
    expect(screen.getByText('替换面板')).toBeInTheDocument();
  });

  it('DirectionalTransition 为前进与后退导航渲染子节点', () => {
    renderPage(
      <DirectionalTransition>
        <span>某一天的安排</span>
      </DirectionalTransition>,
    );

    expect(screen.getByText('某一天的安排')).toBeInTheDocument();
  });

  it('startDirectionalTransition 在一次更新中执行回调', () => {
    const update = vi.fn();
    startDirectionalTransition('nav-forward', update);
    expect(update).toHaveBeenCalledTimes(1);

    startDirectionalTransition('nav-back', update);
    expect(update).toHaveBeenCalledTimes(2);
  });
});
