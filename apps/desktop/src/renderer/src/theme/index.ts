/** 主题层唯一入口：Provider / 切换器 / 色板与图表 token 都从这里取 */
export { buildG2Theme } from './g2';
export type { BuiltG2Theme, G2Palette } from './g2';
export * from './motion';
export { ThemeSwitcher } from './switch/theme-switcher';
export { ThemeProvider, useTheme } from './ThemeProvider';
export type { ThemeContextValue, ThemeMode } from './ThemeProvider';
export {
  CAT_DARK,
  CAT_LIGHT,
  COLOR_CARD,
  FONT_MONO,
  FONT_SANS,
  FONT_SERIF,
  HARMONICS_PALETTE,
  HEAT,
  PAGE_VARS,
  PITCH_PALETTE,
  SPECTROGRAM_PALETTE,
  SPECTRUM_PALETTE,
  TOKENS,
  UI_VARS,
  VOLUME_PALETTE,
  catColor,
} from './tokens';
export type {
  ColorMode,
  HarmonicsPalette,
  PitchPalette,
  SpectrogramPalette,
  SpectrumPalette,
  ThemeTokens,
  VolumePalette,
} from './tokens';
