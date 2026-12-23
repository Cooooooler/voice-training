import type { AppDetailsOptions, BrowserWindow } from 'electron';

/** Windows 任务栏/通知归属的稳定 AppUserModelID：与开始菜单快捷方式、应用图标绑定 */
export const APP_USER_MODEL_ID = 'com.voicetraining.desktop';

/** 任务栏悬停与“固定到任务栏”时显示的名称 */
export const APP_DISPLAY_NAME = '声音训练';

export interface TaskbarIdentityInput {
  readonly iconPath: string;
  readonly execPath: string;
  readonly appPath: string;
  readonly packaged: boolean;
  readonly platform?: string;
}

/**
 * Windows 任务栏按钮的身份与图标：系统按 AppUserModelID 找图标和名称，
 * 不设时会落回 electron.exe 的默认原子图标。非 Windows 返回 null。
 */
export function windowsTaskbarDetails(
  input: TaskbarIdentityInput,
): AppDetailsOptions | null {
  if ((input.platform ?? process.platform) !== 'win32') return null;
  // 打包后的可执行文件自带入口；开发态是 electron.exe + 应用目录
  const relaunchCommand = input.packaged
    ? '"' + input.execPath + '"'
    : '"' + input.execPath + '" "' + input.appPath + '"';
  return {
    appId: APP_USER_MODEL_ID,
    appIconPath: input.iconPath,
    appIconIndex: 0,
    relaunchCommand,
    relaunchDisplayName: APP_DISPLAY_NAME,
  };
}

export function applyWindowsTaskbarIdentity(
  win: Pick<BrowserWindow, 'setAppDetails'>,
  input: TaskbarIdentityInput,
): void {
  const details = windowsTaskbarDetails(input);
  if (details) win.setAppDetails(details);
}
