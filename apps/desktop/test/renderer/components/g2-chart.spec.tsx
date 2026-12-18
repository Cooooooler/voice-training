import { G2Chart } from '@/components/charts/G2Chart';
import type { G2Spec } from '@antv/g2';
import { renderPage } from '@test/support/utils';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

function barSpec(x: string, y: number): G2Spec {
  return {
    type: 'view',
    children: [
      {
        type: 'interval',
        data: [{ x, y }],
        encode: { x: 'x', y: 'y' },
        style: { fill: '#8f8ff0' },
      },
    ],
  };
}

describe('G2Chart', () => {
  it('挂载后把 spec 渲染成 SVG，并带可访问名称', async () => {
    const { container } = renderPage(
      <G2Chart spec={barSpec('H1', -14.3)} ariaLabel="谐波柱图" height={160} />,
    );
    const host = screen.getByRole('figure', { name: '谐波柱图' });
    expect(host).toHaveStyle({ height: '160px' });
    await waitFor(() => {
      expect(host.querySelector('svg')).not.toBeNull();
    });
    expect(await screen.findByText('H1')).toBeInTheDocument();
    expect(container.querySelectorAll('svg').length).toBeGreaterThan(0);
  });

  it('spec 引用变化时重建图表，卸载后清空容器', async () => {
    const { rerender, unmount } = renderPage(
      <G2Chart spec={barSpec('H1', -14.3)} ariaLabel="柱图" height={120} />,
    );
    await screen.findByText('H1');
    rerender(
      <G2Chart spec={barSpec('H2', -9)} ariaLabel="柱图" height={120} />,
    );
    expect(await screen.findByText('H2')).toBeInTheDocument();
    const host = screen.getByRole('figure', { name: '柱图' });
    await waitFor(() => {
      expect(host.querySelector('svg')).not.toBeNull();
    });
    unmount();
    expect(host.querySelector('svg')).toBeNull();
  });

  it('不传 height 时由容器样式决定尺寸', async () => {
    const { container } = render(
      <G2Chart
        spec={barSpec('H3', -20)}
        ariaLabel="比例图"
        style={{ aspectRatio: '12 / 7' }}
      />,
    );
    const host = screen.getByRole('figure', { name: '比例图' });
    expect(host.style.aspectRatio).toBe('12 / 7');
    expect(host.style.height).toBe('');
    expect(container).toBeTruthy();
  });
});
