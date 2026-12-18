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

export interface PitchPalette {
  readonly male: string;
  readonly neutral: string;
  readonly female: string;
  readonly line: string;
  readonly point: string;
  readonly grid: string;
}

/** 实时音高图：音区色带、轨迹线、采样点与网格（两套主题各一组）。 */
export const PITCH_PALETTE: Record<ColorMode, PitchPalette> = {
  light: {
    female: '#ffc4ce',
    neutral: '#d4d4d8',
    male: '#bfe4f5',
    line: '#d32f2f',
    point: '#2f4bd0',
    grid: '#8d8d96',
  },
  dark: {
    female: '#5b3445',
    neutral: '#3c3b47',
    male: '#27495a',
    line: '#ff8a80',
    point: '#8ea8ff',
    grid: '#777587',
  },
};

export interface HarmonicsPalette {
  readonly quadrantBg: string;
  readonly axis: string;
  readonly curve: string;
  readonly dot: string;
  readonly dotRing: string;
  readonly bannerSoft: string;
  readonly bannerPressed: string;
  readonly bannerText: string;
  readonly badgeText: string;
}

/** 实时谐波面板：象限底色、连线/圆点、结论横幅与柱值徽标的文字色（两套主题各一组）。 */
export const HARMONICS_PALETTE: Record<ColorMode, HarmonicsPalette> = {
  light: {
    quadrantBg: '#fbf1f3',
    axis: '#d3c8ce',
    curve: '#c25a7d',
    dot: '#e35d86',
    dotRing: '#ffffff',
    bannerSoft: '#e46a88',
    bannerPressed: '#5b76c4',
    bannerText: '#ffffff',
    badgeText: '#22212a',
  },
  dark: {
    quadrantBg: '#2a2632',
    axis: '#544e60',
    curve: '#f08aab',
    dot: '#ff8fb1',
    dotRing: '#1c1b23',
    bannerSoft: '#a6405c',
    bannerPressed: '#40589a',
    bannerText: '#ffffff',
    badgeText: '#1c1b23',
  },
};

export interface VolumePalette {
  readonly plot: string;
  readonly grid: string;
  readonly axis: string;
  readonly line: string;
}

/** 实时音量图：蓝灰绘图区、水平网格、纵轴与红色轨迹（两套主题各一组）。 */
export const VOLUME_PALETTE: Record<ColorMode, VolumePalette> = {
  light: {
    plot: '#d2d9dc',
    grid: '#8c969a',
    axis: '#3f474a',
    line: '#f21c1c',
  },
  dark: {
    plot: '#20282c',
    grid: '#59666b',
    axis: '#aab5b9',
    line: '#ff6b61',
  },
};

export interface SpectrumPalette {
  readonly plot: string;
  readonly grid: string;
  readonly area: string;
  readonly envelope: string;
  readonly line: string;
  readonly marker: string;
  readonly markerRing: string;
}

/** 实时频谱图：蓝灰绘图区、浅蓝峰值保持包络、红色当前帧折线与基频标记（两套主题各一组）。 */
export const SPECTRUM_PALETTE: Record<ColorMode, SpectrumPalette> = {
  light: {
    plot: '#d2d9dc',
    grid: '#8c969a',
    area: '#8fb4c6',
    envelope: '#3f7189',
    line: '#f21c1c',
    marker: '#f21c1c',
    markerRing: '#ffffff',
  },
  dark: {
    plot: '#20282c',
    grid: '#59666b',
    area: '#3d6b80',
    envelope: '#a9cfe3',
    line: '#ff6b61',
    marker: '#ff6b61',
    markerRing: '#ffffff',
  },
};

export interface SpectrogramPalette {
  readonly plot: string;
  readonly stops: readonly string[];
  readonly axis: string;
  readonly axisText: string;
  readonly pitchLine: string;
  readonly pitchPoint: string;
  readonly pitchPointRing: string;
}

/** 实时声谱图：plasma 能量色带、右侧频率轴与基频轨迹（固定深色绘图区）。 */
export const SPECTROGRAM_PALETTE: SpectrogramPalette = {
  plot: '#0d0887',
  stops: [
    '#0d0887',
    '#46039f',
    '#7201a8',
    '#9c179e',
    '#bd3786',
    '#d8576b',
    '#ed7953',
    '#f89540',
    '#fdca26',
    '#f0f921',
  ],
  axis: '#d9d1ff',
  axisText: '#f7f4ff',
  pitchLine: '#f23d24',
  pitchPoint: '#2f55d4',
  pitchPointRing: '#fff1e8',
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
