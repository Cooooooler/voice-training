import { promises as fsp } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeWebContents {
  events: Map<string, (...args: unknown[]) => void>;
  openHandler?: (details: { url: string }) => unknown;
  executeJavaScript: () => Promise<unknown>;
  setWindowOpenHandler: (fn: (details: { url: string }) => unknown) => void;
  on: (event: string, fn: (...args: unknown[]) => void) => void;
}

interface FakeWin {
  options: Record<string, unknown>;
  events: Map<string, (...args: unknown[]) => void>;
  loaded: { url?: string; file?: string; opts?: unknown };
  webContents: FakeWebContents;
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
}));

vi.mock('electron', () => {
  class BrowserWindow implements FakeWin {
    options: Record<string, unknown>;
    events = new Map<string, (...args: unknown[]) => void>();
    loaded: { url?: string; file?: string; opts?: unknown } = {};
    webContents: FakeWebContents;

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
      this.loaded.file = file;
      this.loaded.opts = opts;
    }
    show(): void {}
    close(): void {}
  }

  return {
    app: {
      whenReady: () => Promise.resolve(),
      on: (event: string, fn: (...args: unknown[]) => void) => {
        h.appEvents.set(event, fn);
      },
      quit: () => undefined,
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

const ORIGINAL_DATA_ROOT = process.env.VT_DATA_ROOT;
const ORIGINAL_RENDERER_URL = process.env['ELECTRON_RENDERER_URL'];
let root = '';

/** import 一次 index.ts：模块顶层会挂 app 事件，whenReady 里走迁移/建目录/建窗口 */
async function bootApp(): Promise<void> {
  vi.resetModules();
  await import('./index');
  await vi.waitFor(() => {
    expect(h.windows.length).toBe(1);
  });
}

/** 触发一次事件处理器，并回传它收到的 event 对象 */
function fire(
  handler: ((...args: unknown[]) => void) | undefined,
  ...args: unknown[]
): unknown {
  if (!handler) throw new Error('处理器未注册');
  return handler(...args);
}

beforeEach(async () => {
  root = await fsp.mkdtemp(join(tmpdir(), 'vt-main-'));
  process.env.VT_DATA_ROOT = root;
  delete process.env['ELECTRON_RENDERER_URL'];
  h.appEvents.clear();
  h.windows.length = 0;
  h.permissionHandlers.length = 0;
  h.opened.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (ORIGINAL_DATA_ROOT === undefined) delete process.env.VT_DATA_ROOT;
  else process.env.VT_DATA_ROOT = ORIGINAL_DATA_ROOT;
  if (ORIGINAL_RENDERER_URL === undefined) {
    delete process.env['ELECTRON_RENDERER_URL'];
  } else {
    process.env['ELECTRON_RENDERER_URL'] = ORIGINAL_RENDERER_URL;
  }
  await fsp.rm(root, { recursive: true, force: true });
});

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
    process.env['ELECTRON_RENDERER_URL'] = 'http://localhost:8088';
    await bootApp();
    expect(h.windows[0].loaded.url).toBe('http://localhost:8088#/today');
    expect(h.windows[0].loaded.file).toBeUndefined();
  });

  it('新窗口一律 deny，只有 http(s) 交 shell.openExternal', async () => {
    await bootApp();
    const open = h.windows[0].webContents.openHandler;
    if (!open) throw new Error('未注册 setWindowOpenHandler');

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
