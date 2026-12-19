import type { ColorMode, G2Palette } from '@/theme/tokens';
import { Classic, Dark } from '@antv/g2';

export type { G2Palette } from '@/theme/tokens';

/** buildG2Theme 的返回：已含内置主题默认值，同时保留局部覆盖字段的强类型。 */
export interface BuiltG2Theme extends Record<string, unknown> {
  type: 'classic' | 'classicDark';
  axis: Record<string, unknown>;
  legendCategory: Record<string, unknown>;
  label: Record<string, unknown>;
}

/**
 * AntV G2 v5 主题：以内置 classic / classicDark 为底，再覆盖 token 派生的
 * 坐标轴、图例、标签颜色。G2 的 ClassicDark 对 options 只做浅合并，直接传局部
 * axis 会把默认的 arrow:false / labelAlign:'horizontal' 顶掉（深色下轴出现箭头、
 * 刻度文字竖排），所以这里先用 Dark() 深合并出完整主题再交给 G2。
 */
export function buildG2Theme(mode: ColorMode, token: G2Palette): BuiltG2Theme {
  const overrides = {
    axis: {
      labelFill: token.colorTextTertiary,
      labelOpacity: 1,
      labelFontSize: 11,
      labelFontFamily: token.fontFamily,
      gridStroke: token.colorBorderSecondary,
      gridStrokeOpacity: 1,
      titleFill: token.colorTextSecondary,
      titleFontSize: 11,
    },
    legendCategory: {
      itemLabelFill: token.colorTextSecondary,
      itemLabelFillOpacity: 1,
      itemLabelFontSize: 11,
    },
    label: {
      fill: token.colorTextSecondary,
      fillOpacity: 1,
      fontSize: 11,
    },
  };
  if (mode === 'dark') {
    return {
      ...Dark(overrides),
      category10: 'category10',
      category20: 'category20',
      type: 'classicDark' as const,
    } as BuiltG2Theme;
  }
  return { ...Classic(overrides), type: 'classic' as const } as BuiltG2Theme;
}
