import { LoadingState } from '@/components/ui/LoadingState';
import { Meter } from '@/components/ui/Meter';
import { Metric } from '@/components/ui/Metric';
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
    expect(root.style.borderRadius).toBe('14px');
    const value = screen.getByText('198 Hz');
    expect(value.style.fontFamily).toContain('ui-monospace');
    expect(value.style.fontSize).toBe('16px');
    expect(value.style.fontWeight).toBe('600');
    expect(screen.getByText('音高中位数')).toHaveStyle({ fontSize: '12px' });
    expect(screen.getByText('P10 150 Hz · P90 262 Hz')).toHaveStyle({
      fontSize: '12px',
    });
  });

  it('Metric 支持 md 档位与自定义提示语义', () => {
    renderPage(
      <Metric.Root size="md">
        <Metric.Label type="danger">峰值</Metric.Label>
        <Metric.Value style={{ color: 'red' }}>-6.1 dBFS</Metric.Value>
        <Metric.Hint type="warning">当前帧</Metric.Hint>
      </Metric.Root>,
    );
    const value = screen.getByText('-6.1 dBFS');
    expect(value.style.fontSize).toBe('20px');
    expect(value.style.color).toBe('red');
    expect(screen.getByText('峰值')).toHaveClass('ant-typography-danger');
    expect(screen.getByText('当前帧')).toHaveClass('ant-typography-warning');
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
    expect(heading.style.margin).toBe('0px');
    expect(screen.getByText('内容').parentElement).toHaveClass('content-extra');
  });

  it('Section.Title 支持自定义标题级别，脱离 Root 时抛出明确错误', () => {
    renderPage(
      <Section.Root>
        <Section.Title level={2} style={{ marginTop: '4px' }}>
          自定义级别
        </Section.Title>
      </Section.Root>,
    );
    const heading = screen.getByRole('heading', {
      level: 2,
      name: '自定义级别',
    });
    expect(heading).toBeInTheDocument();
    expect(heading.style.marginTop).toBe('4px');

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
    expect(visual.style.background).not.toBe('');
    expect(visual.style.borderRadius).toBe('6px');
    const fill = visual.querySelector<HTMLElement>('[data-slot="meter-fill"]');
    expect(fill?.style.width).toBe('50%');
    expect(fill?.style.height).toBe('100%');
    expect(fill?.style.borderRadius).toBe('6px');
    const marker = visual.querySelector<HTMLElement>(
      '[data-slot="meter-marker"]',
    );
    expect(marker?.style.left).toContain('80%');
    expect(marker?.style.width).toBe('2px');
  });

  it('Meter 空读数与实时过渡：无值时归零，按方向生成 transition', () => {
    renderPage(<Meter value={null} label="峰值" live />);
    const meter = screen.getByRole('meter', { name: '峰值' });
    expect(meter).toHaveAttribute('aria-valuenow', '0');
    expect(meter).toHaveAttribute('aria-valuetext', '暂无读数');
    const visual = meter.previousElementSibling as HTMLElement;
    const fill = visual.querySelector<HTMLElement>('[data-slot="meter-fill"]');
    expect(fill?.style.width).toBe('0%');
    expect(fill?.style.transition).toContain('width 120ms linear');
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
    expect(fill?.style.height).toBe('40%');
    expect(fill?.style.borderRadius).toBe('');
    expect(fill?.style.transition).toContain('height 120ms linear');
    const marker = visual.querySelector<HTMLElement>(
      '[data-slot="meter-marker"]',
    );
    expect(marker?.style.background).toBe('rgb(34, 34, 34)');
  });

  it('LoadingState 暴露 status 语义并支持自定义 label 与行数', () => {
    const first = renderPage(<LoadingState />);
    const status = screen.getByRole('status', { name: '加载中' });
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveClass('block');
    expect(status.querySelectorAll('li').length).toBeGreaterThan(0);
    first.unmount();

    renderPage(<LoadingState label="读取中" rows={2} className="extra" />);
    const custom = screen.getByRole('status', { name: '读取中' });
    expect(custom).toHaveClass('extra');
  });
});
