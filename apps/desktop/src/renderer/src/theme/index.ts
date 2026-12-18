/** 主题层唯一入口：Provider / 切换器 / 色板与 antd token 都从这里取 */
export { buildG2Theme } from './g2';
export type { G2Palette } from './g2';
export { ThemeSwitcher } from './switch/theme-switcher';
export { ThemeProvider, useTheme } from './ThemeProvider';
export type { ThemeContextValue, ThemeMode } from './ThemeProvider';
export {
  CAT_DARK,
  FONT_MONO,
  HEAT,
  PAGE_VARS,
  buildAntdTheme,
  catColor,
} from './tokens';
export type { ColorMode } from './tokens';
