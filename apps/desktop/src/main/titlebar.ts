import type { BrowserWindow } from 'electron';

/** 窗口报头高度：与渲染端 .vt-titlebar 的 flex-basis/height 同为 40px */
export const TITLEBAR_HEIGHT = 40;

/** 窗口首帧底色：与页面纸面底（--vt-page-bg 浅色）一致，避免加载时闪白/闪黑 */
export const WINDOW_BACKGROUND = '#F4EFE6';

/** 通知渲染端窗口最大化状态变化：报头自绘按钮据此在「最大化 / 还原」图标间切换 */
export const MAXIMIZED_CHANNEL = 'window:maximized-changed';

export function notifyMaximized(win: BrowserWindow): void {
  if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return;
  win.webContents.send(MAXIMIZED_CHANNEL, win.isMaximized());
}
