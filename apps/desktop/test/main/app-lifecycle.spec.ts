import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, vi } from 'vitest';
import { test as it } from './main-fixture';

interface FakeWebContents {
  events: Map<string, (...args: unknown[]) => void>;
  openHandler?: (details: { url: string }) => unknown;
  executeJavaScript: (code: string) => Promise<unknown>;
  setWindowOpenHandler: (fn: (details: { url: string }) => unknown) => void;
  on: (event: string, fn: (...args: unknown[]) => void) => void;
  sent: Array<[string, ...unknown[]]>;
  send: (channel: string, ...args: unknown[]) => void;
}

interface FakeWin {
  options: Record<string, unknown>;
  events: Map<string, (...args: unknown[]) => void>;
  loaded: { url?: string; file?: string; opts?: unknown };
  webContents: FakeWebContents;
  maximized: boolean;
  minimize: () => void;
  maximize: () => void;
  unmaximize: () => void;
  isMaximized: () => boolean;
  isDestroyed: () => boolean;
  close: () => void;
  show: () => void;
  appDetails: Array<Record<string, unknown>>;
  setAppDetails: (options: Record<string, unknown>) => void;
}

type PermissionHandler = (
  wc: unknown,
  permission: string,
  callback: (granted: boolean) => void,
) => void;

// 主进程才有的 electron 对象：把窗口/会话/shell 都换成可断言的假件
const h = vi.hoisted(() => ({
  appEvents: new Map<string, (...args: unknown[]) => void>(),
  windows: [] as FakeWin[],
  permissionHandlers: [] as PermissionHandler[],
  opened: [] as string[],
  quit: vi.fn(),
  userModelId: vi.fn(),
}));

vi.mock('electron', () => {
  class BrowserWindow implements FakeWin {
    options: Record<string, unknown>;
    events = new Map<string, (...args: unknown[]) => void>();
    loaded: { url?: string; file?: string; opts?: unknown } = {};
    webContents: FakeWebContents;
    maximized = false;
    appDetails: Array<Record<string, unknown>> = [];

    static getAllWindows(): FakeWin[] {
      return h.windows;
    }

    constructor(options: Record<string, unknown>) {
      this.options = options;
      const wc: FakeWebContents = {
        events: new Map(),
        setWindowOpenHandler: (fn) => {
          wc.openHandler = fn;
        },
        on: (event, fn) => {
          wc.events.set(event, fn);
        },
        executeJavaScript: async () => undefined,
        sent: [],
        send: (channel, ...args) => {
          wc.sent.push([channel, ...args]);
        },
      };
      this.webContents = wc;
      h.windows.push(this);
    }

    on(event: string, fn: (...args: unknown[]) => void): void {
      this.events.set(event, fn);
    }
    loadURL(url: string): void {
      this.loaded.url = url;
    }
    loadFile(file: string, opts?: unknown): void {
      this.loaded = { file, opts };
    }
    show(): void {}
    close(): void {}
    minimize(): void {}
    maximize(): void {
      this.maximized = true;
    }
    unmaximize(): void {
      this.maximized = false;
    }
    isMaximized(): boolean {
      return this.maximized;
    }
    isDestroyed(): boolean {
      return false;
    }
    setAppDetails(o: Record<string, unknown>): void {
      this.appDetails.push(o);
    }
  }

  return {
    app: {
      whenReady: () => Promise.resolve(),
      isPackaged: false,
      setAppUserModelId: h.userModelId,
      on: (event: string, fn: (...args: unknown[]) => void) => {
        h.appEvents.set(event, fn);
      },
      quit: h.quit,
      getPath: () => '/tmp/user-data',
      getAppPath: () => '/tmp/app-path',
    },
    BrowserWindow,
    session: {
      defaultSession: {
        setPermissionRequestHandler: (fn: PermissionHandler) => {
          h.permissionHandlers.push(fn);
        },
      },
    },
    ipcMain: { handle: () => undefined },
    Notification: { isSupported: () => false },
    dialog: { showSaveDialog: () => Promise.resolve({ canceled: true }) },
    shell: {
      openPath: () => Promise.resolve(''),
      openExternal: (url: string) => {
        h.opened.push(url);
        return Promise.resolve();
      },
    },
  };
});
/** import 一次 index.ts：模块顶层会挂 app 事件，whenReady 里走迁移/建目录/建窗口 */
async function bootApp(): Promise<void> {
  vi.resetModules();
  await import('../../src/main/index');
  await expect.poll(() => h.windows.length).toBe(1);
}
/** 触发一次事件处理器，并回传它收到的 event 对象 */
function fire(
  handler: ((...args: unknown[]) => void) | undefined,
  ...args: unknown[]
): unknown {
  expect.assert(handler, '处理器未注册');
  return handler(...args);
}

it.beforeEach(() => {
  vi.stubEnv('ELECTRON_RENDERER_URL', undefined);
  h.appEvents.clear();
  h.windows.length = 0;
  h.permissionHandlers.length = 0;
  h.opened.length = 0;
  h.quit.mockClear();
  h.userModelId.mockClear();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => vi.useRealTimers());
describe('createWindow 的进程边界', () => {
  it('生产加载：沙箱 + 上下文隔离，loadFile 带 #/today', async () => {
    await bootApp();
    const win = h.windows[0];
    const prefs = win.options['webPreferences'] as Record<string, unknown>;
    expect(prefs['sandbox']).toBe(true);
    expect(prefs['contextIsolation']).toBe(true);
    expect(prefs['nodeIntegration']).toBe(false);
    expect(win.loaded.url).toBeUndefined();
    expect(win.loaded.file).toContain('renderer');
    expect(win.loaded.opts).toEqual({ hash: '/today' });
  });
  it('开发加载：走 ELECTRON_RENDERER_URL 并保留 hash 落点', async () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:8088');
    await bootApp();
    expect(h.windows[0].loaded.url).toBe('http://localhost:8088#/today');
    expect(h.windows[0].loaded.file).toBeUndefined();
  });
  it('新窗口一律 deny，只有 http(s) 交 shell.openExternal', async () => {
    await bootApp();
    const open = h.windows[0].webContents.openHandler;
    expect.assert(open, '未注册 setWindowOpenHandler');
    for (const url of [
      'https://example.com/a',
      'http://example.com/b',
      'file:///C:/Windows/System32/calc.exe',
      'javascript:alert(1)',
      'ms-settings:privacy',
      'not a url',
    ]) {
      expect(open({ url })).toEqual({ action: 'deny' });
    }
    expect(h.opened).toEqual(['https://example.com/a', 'http://example.com/b']);
  });
  it('will-navigate 只放行应用自己的入口 URL', async () => {
    await bootApp();
    const win = h.windows[0];
    const nav = win.webContents.events.get('will-navigate');
    const entry = pathToFileURL(win.loaded.file ?? '').toString();
    const allowed = { preventDefault: vi.fn() };
    fire(nav, allowed, entry + '#/progress');
    expect(allowed.preventDefault).not.toHaveBeenCalled();
    const blocked = { preventDefault: vi.fn() };
    fire(nav, blocked, 'https://evil.example/');
    expect(blocked.preventDefault).toHaveBeenCalledTimes(1);
  });
  it('窗口选项：Windows 无边框自绘 + 任务栏身份，macOS 保留原生红绿灯', async () => {
    const original = Object.getOwnPropertyDescriptor(process, 'platform');
    const setPlatform = (value: string): void => {
      Object.defineProperty(process, 'platform', { value, configurable: true });
    };
    try {
      setPlatform('win32');
      await bootApp();
      const win = h.windows[0];
      expect(win.options['icon']).toBe(
        fileURLToPath(new URL('../../resources/icon.png', import.meta.url)),
      );
      expect(win.options['frame']).toBe(false);
      expect(win.options['titleBarStyle']).toBeUndefined();
      expect(win.options['titleBarOverlay']).toBeUndefined();
      expect(win.options['trafficLightPosition']).toBeUndefined();
      expect(win.options['backgroundColor']).toBe('#F4EFE6');
      expect(win.options['title']).toBe('声音训练 · 100 天');
      expect(win.options['autoHideMenuBar']).toBe(true);
      expect(win.options['show']).toBe(false);
      // Windows 任务栏身份：固定 AUMID + ico 图标 + 重启命令
      expect(h.userModelId).toHaveBeenCalledWith('com.voicetraining.desktop');
      expect(win.appDetails[0]?.['appId']).toBe('com.voicetraining.desktop');
      expect(win.appDetails[0]?.['appIconPath']).toMatch(
        /[\\/]resources[\\/]icon\.ico$/,
      );
      expect(win.appDetails[0]?.['appIconIndex']).toBe(0);
      const cmd = win.appDetails[0]?.['relaunchCommand'] as string;
      expect(cmd).toContain(process.execPath);
      expect(cmd).toContain('/tmp/app-path');
      expect(win.appDetails[0]?.['relaunchDisplayName']).toBe('声音训练');
      setPlatform('darwin');
      h.windows.length = 0;
      await bootApp();
      const mac = h.windows[0];
      expect(mac.options['frame']).toBe(true);
      expect(mac.options['titleBarStyle']).toBe('hiddenInset');
      expect(mac.options['titleBarOverlay']).toBeUndefined();
      expect(mac.options['trafficLightPosition']).toEqual({ x: 14, y: 12 });
    } finally {
      if (original) Object.defineProperty(process, 'platform', original);
    }
  });
  it('最大化 / 还原时向渲染端推送最大化状态', async () => {
    await bootApp();
    const win = h.windows[0];
    const maximize = win.events.get('maximize');
    const unmaximize = win.events.get('unmaximize');
    expect.assert(maximize, '未注册 maximize');
    expect.assert(unmaximize, '未注册 unmaximize');

    win.maximized = true;
    fire(maximize);
    expect(win.webContents.sent.at(-1)).toEqual([
      'window:maximized-changed',
      true,
    ]);

    win.maximized = false;
    fire(unmaximize);
    expect(win.webContents.sent.at(-1)).toEqual([
      'window:maximized-changed',
      false,
    ]);
    // 窗口已销毁：不再向渲染端推送
    win.isDestroyed = () => true;
    const sent = win.webContents.sent.length;
    fire(maximize);
    expect(win.webContents.sent).toHaveLength(sent);
  });
});
describe('权限与 webview', () => {
  it('权限请求只放行 media，其余一律拒绝', async () => {
    await bootApp();
    expect(h.permissionHandlers).toHaveLength(1);
    const handler = h.permissionHandlers[0];
    const granted: boolean[] = [];
    handler({}, 'media', (ok) => granted.push(ok));
    handler({}, 'geolocation', (ok) => granted.push(ok));
    handler({}, 'clipboard-read', (ok) => granted.push(ok));
    expect(granted).toEqual([true, false, false]);
  });
  it('web-contents-created 里拦掉任何 webview 附加', async () => {
    await bootApp();
    const handlers = new Map<string, (...args: unknown[]) => void>();
    fire(
      h.appEvents.get('web-contents-created'),
      {},
      {
        on: (event: string, fn: (...args: unknown[]) => void) => {
          handlers.set(event, fn);
        },
      },
    );
    const event = { preventDefault: vi.fn() };
    fire(handlers.get('will-attach-webview'), event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
  });
});
describe('窗口关闭与生命周期', () => {
  it('close 先 flush 再关闭：成功路径只 close 一次', async () => {
    await bootApp();
    const win = h.windows[0];
    const secondEvent = { preventDefault: vi.fn() };
    const close = vi.fn(() => {
      // 模拟 Electron：win.close() 会再次触发 close 事件
      fire(win.events.get('close'), secondEvent);
    });
    win.close = close;
    const exec = vi.fn(async () => undefined);
    win.webContents.executeJavaScript = exec;
    vi.useFakeTimers();

    const event = { preventDefault: vi.fn() };
    fire(win.events.get('close'), event);

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledExactlyOnceWith(
      'window.__vtFlush ? window.__vtFlush() : undefined',
    );

    await vi.advanceTimersByTimeAsync(0);

    expect(close).toHaveBeenCalledTimes(1);
    expect(secondEvent.preventDefault).not.toHaveBeenCalled();
    expect(exec).toHaveBeenCalledTimes(1);
  });
  it('close 在 flush 超时 1500ms 后仍关闭，且只 close 一次', async () => {
    await bootApp();
    const win = h.windows[0];
    const secondEvent = { preventDefault: vi.fn() };
    const close = vi.fn(() => {
      fire(win.events.get('close'), secondEvent);
    });
    win.close = close;
    const exec = vi.fn(() => new Promise<unknown>(() => undefined));
    win.webContents.executeJavaScript = exec;
    vi.useFakeTimers();

    const event = { preventDefault: vi.fn() };
    fire(win.events.get('close'), event);

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1499);
    expect(close).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(secondEvent.preventDefault).not.toHaveBeenCalled();
  });
  it('close 在 flush 失败时立即放行关闭，且只 close 一次', async () => {
    await bootApp();
    const win = h.windows[0];
    const secondEvent = { preventDefault: vi.fn() };
    const close = vi.fn(() => {
      fire(win.events.get('close'), secondEvent);
    });
    win.close = close;
    win.webContents.executeJavaScript = vi.fn(() =>
      Promise.reject(new Error('flush failed')),
    );
    vi.useFakeTimers();

    const event = { preventDefault: vi.fn() };
    fire(win.events.get('close'), event);
    await vi.advanceTimersByTimeAsync(0);

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(secondEvent.preventDefault).not.toHaveBeenCalled();
  });
  it('closed 后主窗口置空，activate 仅在无窗口时重建', async () => {
    await bootApp();
    const win = h.windows[0];
    const show = vi.spyOn(win, 'show');

    fire(win.events.get('ready-to-show'));
    expect(show).toHaveBeenCalledTimes(1);

    fire(win.events.get('closed'));
    show.mockClear();

    // mainWindow 已置空：ready-to-show 的可选链短路，不抛错也不显示
    fire(win.events.get('ready-to-show'));
    expect(show).not.toHaveBeenCalled();

    // mainWindow 已置空：close 守卫直接返回，不再 preventDefault
    const closeEvent = { preventDefault: vi.fn() };
    fire(win.events.get('close'), closeEvent);
    expect(closeEvent.preventDefault).not.toHaveBeenCalled();

    // 无窗口时 activate 重建新窗口
    h.windows.length = 0;
    fire(h.appEvents.get('activate'));
    expect(h.windows).toHaveLength(1);
    expect(h.windows[0]).not.toBe(win);

    // 已有窗口时 activate 不再新建
    fire(h.appEvents.get('activate'));
    expect(h.windows).toHaveLength(1);
  });
  it('window-all-closed 非 darwin 退出，darwin 不退出', async () => {
    await bootApp();
    const handler = h.appEvents.get('window-all-closed');
    expect.assert(handler, '处理器未注册');
    const original = Object.getOwnPropertyDescriptor(process, 'platform');
    try {
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        configurable: true,
      });
      handler();
      expect(h.quit).toHaveBeenCalledTimes(1);

      h.quit.mockClear();
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        configurable: true,
      });
      handler();
      expect(h.quit).not.toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(process, 'platform', original);
    }
  });
  it('will-quit 释放数据库连接：无连接时也安全，不抛错', async () => {
    await bootApp();
    const handler = h.appEvents.get('will-quit');
    expect.assert(handler, '处理器未注册');
    expect(() => handler()).not.toThrow();
    // 重复触发（已无连接）同样安全
    expect(() => handler()).not.toThrow();
  });
});
