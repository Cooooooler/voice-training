import { describe, expect, it, vi } from 'vitest';
import {
  applyWindowsTaskbarIdentity,
  windowsTaskbarDetails,
} from '../../src/main/window-identity';

const BASE = {
  iconPath: '/app/resources/icon.ico',
  execPath: '/app/electron.exe',
  appPath: '/app/src',
};

describe('windowsTaskbarDetails', () => {
  it('非 Windows 平台不生成任务栏身份', () => {
    expect(
      windowsTaskbarDetails({ ...BASE, packaged: false, platform: 'darwin' }),
    ).toBeNull();
    expect(
      windowsTaskbarDetails({ ...BASE, packaged: false, platform: 'linux' }),
    ).toBeNull();
  });

  it('Windows 返回固定 AUMID、ico 图标与开发态重启命令', () => {
    expect(
      windowsTaskbarDetails({ ...BASE, packaged: false, platform: 'win32' }),
    ).toEqual({
      appId: 'com.voicetraining.desktop',
      appIconPath: '/app/resources/icon.ico',
      appIconIndex: 0,
      relaunchCommand: '"/app/electron.exe" "/app/src"',
      relaunchDisplayName: '声音训练',
    });
  });

  it('打包态重启命令只指向可执行文件', () => {
    const details = windowsTaskbarDetails({
      ...BASE,
      packaged: true,
      platform: 'win32',
    });
    expect(details?.relaunchCommand).toBe('"/app/electron.exe"');
  });
});

describe('applyWindowsTaskbarIdentity', () => {
  it('Windows 上把身份交给窗口的 setAppDetails，非 Windows 不调用', () => {
    const setAppDetails = vi.fn();
    applyWindowsTaskbarIdentity(
      { setAppDetails },
      { ...BASE, packaged: false, platform: 'darwin' },
    );
    expect(setAppDetails).not.toHaveBeenCalled();

    applyWindowsTaskbarIdentity(
      { setAppDetails },
      { ...BASE, packaged: false, platform: 'win32' },
    );
    expect(setAppDetails).toHaveBeenCalledTimes(1);
    expect(setAppDetails.mock.calls[0][0]).toMatchObject({
      appId: 'com.voicetraining.desktop',
      appIconPath: '/app/resources/icon.ico',
    });
  });
});
