import type { ColorMode } from './tokens';

/** G2 主题用到的 antd token 子集；theme.useToken() 的返回值可直接传入。 */
export interface G2Palette {
  fontFamily: string;
  colorText: string;
  colorTextSecondary: string;
  colorTextTertiary: string;
  colorBorder: string;
  colorBorderSecondary: string;
}

/**
 * AntV G2 v5 的局部主题，会与内置 classic / classicDark 深合并。
 * 只铺坐标轴、图例、标签这些会出现在图表里的文字与网格色。
 */
export function buildG2Theme(mode: ColorMode, token: G2Palette) {
  return {
    type: mode === 'dark' ? 'classicDark' : 'classic',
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
  } as const;
}
