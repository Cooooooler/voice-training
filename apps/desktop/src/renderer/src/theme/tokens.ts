import type { CatKey } from '@vt/shared';

export type ColorMode = 'light' | 'dark';

/**
 * 暖石色板：纸面底、墨色正文、单一陶土色信号。
 * 浅色取「暖石纸 + 陶土」，深色取「炭夜 + 余烬」；两套对比度均已在 token 层校验。
 */
export const COLOR_CARD = {
  light: {
    paper: '#F4EFE6',
    card: '#FBF8F2',
    ink: '#221F1A',
    clay: '#A4442A',
    stone: '#DCD2C1',
  },
  dark: {
    night: '#1C1916',
    card: '#232019',
    ink: '#EDE6DA',
    ember: '#D9784F',
    stone: '#3A342C',
  },
} as const;

/** 训练分类色：低饱和暖调，浅色底上彼此可辨 */
export const CAT_LIGHT: Record<CatKey, string> = {
  relax: '#5F7385',
  size: '#A65A63',
  pitch: '#94743D',
  melody: '#5E8050',
  artic: '#7A6A9B',
  carry: '#3F7E85',
  nonverb: '#A35F41',
};

/** 深色下提亮的同色相分类色 */
export const CAT_DARK: Record<CatKey, string> = {
  relax: '#9DB4C2',
  size: '#D79AA0',
  pitch: '#D6B77E',
  melody: '#9DBB8B',
  artic: '#B3A3CF',
  carry: '#86BCC0',
  nonverb: '#D89E82',
};

/** 外壳 CSS 变量（同时映射成 shadcn 的语义变量，见 styles.css） */
export const PAGE_VARS: Record<ColorMode, Record<string, string>> = {
  light: {
    '--vt-line': '#E0D6C6',
    '--vt-accent': COLOR_CARD.light.clay,
    '--vt-accent-soft': '#F0DED2',
    '--vt-page-bg': COLOR_CARD.light.paper,
    '--vt-scrollbar-thumb': '#CFC4B2',
    '--vt-scrollbar-thumb-hover': '#A89B87',
  },
  dark: {
    '--vt-line': '#3A342C',
    '--vt-accent': COLOR_CARD.dark.ember,
    '--vt-accent-soft': '#3A281F',
    '--vt-page-bg': COLOR_CARD.dark.night,
    '--vt-scrollbar-thumb': '#4A4338',
    '--vt-scrollbar-thumb-hover': '#6A6152',
  },
};

export const UI_VARS: Record<ColorMode, Record<string, string>> = {
  light: {
    '--vt-surface': COLOR_CARD.light.card,
    '--vt-surface-soft': '#F3EDE2',
    '--vt-surface-strong': '#E8DFD0',
    '--vt-ink': COLOR_CARD.light.ink,
    '--vt-ink-soft': '#5C5449',
    '--vt-ink-faint': '#746A5C',
    '--vt-accent-strong': '#8A3A24',
    '--vt-accent-ink': '#FBF6EE',
    '--vt-display-accent': COLOR_CARD.light.clay,
    '--vt-warm': '#8A3A24',
    '--vt-warm-soft': '#F7E9DE',
    '--vt-nav-bg': '#F8F3EA',
    '--vt-nav-bg-end': '#F1EADD',
    '--vt-nav-active': '#EBDCCB',
    '--vt-nav-active-ink': COLOR_CARD.light.ink,
    '--vt-nav-hover': 'rgba(34, 31, 26, 0.05)',
    '--vt-ambient-a': 'rgba(164, 68, 42, 0.05)',
    '--vt-ambient-b': 'rgba(34, 31, 26, 0.04)',
    '--vt-shadow':
      '0 1px 2px rgba(34, 31, 26, 0.05), 0 18px 40px -30px rgba(34, 31, 26, 0.28)',
    '--vt-shadow-soft': '0 1px 2px rgba(34, 31, 26, 0.06)',
    '--vt-sidebar-shadow':
      '0 12px 32px -14px rgba(34, 31, 26, 0.18), 0 2px 8px rgba(34, 31, 26, 0.05)',
  },
  dark: {
    '--vt-surface': COLOR_CARD.dark.card,
    '--vt-surface-soft': '#2A2620',
    '--vt-surface-strong': '#38322A',
    '--vt-ink': COLOR_CARD.dark.ink,
    '--vt-ink-soft': '#B3A898',
    '--vt-ink-faint': '#948A7B',
    '--vt-accent-strong': '#E8936C',
    '--vt-accent-ink': '#1D120C',
    '--vt-display-accent': COLOR_CARD.dark.ember,
    '--vt-warm': '#F0A27F',
    '--vt-warm-soft': '#32241D',
    '--vt-nav-bg': '#201D19',
    '--vt-nav-bg-end': '#242019',
    '--vt-nav-active': '#332C24',
    '--vt-nav-active-ink': COLOR_CARD.dark.ink,
    '--vt-nav-hover': 'rgba(237, 230, 218, 0.06)',
    '--vt-ambient-a': 'rgba(217, 120, 79, 0.08)',
    '--vt-ambient-b': 'rgba(237, 230, 218, 0.03)',
    '--vt-shadow':
      '0 1px 2px rgba(0, 0, 0, 0.35), 0 20px 44px -28px rgba(0, 0, 0, 0.8)',
    '--vt-shadow-soft': '0 1px 2px rgba(0, 0, 0, 0.4)',
    '--vt-sidebar-shadow':
      '0 14px 36px -14px rgba(0, 0, 0, 0.6), 0 2px 8px rgba(0, 0, 0, 0.3)',
  },
};

/**
 * 字体栈：全站统一 Maple Mono CN（自托管 OFL-1.1 webfont 分片，运行期不联网）。
 * 等宽是这套字体的本性——「编辑感」不再靠衬线/无衬线对比，而靠字号、字重与留白。
 */
export const FONT_MONO =
  '"Maple Mono CN", "Maple Mono", ui-monospace, SFMono-Regular, Consolas, monospace';
/** 正文与标题与读数同族：系统里没有下载到字体时的回退保持一致 */
export const FONT_SANS = FONT_MONO;
export const FONT_SERIF = FONT_MONO;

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
    empty: '#EFE9DE',
    partial: '#DCA98E',
    full: '#A4442A',
    off: 'transparent',
    track: '#EFE9DE',
    today: '#221F1A',
  },
  dark: {
    empty: '#2A2620',
    partial: '#8C4A33',
    full: '#D9784F',
    off: 'transparent',
    track: '#2A2620',
    today: '#EDE6DA',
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

/** 实时音高图：音区色带、轨迹线、采样点与网格 */
export const PITCH_PALETTE: Record<ColorMode, PitchPalette> = {
  light: {
    female: '#EFCDBB',
    neutral: '#E6DDCE',
    male: '#D9CEBC',
    line: '#221F1A',
    point: '#8A3A24',
    grid: '#CFC4B2',
  },
  dark: {
    female: '#5A3226',
    neutral: '#2E2922',
    male: '#201D18',
    line: '#F6E7D6',
    point: '#FFD9C2',
    grid: '#4A4338',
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

/** 实时谐波面板：象限底色、连线/圆点、结论横幅与柱值徽标的文字色 */
export const HARMONICS_PALETTE: Record<ColorMode, HarmonicsPalette> = {
  light: {
    quadrantBg: '#F1EADF',
    axis: '#D9CEBD',
    curve: '#8A7A66',
    dot: '#221F1A',
    dotRing: '#FBF8F2',
    bannerSoft: '#E9C6B5',
    bannerPressed: '#E09A7E',
    bannerText: '#1F1410',
    badgeText: '#221F1A',
  },
  dark: {
    quadrantBg: '#26221C',
    axis: '#463F35',
    curve: '#D7B79A',
    dot: '#F3E5D3',
    dotRing: '#26221C',
    bannerSoft: '#7A4A36',
    bannerPressed: '#C86B45',
    bannerText: '#FBF3E8',
    badgeText: '#F6EDE2',
  },
};

export interface VolumePalette {
  readonly plot: string;
  readonly grid: string;
  readonly axis: string;
  readonly line: string;
}

/** 实时音量图 */
export const VOLUME_PALETTE: Record<ColorMode, VolumePalette> = {
  light: {
    plot: '#F6F1E7',
    grid: '#DED3C2',
    axis: '#5C5449',
    line: '#A4442A',
  },
  dark: {
    plot: '#201D18',
    grid: '#3A342C',
    axis: '#B3A898',
    line: '#D9784F',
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

/** 实时频谱图 */
export const SPECTRUM_PALETTE: Record<ColorMode, SpectrumPalette> = {
  light: {
    plot: '#F6F1E7',
    grid: '#DED3C2',
    area: '#E9C3B0',
    envelope: '#A4442A',
    line: '#5C5449',
    marker: '#221F1A',
    markerRing: '#FBF8F2',
  },
  dark: {
    plot: '#201D18',
    grid: '#3A342C',
    area: '#4A2C22',
    envelope: '#D9784F',
    line: '#EDE6DA',
    marker: '#FBF3E8',
    markerRing: '#1C1916',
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

/** 实时声谱图：从炭夜到暖纸的能量色带 */
export const SPECTROGRAM_PALETTE: SpectrogramPalette = {
  plot: '#1C1916',
  stops: [
    '#1C1916',
    '#2A211B',
    '#3A2A21',
    '#4B3227',
    '#5F3C2D',
    '#764834',
    '#8F553E',
    '#A8674B',
    '#C78767',
    '#E8B79C',
    '#F9E6D6',
  ],
  axis: '#B3A898',
  axisText: '#F3E9DA',
  pitchLine: '#FBE3C8',
  pitchPoint: '#1C1916',
  pitchPointRing: '#F9ECDD',
};

/** 图表绘制用的主题 token 子集（G2 spec 直接消费） */
export interface G2Palette {
  fontFamily: string;
  colorText: string;
  colorTextSecondary: string;
  colorTextTertiary: string;
  colorBorder: string;
  colorBorderSecondary: string;
}

/** 组件/图表共用的主题 token；键名沿用布局与图表的既有读取方式 */
export interface ThemeTokens extends G2Palette {
  colorPrimary: string;
  colorTextQuaternary: string;
  colorBgContainer: string;
  colorFillQuaternary: string;
  colorFillSecondary: string;
  colorFillTertiary: string;
  fontSize: number;
  fontSizeSM: number;
  fontSizeLG: number;
  fontSizeHeading2: number;
  fontSizeHeading4: number;
  fontSizeHeading5: number;
  borderRadiusLG: number;
  paddingSM: number;
}

export const TOKENS: Record<ColorMode, ThemeTokens> = {
  light: {
    fontFamily: FONT_SANS,
    colorText: '#221F1A',
    colorTextSecondary: '#5C5449',
    colorTextTertiary: '#746A5C',
    colorTextQuaternary: '#8C8172',
    colorBorder: '#CFC4B2',
    colorBorderSecondary: '#E0D6C6',
    colorPrimary: '#A4442A',
    colorBgContainer: '#FBF8F2',
    colorFillQuaternary: '#F3EDE2',
    colorFillSecondary: '#EFE9DE',
    colorFillTertiary: '#E8DFD0',
    fontSize: 14,
    fontSizeSM: 12,
    fontSizeLG: 16,
    fontSizeHeading2: 30,
    fontSizeHeading4: 20,
    fontSizeHeading5: 16,
    borderRadiusLG: 14,
    paddingSM: 12,
  },
  dark: {
    fontFamily: FONT_SANS,
    colorText: '#EDE6DA',
    colorTextSecondary: '#B3A898',
    colorTextTertiary: '#948A7B',
    colorTextQuaternary: '#7A7164',
    colorBorder: '#4A4338',
    colorBorderSecondary: '#3A342C',
    colorPrimary: '#D9784F',
    colorBgContainer: '#232019',
    colorFillQuaternary: '#2A2620',
    colorFillSecondary: '#2F2A23',
    colorFillTertiary: '#38322A',
    fontSize: 14,
    fontSizeSM: 12,
    fontSizeLG: 16,
    fontSizeHeading2: 30,
    fontSizeHeading4: 20,
    fontSizeHeading5: 16,
    borderRadiusLG: 14,
    paddingSM: 12,
  },
};

export function catColor(cat: CatKey, mode: ColorMode): string {
  return mode === 'dark' ? CAT_DARK[cat] : CAT_LIGHT[cat];
}
