import { buildG2Theme, type G2Palette } from '@/theme';
import type { G2Spec } from '@antv/g2';
import { describe, expect, it } from 'vitest';

const PALETTE: G2Palette = {
  fontFamily: 'system-ui, sans-serif',
  colorText: '#eceaf3',
  colorTextSecondary: '#a5a2b3',
  colorTextTertiary: '#7b7887',
  colorBorder: '#3a3846',
  colorBorderSecondary: '#2c2a35',
};

describe('buildG2Theme', () => {
  it('浅色挂 classic，文字与网格取传入的 token', () => {
    const theme = buildG2Theme('light', PALETTE);
    expect(theme.type).toBe('classic');
    expect(theme.axis.arrow).toBe(false);
    expect(theme.axis.labelAlign).toBe('horizontal');
    expect(theme.axis.labelFill).toBe(PALETTE.colorTextTertiary);
    expect(theme.axis.labelFontFamily).toBe(PALETTE.fontFamily);
    expect(theme.axis.gridStroke).toBe(PALETTE.colorBorderSecondary);
    expect(theme.legendCategory.itemLabelFill).toBe(PALETTE.colorTextSecondary);
    expect(theme.label.fill).toBe(PALETTE.colorTextSecondary);
  });

  it('深色挂 classicDark，且不写死固定颜色', () => {
    const light = buildG2Theme('light', PALETTE);
    const dark = buildG2Theme('dark', {
      ...PALETTE,
      colorTextTertiary: '#111111',
    });
    expect(dark.type).toBe('classicDark');
    expect(dark.axis.arrow).toBe(false);
    expect(dark.axis.labelAlign).toBe('horizontal');
    expect(dark.axis.labelFill).toBe('#111111');
    expect(dark.axis.labelFill).not.toBe(light.axis.labelFill);
  });

  it('主题可直接作为 G2 spec 的 theme 使用', () => {
    const spec: G2Spec = {
      type: 'view',
      theme: buildG2Theme('dark', PALETTE),
      children: [],
    };
    expect(spec.theme).toBeTruthy();
  });

  it('轴标签不透明度为 1，避免默认 alpha 把 token 颜色再次压暗', () => {
    const theme = buildG2Theme('dark', PALETTE);
    expect(theme.axis.labelOpacity).toBe(1);
    expect(theme.axis.gridStrokeOpacity).toBe(1);
    expect(theme.axis.labelFontSize).toBe(11);
    expect(theme.legendCategory.itemLabelFillOpacity).toBe(1);
    expect(theme.label.fillOpacity).toBe(1);
  });
});
