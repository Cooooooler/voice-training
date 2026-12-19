import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import {
  sketchCheckPath,
  SketchLayer,
  splitWidthClass,
} from '@/components/ui/sketch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

function strokePath(container: HTMLElement): string {
  const stroke = container.querySelector('.vt-sketch-stroke');
  expect(stroke).not.toBeNull();
  return stroke?.getAttribute('d') ?? '';
}

describe('手绘笔触层', () => {
  it('Button 渲染 aria-hidden 的手绘 svg 且 role=button 仍可按压', () => {
    const onClick = vi.fn();
    const { container } = renderPage(<Button onClick={onClick}>保存</Button>);
    const button = screen.getByRole('button', { name: '保存' });
    expect(button).toHaveClass('vt-sketch-host');
    const svg = button.querySelector('svg.vt-sketch-svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg?.querySelector('.vt-sketch-wash')).not.toBeNull();
    expect(strokePath(container).length).toBeGreaterThan(0);
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('Button 禁用时鼠标指针显示禁止效果并保留可命中区域', () => {
    renderPage(<Button disabled>提交</Button>);
    const button = screen.getByRole('button', { name: '提交' });
    expect(button).toBeDisabled();
    expect(button).toHaveClass('disabled:cursor-not-allowed');
    expect(button.className).not.toContain('disabled:pointer-events-none');
  });

  it('Button link 变体不叠加手绘 svg', () => {
    renderPage(<Button variant="link">了解更多</Button>);
    const link = screen.getByRole('button', { name: '了解更多' });
    expect(link.querySelector('.vt-sketch-svg')).toBeNull();
  });

  it('Checkbox 切换时 data-state=checked 并出现手绘对勾', () => {
    renderPage(<Checkbox aria-label="记住我" />);
    const checkbox = screen.getByRole('checkbox', { name: '记住我' });
    expect(checkbox).toHaveAttribute('data-slot', 'checkbox');
    expect(checkbox).toHaveAttribute('data-state', 'unchecked');
    expect(checkbox).toHaveClass('vt-sketch-host', 'vt-sketch-ink-border');
    expect(checkbox.querySelector('svg.vt-sketch-svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(checkbox.querySelector('.vt-sketch-wash')).not.toBeNull();
    expect(checkbox.querySelector('.vt-sketch-stroke')).not.toBeNull();
    expect(checkbox.querySelector('.vt-sketch-check')).toBeNull();

    fireEvent.click(checkbox);
    expect(checkbox).toHaveAttribute('data-state', 'checked');
    const checkSvg = checkbox.querySelector('svg.vt-sketch-check-svg');
    expect(checkSvg).not.toBeNull();
    expect(checkSvg).toHaveAttribute('aria-hidden', 'true');
    const check = checkSvg?.querySelector('path.vt-sketch-check');
    expect(check).not.toBeNull();
    const d = check?.getAttribute('d') ?? '';
    expect(d.length).toBeGreaterThan(0);
    expect(d).toBe(sketchCheckPath(12, 12));

    fireEvent.click(checkbox);
    expect(checkbox).toHaveAttribute('data-state', 'unchecked');
    expect(checkbox.querySelector('.vt-sketch-check')).toBeNull();
  });

  it('Checkbox 可用键盘 Space 切换，role=checkbox 保持不变', async () => {
    const user = userEvent.setup();
    renderPage(<Checkbox aria-label="键盘切换" />);
    const checkbox = screen.getByRole('checkbox', { name: '键盘切换' });
    expect(checkbox).toHaveRole('checkbox');
    checkbox.focus();
    await user.keyboard(' ');
    expect(checkbox).toHaveAttribute('data-state', 'checked');
    expect(checkbox.querySelector('.vt-sketch-check')).not.toBeNull();
    await user.keyboard(' ');
    expect(checkbox).toHaveAttribute('data-state', 'unchecked');
    expect(checkbox.querySelector('.vt-sketch-check')).toBeNull();
  });

  it('interactive 的 SketchLayer 在 pointerenter 后 path d 改变，非 interactive 不变', () => {
    const { container } = renderPage(
      <div>
        <button
          type="button"
          data-testid="interactive"
          className="vt-sketch-host"
        >
          <SketchLayer seed={11} interactive />
        </button>
        <button type="button" data-testid="static" className="vt-sketch-host">
          <SketchLayer seed={11} />
        </button>
      </div>,
    );
    const interactive = screen.getByTestId('interactive');
    const staticHost = screen.getByTestId('static');
    const initialInteractive = strokePath(interactive);
    const initialStatic = strokePath(staticHost);
    expect(initialInteractive.length).toBeGreaterThan(0);
    expect(initialInteractive).toBe(initialStatic);

    fireEvent.pointerEnter(interactive);
    expect(strokePath(interactive)).not.toBe(initialInteractive);

    fireEvent.pointerDown(interactive);
    const afterDown = strokePath(interactive);
    expect(afterDown).not.toBe(initialInteractive);

    fireEvent.pointerEnter(staticHost);
    fireEvent.pointerDown(staticHost);
    expect(strokePath(staticHost)).toBe(initialStatic);
    expect(container.querySelectorAll('.vt-sketch-svg')).toHaveLength(2);
  });

  it('固定 seed 的 SketchLayer 重渲染时路径稳定，wash 仅在开启时出现', () => {
    const { container, rerender } = renderPage(
      <div className="vt-sketch-host">
        <SketchLayer shape="ellipse" seed={42} />
      </div>,
    );
    const before = strokePath(container);
    expect(before.length).toBeGreaterThan(0);
    expect(container.querySelector('.vt-sketch-wash')).toBeNull();

    rerender(
      <div className="vt-sketch-host">
        <SketchLayer shape="ellipse" seed={42} wash />
      </div>,
    );
    expect(strokePath(container)).toBe(before);
    const wash = container.querySelector('.vt-sketch-wash');
    expect(wash).not.toBeNull();
    expect(wash?.getAttribute('d')).toBe(before);
  });

  it('SketchLayer 支持 check/scribble/line 形状，竖线与横线路径不同', () => {
    renderPage(
      <div>
        <div data-testid="check" className="vt-sketch-host">
          <SketchLayer shape="check" seed={21} />
        </div>
        <div data-testid="scribble" className="vt-sketch-host">
          <SketchLayer shape="scribble" seed={21} />
        </div>
        <div data-testid="hline" className="vt-sketch-host">
          <SketchLayer shape="line" seed={21} at={0.25} />
        </div>
        <div data-testid="vline" className="vt-sketch-host">
          <SketchLayer shape="line" seed={21} vertical at={0.25} />
        </div>
        <div data-testid="vline-bottom" className="vt-sketch-host">
          <SketchLayer shape="line" seed={21} vertical at={0.9} />
        </div>
      </div>,
    );
    const check = strokePath(screen.getByTestId('check'));
    const scribble = strokePath(screen.getByTestId('scribble'));
    const hline = strokePath(screen.getByTestId('hline'));
    const vline = strokePath(screen.getByTestId('vline'));
    const vlineBottom = strokePath(screen.getByTestId('vline-bottom'));
    for (const d of [check, scribble, hline, vline, vlineBottom]) {
      expect(d.length).toBeGreaterThan(0);
    }
    expect(new Set([check, scribble, hline, vline]).size).toBe(4);
    expect(vlineBottom).not.toBe(vline);
  });
  it('reduced-motion 下 interactive 的 SketchLayer 不因 pointerenter 重绘', () => {
    const original = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    });
    try {
      renderPage(
        <div className="vt-sketch-host" data-testid="host">
          <SketchLayer shape="rect" seed={5} interactive />
        </div>,
      );
      const host = screen.getByTestId('host');
      const before = strokePath(host);
      expect(before.length).toBeGreaterThan(0);
      fireEvent.pointerEnter(host);
      fireEvent.pointerDown(host);
      expect(strokePath(host)).toBe(before);
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        configurable: true,
        value: original,
      });
    }
  });

  it('SketchLayer 按宿主实测尺寸量出 viewBox，并在尺寸变化时重算路径', () => {
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({
        width: 200,
        height: 40,
        top: 0,
        left: 0,
        right: 200,
        bottom: 40,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect);
    try {
      const { container, rerender } = renderPage(
        <div className="vt-sketch-host">
          <SketchLayer shape="line" seed={9} />
        </div>,
      );
      const svg = container.querySelector('svg.vt-sketch-svg');
      expect(svg).toHaveAttribute('viewBox', '0 0 200 40');
      const wide = strokePath(container);
      expect(wide.length).toBeGreaterThan(0);
      spy.mockReturnValue({
        width: 80,
        height: 24,
        top: 0,
        left: 0,
        right: 80,
        bottom: 24,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect);
      rerender(
        <div className="vt-sketch-host">
          <SketchLayer shape="line" seed={9} />
        </div>,
      );
      expect(container.querySelector('svg.vt-sketch-svg')).toHaveAttribute(
        'viewBox',
        '0 0 80 24',
      );
      expect(strokePath(container)).not.toBe(wide);
    } finally {
      spy.mockRestore();
    }
  });

  it('splitWidthClass 把宽度工具类挪到宿主，其余类保留给控件', () => {
    expect(splitWidthClass('w-[140px] mt-2 px-3')).toEqual({
      host: 'w-[140px]',
      field: 'mt-2 px-3',
    });
    expect(splitWidthClass('min-w-[120px] px-2')).toEqual({
      host: 'min-w-[120px]',
      field: 'px-2',
    });
    expect(splitWidthClass('w-full')).toEqual({ host: 'w-full', field: '' });
    expect(splitWidthClass('px-2 text-sm')).toEqual({
      host: '',
      field: 'px-2 text-sm',
    });
  });
  it('sketchCheckPath 固定 seed 时路径确定、换 seed 时换一笔', () => {
    const a = sketchCheckPath(14, 14);
    const b = sketchCheckPath(14, 14, 7);
    const c = sketchCheckPath(14, 14, 8);
    expect(a.length).toBeGreaterThan(0);
    expect(a).toBe(b);
    expect(c).not.toBe(a);
  });

  it('Progress 的填充指示条用 SketchLayer 路径随 value 平移并承接颜色', () => {
    const { rerender } = renderPage(
      <Progress
        value={40}
        aria-label="手绘进度"
        indicatorStyle={{ background: 'var(--primary)' }}
      />,
    );
    const bar = screen.getByRole('progressbar', { name: '手绘进度' });
    const indicator = bar.querySelector<HTMLElement>(
      '[data-slot="progress-indicator"]',
    );
    expect(indicator).toHaveClass('vt-sketch-host', 'vt-sketch-fill-bar');
    const trackSvg = bar.querySelector('svg.vt-sketch-svg');
    expect(trackSvg).not.toBeNull();
    const fillSvg = indicator?.querySelector('svg.vt-sketch-svg');
    expect(fillSvg).not.toBeNull();
    expect(fillSvg).not.toBe(trackSvg);
    expect(fillSvg).toHaveAttribute('aria-hidden', 'true');
    const wash = indicator?.querySelector('.vt-sketch-wash');
    expect(wash).not.toBeNull();
    expect(wash?.getAttribute('d')?.length ?? 0).toBeGreaterThan(0);
    expect(indicator?.style.getPropertyValue('--vt-sketch-fill')).toBe(
      'var(--primary)',
    );
    expect(indicator?.style.transform).toBe('translateX(-60%)');
    expect(indicator?.querySelector('.vt-sketch-wash')?.getAttribute('d')).toBe(
      wash?.getAttribute('d'),
    );

    rerender(
      <Progress
        value={75}
        aria-label="手绘进度"
        indicatorStyle={{ background: 'var(--primary)' }}
      />,
    );
    const moved = screen
      .getByRole('progressbar', { name: '手绘进度' })
      .querySelector<HTMLElement>('[data-slot="progress-indicator"]');
    expect(moved?.style.transform).toBe('translateX(-25%)');
    expect(moved?.querySelector('.vt-sketch-wash')?.getAttribute('d')).toBe(
      wash?.getAttribute('d'),
    );
  });

  it('Table 的每个数据单元格用底部手绘线分隔，TableRow 仍去掉直边', () => {
    const { container } = renderPage(
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>日期</TableHead>
            <TableHead>完成</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>2026-01-05</TableCell>
            <TableCell>2/3</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    const rows = container.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveClass('vt-sketch-row', 'border-0');
    // 直边 border-b 属 utilities 层会压过组件层的 border-bottom:0，必须不存在
    expect(rows[0]).not.toHaveClass('border-b');
    expect(container.querySelector('thead')).not.toHaveAttribute(
      'class',
      expect.stringContaining('border-b'),
    );
    const cells = Array.from(rows[0].querySelectorAll('td'));
    expect(cells).toHaveLength(2);
    for (const cell of cells) {
      expect(cell).toHaveClass('vt-sketch-host', 'vt-sketch-ink-border');
      const svg = cell.querySelector('svg.vt-sketch-svg');
      expect(svg).not.toBeNull();
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      const line = cell.querySelector('.vt-sketch-stroke');
      expect(line?.getAttribute('d')?.length ?? 0).toBeGreaterThan(0);
      expect(cell.querySelector('.vt-sketch-wash')).toBeNull();
      expect(cell.textContent).toContain(
        cell === cells[0] ? '2026-01-05' : '2/3',
      );
    }
  });

  it('TooltipContent 是手绘气泡：纸面铺底 + 墨色描边，文字仍可读', async () => {
    const user = userEvent.setup();
    renderPage(
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger>悬停目标</TooltipTrigger>
          <TooltipContent>手绘提示</TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );
    await user.hover(screen.getByText('悬停目标'));
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveClass(
      'vt-sketch-host',
      'vt-sketch-ink-border',
      'vt-sketch-tooltip',
    );
    const svg = tip.querySelector('svg.vt-sketch-svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(
      tip.querySelector('.vt-sketch-wash')?.getAttribute('d'),
    ).toBeTruthy();
    expect(
      tip.querySelector('.vt-sketch-stroke')?.getAttribute('d'),
    ).toBeTruthy();
    expect(tip).toHaveTextContent('手绘提示');
  });
});
