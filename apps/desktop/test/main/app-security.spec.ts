import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, vi } from 'vitest';
import { test as it } from './main-fixture';

interface FakeWebContents {
  events: Map<string, (...args: unknown[]) => void>;
  on: (event: string, fn: (...args: unknown[]) => void) => void;
  setWindowOpenHandler: (fn: (details: { url: string }) => unknown) => void;
  getURL: () => string;
}

interface FakeWin {
  loaded: { url?: string; file?: string; opts?: unknown };
  events: Map<string, (...args: unknown[]) => void>;
  webContents: FakeWebContents;
  minimized: boolean;
  restore: () => void;
  show: () => void;
  focus: () => void;
}

type PermissionRequestHandler = (
  wc: unknown,
  permission: string,
  callback: (granted: boolean) => void,
  details?: { requestingUrl?: string },
) => void;
type PermissionCheckHandler = (
  wc: unknown,
  permission: string,
  origin: string,
  details: { requestingUrl?: string },
) => boolean;

// 主进程才有的 electron 对象：窗口/会话全换成可断言的假件
const h = vi.hoisted(() => ({
  appEvents: new Map<string, (...args: unknown[]) => void>(),
  windows: [] as FakeWin[],
  permissionHandlers: [] as PermissionRequestHandler[],
  permissionChecks: [] as PermissionCheckHandler[],
  lockGranted: true,
  quit: vi.fn(),
  whenReady: vi.fn(() => Promise.resolve()),
}));

vi.mock('electron', () => {
  class BrowserWindow implements FakeWin {
    events = new Map<string, (...args: unknown[]) => void>();
    loaded: { url?: string; file?: string; opts?: unknown } = {};
    webContents: FakeWebContents;
    minimized = false;

    static getAllWindows(): FakeWin[] {
      return h.windows;
    }

    constructor(options: Record<string, unknown>) {
      void options;
      const wc: FakeWebContents = {
        events: new Map(),
        on: (event, fn) => {
          wc.events.set(event, fn);
        },
        setWindowOpenHandler: () => undefined,
        getURL: () => '',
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
    focus(): void {}
    restore(): void {
      this.minimized = false;
    }
    isMinimized(): boolean {
      return this.minimized;
    }
    setAppDetails(): void {}
  }

  return {
    app: {
      whenReady: h.whenReady,
      isPackaged: false,
      requestSingleInstanceLock: () => h.lockGranted,
      setAppUserModelId: () => undefined,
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
        setPermissionRequestHandler: (fn: PermissionRequestHandler) => {
          h.permissionHandlers.push(fn);
        },
        setPermissionCheckHandler: (fn: PermissionCheckHandler) => {
          h.permissionChecks.push(fn);
        },
      },
    },
    ipcMain: { handle: () => undefined },
    Notification: { isSupported: () => false },
    dialog: { showSaveDialog: () => Promise.resolve({ canceled: true }) },
    shell: {
      openPath: () => Promise.resolve(''),
      openExternal: () => Promise.resolve(),
    },
  };
});

/** import 一次 index.ts：模块顶层取单实例锁，随后 whenReady 建窗 */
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
  h.permissionChecks.length = 0;
  h.lockGranted = true;
  h.quit.mockClear();
  h.whenReady.mockClear();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => vi.useRealTimers());

describe('单实例锁', () => {
  it('未取得锁：立即 quit，且不进入 whenReady 建窗', async () => {
    h.lockGranted = false;
    vi.resetModules();
    await import('../../src/main/index');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(h.quit).toHaveBeenCalledTimes(1);
    expect(h.whenReady).not.toHaveBeenCalled();
    expect(h.windows).toHaveLength(0);
    expect(h.appEvents.has('second-instance')).toBe(false);
    expect(h.appEvents.has('activate')).toBe(false);
  });
  it('second-instance：最小化窗口先 restore，再 show + focus', async () => {
    await bootApp();
    const win = h.windows[0];
    const show = vi.spyOn(win, 'show');
    const focus = vi.spyOn(win, 'focus');
    const restore = vi.spyOn(win, 'restore');
    win.minimized = true;
    fire(h.appEvents.get('second-instance'), {}, [], '/tmp', {});
    expect(restore).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(win.minimized).toBe(false);
    show.mockClear();
    focus.mockClear();
    restore.mockClear();
    fire(h.appEvents.get('second-instance'), {}, [], '/tmp', {});
    expect(restore).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
  });
  it('second-instance：主窗口已关闭时不抛错也不新建窗口', async () => {
    await bootApp();
    const win = h.windows[0];
    fire(win.events.get('closed'));
    expect(() =>
      fire(h.appEvents.get('second-instance'), {}, [], '/tmp', {}),
    ).not.toThrow();
    expect(h.windows).toHaveLength(1);
  });
});

describe('导航与重定向拦截', () => {
  it('will-navigate：只放行入口本身，拒绝前缀伪装与外站', async () => {
    await bootApp();
    const win = h.windows[0];
    const nav = win.webContents.events.get('will-navigate');
    const entry = pathToFileURL(win.loaded.file ?? '').toString();
    const allowed = { preventDefault: vi.fn() };
    fire(nav, allowed, entry + '#/progress');
    expect(allowed.preventDefault).not.toHaveBeenCalled();
    for (const url of [
      'https://evil.example/',
      'file:///C:/Windows/System32/calc.exe',
      'file:///C:/app/renderer/index.html.evil',
      entry + '.evil/',
      entry.replace(/index\.html$/, 'index.html.evil'),
    ]) {
      const blocked = { preventDefault: vi.fn() };
      fire(nav, blocked, url);
      expect(blocked.preventDefault).toHaveBeenCalledTimes(1);
    }
  });
  it('will-redirect：应用自身地址放行，外站与前缀伪装拦截', async () => {
    await bootApp();
    const win = h.windows[0];
    const redirect = win.webContents.events.get('will-redirect');
    const entry = pathToFileURL(win.loaded.file ?? '').toString();
    const allowed = { preventDefault: vi.fn() };
    fire(redirect, allowed, entry + '#/today');
    expect(allowed.preventDefault).not.toHaveBeenCalled();
    for (const url of [
      'https://evil.example/',
      entry + '.evil/',
      entry.replace(/index\.html$/, 'index.html.evil'),
    ]) {
      const blocked = { preventDefault: vi.fn() };
      fire(redirect, blocked, url);
      expect(blocked.preventDefault).toHaveBeenCalledTimes(1);
    }
  });
  it('开发期：入口 URL 与 hash 路由可导航，主机/路径/查询伪装被拦截', async () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:8088');
    await bootApp();
    const win = h.windows[0];
    expect(win.loaded.url).toBe('http://localhost:8088#/today');
    const nav = win.webContents.events.get('will-navigate');
    const redirect = win.webContents.events.get('will-redirect');
    for (const event of [nav, redirect]) {
      for (const url of [
        'http://localhost:8088#/today',
        'http://localhost:8088#/progress',
        'http://localhost:8088',
      ]) {
        const allowed = { preventDefault: vi.fn() };
        fire(event, allowed, url);
        expect(allowed.preventDefault).not.toHaveBeenCalled();
      }
      for (const url of [
        'http://localhost:8088.evil/',
        'http://localhost:8088@evil.example/',
        'http://localhost:8088/other',
        'http://localhost:8088/?x=1#/today',
        'https://localhost:8088#/today',
      ]) {
        const blocked = { preventDefault: vi.fn() };
        fire(event, blocked, url);
        expect(blocked.preventDefault).toHaveBeenCalledTimes(1);
      }
    }
  });
});

describe('权限与 webview', () => {
  it('权限请求只放行 media，其余一律拒绝', async () => {
    await bootApp();
    const win = h.windows[0];
    const trusted = pathToFileURL(win.loaded.file ?? '').toString();
    const wc = { getURL: () => trusted };
    expect(h.permissionHandlers).toHaveLength(1);
    const handler = h.permissionHandlers[0];
    const granted: boolean[] = [];
    handler(wc, 'media', (ok) => granted.push(ok));
    handler(wc, 'geolocation', (ok) => granted.push(ok));
    handler(wc, 'clipboard-read', (ok) => granted.push(ok));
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
describe('权限请求与权限检查', () => {
  it('权限请求只放行 media 且来源可信，其余一律拒绝', async () => {
    await bootApp();
    const win = h.windows[0];
    expect(h.permissionHandlers).toHaveLength(1);
    const handler = h.permissionHandlers[0];
    const trusted = pathToFileURL(win.loaded.file ?? '').toString();
    const granted: boolean[] = [];
    const ask = (
      wc: unknown,
      permission: string,
      details?: { requestingUrl?: string },
    ): void => {
      handler(wc, permission, (ok) => granted.push(ok), details);
    };
    ask({ getURL: () => trusted }, 'media');
    ask({ getURL: () => trusted + '#/today' }, 'media');
    ask({ getURL: () => 'https://evil.example/' }, 'media');
    ask({ getURL: () => trusted + '.evil/' }, 'media');
    ask({ getURL: () => trusted }, 'geolocation');
    ask({ getURL: () => trusted }, 'clipboard-read');
    expect(granted).toEqual([true, true, false, false, false, false]);
  });
  it('权限请求优先 wc.getURL，取不到才回退 details.requestingUrl', async () => {
    await bootApp();
    const win = h.windows[0];
    const handler = h.permissionHandlers[0];
    const trusted = pathToFileURL(win.loaded.file ?? '').toString();
    const granted: boolean[] = [];
    const ask = (wc: unknown, details?: { requestingUrl?: string }): void => {
      handler(wc, 'media', (ok) => granted.push(ok), details);
    };
    // wc 明确是外站时，details 里的可信 URL 不能翻案
    ask({ getURL: () => 'https://evil.example/' }, { requestingUrl: trusted });
    // wc 无 URL（空串）时回退 details
    ask({ getURL: () => '' }, { requestingUrl: trusted });
    // wc 已销毁抛错时同样回退 details
    ask(
      {
        getURL: () => {
          throw new Error('destroyed');
        },
      },
      { requestingUrl: trusted },
    );
    ask({ getURL: () => '' }, { requestingUrl: 'https://evil.example/' });
    ask({ getURL: () => '' });
    ask(null, { requestingUrl: trusted });
    expect(granted).toEqual([false, true, true, false, false, true]);
  });
  it('权限检查同样只对 media 且来源可信返回 true', async () => {
    await bootApp();
    const win = h.windows[0];
    expect(h.permissionChecks).toHaveLength(1);
    const check = h.permissionChecks[0];
    const trusted = pathToFileURL(win.loaded.file ?? '').toString();
    const wc = (url: string): { getURL: () => string } => ({
      getURL: () => url,
    });
    expect(
      check(wc(trusted), 'media', 'file://', { requestingUrl: trusted }),
    ).toBe(true);
    expect(check(wc(trusted + '#/today'), 'media', 'file://', {})).toBe(true);
    expect(
      check(wc('https://evil.example/'), 'media', 'https://evil.example', {}),
    ).toBe(false);
    expect(check(wc(trusted + '.evil/'), 'media', 'file://', {})).toBe(false);
    expect(
      check(wc(trusted), 'geolocation', 'file://', { requestingUrl: trusted }),
    ).toBe(false);
    expect(check(wc(trusted), 'notifications', 'file://', {})).toBe(false);
    expect(check(wc(''), 'media', '', { requestingUrl: trusted })).toBe(true);
    expect(
      check(null, 'media', '', { requestingUrl: 'https://evil.example/' }),
    ).toBe(false);
  });
});
