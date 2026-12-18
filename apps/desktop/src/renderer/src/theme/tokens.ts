import { CATS } from '@vt/core';
import type { CatKey } from '@vt/shared';
import type { ThemeConfig } from 'antd';
import { theme as antdThemeApi } from 'antd';

export type ColorMode = 'light' | 'dark';

/** 深色下把旧的浅色分类色提亮，保证在 #1c1b23 上有足够对比 */
export const CAT_DARK: Record<CatKey, string> = {
  relax: '#6fa4ff',
  size: '#ff9dbb',
  pitch: '#f0c169',
  melody: '#9ee070',
  artic: '#c3a1ff',
  carry: '#5fd6c4',
  nonverb: '#ffab7a',
};

/**
 * 由 CSS 变量取用的少量色值（外壳描边、强调色圆点、页面底色）。
 * 组件里不写十六进制：ThemeProvider 在 <html> 上铺好这几个变量，布局类直接用 var()。
 */
export const PAGE_VARS: Record<ColorMode, Record<string, string>> = {
  light: {
    '--vt-line': '#e6e3ea',
    '--vt-accent': '#5b5bd6',
    '--vt-accent-soft': '#ececfb',
    '--vt-page-bg': '#f6f5f7',
    '--vt-scrollbar-thumb': '#d3cfdc',
    '--vt-scrollbar-thumb-hover': '#b5b0c3',
  },
  dark: {
    '--vt-line': '#2c2a35',
    '--vt-accent': '#8f8ff0',
    '--vt-accent-soft': '#2a2840',
    '--vt-page-bg': '#141319',
    '--vt-scrollbar-thumb': '#3a3747',
    '--vt-scrollbar-thumb-hover': '#55516b',
  },
};

export function catColor(cat: CatKey, mode: ColorMode): string {
  return mode === 'dark' ? (CAT_DARK[cat] ?? CATS[cat].color) : CATS[cat].color;
}

/** 热力图 / 进度条等自有色块，两套主题各一组 */
export const HEAT: Record<
  ColorMode,
  {
    empty: string;
    partial: string;
    full: string;
    off: string;
    track: string;
    today: string;
  }
> = {
  light: {
    empty: '#eeecf2',
    partial: '#c7c6f0',
    full: '#5b5bd6',
    off: 'transparent',
    track: '#eeecf2',
    today: '#ffb37a',
  },
  dark: {
    empty: '#2a2833',
    partial: '#4b4a94',
    full: '#8f8ff0',
    off: 'transparent',
    track: '#2a2833',
    today: '#ffb37a',
  },
};

const FONT =
  'system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

/** 等宽字体栈：数值读数、图表刻度与谐波报告共用，不在各组件里重复声明 */
export const FONT_MONO = 'ui-monospace, SFMono-Regular, Consolas, monospace';

export function buildAntdTheme(mode: ColorMode): ThemeConfig {
  const dark = mode === 'dark';
  return {
    algorithm: dark
      ? antdThemeApi.darkAlgorithm
      : antdThemeApi.defaultAlgorithm,
    token: {
      colorPrimary: dark ? '#8f8ff0' : '#5b5bd6',
      colorInfo: dark ? '#8f8ff0' : '#5b5bd6',
      colorSuccess: dark ? '#43c188' : '#2fa36b',
      colorError: dark ? '#e5706a' : '#d1564f',
      colorWarning: dark ? '#e0a45c' : '#c9861f',
      colorBgLayout: dark ? '#141319' : '#f6f5f7',
      colorBgContainer: dark ? '#1c1b23' : '#ffffff',
      colorBgElevated: dark ? '#22212b' : '#ffffff',
      colorBorderSecondary: dark ? '#2c2a35' : '#e6e3ea',
      colorText: dark ? '#eceaf3' : '#22212a',
      colorTextSecondary: dark ? '#a5a2b3' : '#7b7887',
      borderRadius: 10,
      borderRadiusLG: 14,
      fontFamily: FONT,
      fontSize: 14,
      controlHeight: 34,
    },
    components: {
      Card: { paddingLG: 18, headerFontSize: 14 },
      Statistic: { contentFontSize: 18, titleFontSize: 11 },
      Segmented: {
        itemSelectedBg: dark ? '#3a3852' : '#5b5bd6',
        itemSelectedColor: '#fff',
      },
      Button: { defaultShadow: 'none', primaryShadow: 'none' },
      Collapse: { contentPadding: '4px 12px 12px' },
    },
  };
}
