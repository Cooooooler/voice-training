import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderPage } from '../test/utils';
import DimBars from './DimBars';

const LABELS = ['共鸣/音色', '音高', '语调旋律', '咬字口型', '舒适与耐力'];

function valueOf(label: string): string {
  const row = screen.getByText(label).parentElement;
  return row?.lastElementChild?.textContent ?? '';
}

describe('DimBars', () => {
  it('renders all five dimension labels and treats missing scores as 0', () => {
    const { container } = renderPage(
      <DimBars scores={{ size: 40, pitch: 65 }} prev={null} mode="light" />,
    );

    for (const label of LABELS) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(valueOf('共鸣/音色')).toBe('40');
    expect(valueOf('音高')).toBe('65');
    expect(valueOf('语调旋律')).toBe('0');
    expect(valueOf('咬字口型')).toBe('0');
    expect(valueOf('舒适与耐力')).toBe('0');
    expect(container.textContent).not.toContain('↑');
    expect(container.textContent).not.toContain('↓');
  });

  it('shows ↑diff when prev is lower and ↓diff when prev is higher', () => {
    renderPage(
      <DimBars
        scores={{ size: 80, pitch: 65.4, melody: 50, artic: 40, comfort: 70 }}
        prev={{ size: 60, pitch: 50, melody: 70, artic: 45 }}
        mode="light"
      />,
    );

    expect(valueOf('共鸣/音色')).toBe('80 ↑20');
    expect(valueOf('音高')).toBe('65.4 ↑15');
    expect(valueOf('语调旋律')).toBe('50 ↓20');
    expect(valueOf('咬字口型')).toBe('40 ↓5');
    expect(valueOf('舒适与耐力')).toBe('70');
  });

  it('shows no arrow when prev equals current scores', () => {
    const { container } = renderPage(
      <DimBars
        scores={{ size: 50, pitch: 40, melody: 30, artic: 20, comfort: 60 }}
        prev={{ size: 50, pitch: 40, melody: 30, artic: 20, comfort: 60 }}
        mode="light"
      />,
    );

    expect(valueOf('共鸣/音色')).toBe('50');
    expect(valueOf('音高')).toBe('40');
    expect(valueOf('语调旋律')).toBe('30');
    expect(valueOf('咬字口型')).toBe('20');
    expect(valueOf('舒适与耐力')).toBe('60');
    expect(container.textContent).not.toContain('↑');
    expect(container.textContent).not.toContain('↓');
  });

  it('shows no arrow when the rounded delta is zero', () => {
    const { container } = renderPage(
      <DimBars
        scores={{ size: 50.4, pitch: 49.6, melody: 50, artic: 50, comfort: 50 }}
        prev={{ size: 50, pitch: 50, melody: 50.4, artic: 49.6, comfort: 50 }}
        mode="light"
      />,
    );

    expect(valueOf('共鸣/音色')).toBe('50.4');
    expect(valueOf('音高')).toBe('49.6');
    expect(valueOf('语调旋律')).toBe('50');
    expect(valueOf('咬字口型')).toBe('50');
    expect(valueOf('舒适与耐力')).toBe('50');
    expect(container.textContent).not.toContain('↑');
    expect(container.textContent).not.toContain('↓');
  });
});
