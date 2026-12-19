/** 主题层唯一入口：Provider / 切换器 / 色板与图表 token 都从这里取 */
export {
  BUILTIN_FONT_CHOICES,
  DEFAULT_BODY_FONT,
  DEFAULT_TITLE_FONT,
  FONT_CHOICES,
  FONT_MAPLE,
  FONT_MARKER,
  FONT_MONO,
  FONT_OPTIONS,
  FONT_SANS,
  FONT_SERIF,
  FONT_XIAOLAI,
  SYSTEM_FONT_PREFIX,
  fontLabel,
  fontStack,
  isFontChoice,
  systemFontChoice,
  systemFontFamily,
  systemFontStack,
} from '@/theme/fonts';
export type {
  BuiltinFontChoice,
  FontChoice,
  FontOption,
  SystemFontChoice,
} from '@/theme/fonts';
export { buildG2Theme } from '@/theme/g2';
export type { BuiltG2Theme, G2Palette } from '@/theme/g2';
export * from '@/theme/motion';
export { ThemeSwitcher } from '@/theme/switch/theme-switcher';
export { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
export type { ThemeContextValue, ThemeMode } from '@/theme/ThemeProvider';
export {
  CAT_DARK,
  CAT_LIGHT,
  COLOR_CARD,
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
} from '@/theme/tokens';
export type {
  ColorMode,
  HarmonicsPalette,
  PitchPalette,
  SpectrogramPalette,
  SpectrumPalette,
  ThemeTokens,
  VolumePalette,
} from '@/theme/tokens';
