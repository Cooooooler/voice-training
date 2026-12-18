/** 主题层唯一入口：Provider / 切换器 / 色板与 antd token 都从这里取 */
export { buildG2Theme } from './g2';
export type { G2Palette } from './g2';
export { ThemeSwitcher } from './switch/theme-switcher';
export { ThemeProvider, useTheme } from './ThemeProvider';
export type { ThemeContextValue, ThemeMode } from './ThemeProvider';
export {
  CAT_DARK,
  FONT_MONO,
  HARMONICS_PALETTE,
  HEAT,
  PAGE_VARS,
  PITCH_PALETTE,
  SPECTROGRAM_PALETTE,
  SPECTRUM_PALETTE,
  VOLUME_PALETTE,
  buildAntdTheme,
  catColor,
} from './tokens';
export type {
  ColorMode,
  HarmonicsPalette,
  PitchPalette,
  SpectrogramPalette,
  SpectrumPalette,
  VolumePalette,
} from './tokens';
