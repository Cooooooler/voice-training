import type { BrowserWindow } from 'electron';

export type TitleBarTheme = 'light' | 'dark';

export const TITLEBAR_HEIGHT = 40;

/** 窗口首帧底色：与页面纸面底（--vt-page-bg 浅色）一致，避免加载时闪白/闪黑 */
export const WINDOW_BACKGROUND = '#F4EFE6';

/**
 * 原生窗口控件（最小化/最大化/关闭）的 overlay 配色必须与渲染端 .vt-titlebar 的
 * 底色完全一致，否则按钮区域会在报头里显出一块矩形色差。
 * 与 theme/tokens.ts 的 --vt-nav-bg（浅 #F8F3EA / 深 #201D19）保持同值；
 * 图标用柔和的 ink-soft，避免纯白/纯黑的强对比在纸面上显得突兀。
 */
export const TITLEBAR_COLORS: Record<
  TitleBarTheme,
  { color: string; symbolColor: string }
> = {
  light: { color: '#F8F3EA', symbolColor: '#5C5449' },
  dark: { color: '#201D19', symbolColor: '#B3A898' },
};

/** 应用标题栏 overlay 配色；窗口不支持 overlay 时静默跳过 */
export function applyTitleBarTheme(
  win: BrowserWindow,
  mode: TitleBarTheme,
): void {
  if (typeof win.setTitleBarOverlay !== 'function') return;
  win.setTitleBarOverlay({
    ...TITLEBAR_COLORS[mode],
    height: TITLEBAR_HEIGHT,
  });
}
