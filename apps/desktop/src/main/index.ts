import { app, BrowserWindow, session, shell } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { closeDb } from './db';
import { registerIpc } from './ipc';
import { ensureDirs, migrateLegacyData } from './storage';
import {
  applyTitleBarTheme,
  TITLEBAR_COLORS,
  TITLEBAR_HEIGHT,
  WINDOW_BACKGROUND,
} from './titlebar';

let mainWindow: BrowserWindow | null = null;

/** 应用图标：源码运行（src/main）与构建产物（out/main）往上两级都是 apps/desktop */
const APP_ICON = join(__dirname, '../../resources/icon.png');

/**
 * 只把 http(s) 交给系统浏览器：渲染进程能构造出任意 URL（file: / ms-*: / 自定义协议），
 * 原样丢给 shell 等于把「用什么程序打开什么」的决定权交给页面。
 */
function openExternalSafe(raw: string): void {
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      void shell.openExternal(url.toString());
      return;
    }
    console.warn('[main] 拒绝非 http(s) 的外部链接：' + raw);
  } catch {
    console.warn('[main] 拒绝无法解析的外部链接：' + raw);
  }
}

function createWindow(): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  // 渲染进程用 hash 路由（打包后是 file://）：deep link 没有服务器回落，
  // 因此默认落点是今天的 #/today
  const fileUrl = pathToFileURL(
    join(__dirname, '../renderer/index.html'),
  ).toString();
  const entry = devUrl ?? fileUrl;

  mainWindow = new BrowserWindow({
    icon: APP_ICON,
    width: 1180,
    height: 900,
    minWidth: 940,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: WINDOW_BACKGROUND,
    title: '声音训练 · 100 天',
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 14, y: 12 } }
      : {
          titleBarOverlay: {
            ...TITLEBAR_COLORS.light,
            height: TITLEBAR_HEIGHT,
          },
        }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // preload 只 require('electron') 的 contextBridge / ipcRenderer：沙箱下这两个仍可用，
      // 因此没有理由关掉进程沙箱（关掉等于让渲染进程的漏洞直通 Node）
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  applyTitleBarTheme(mainWindow, 'light');

  mainWindow.on('ready-to-show', () => mainWindow?.show());

  let flushed = false;
  mainWindow.on('close', (event) => {
    if (flushed || !mainWindow) return;
    event.preventDefault();
    const win = mainWindow;
    const flush = win.webContents.executeJavaScript(
      'window.__vtFlush ? window.__vtFlush() : undefined',
    );
    const timeout = new Promise((resolve) => setTimeout(resolve, 1500));
    void Promise.race([flush.catch(() => undefined), timeout]).then(() => {
      flushed = true;
      win.close();
    });
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // 新窗口一律不开（本应用没有第二窗口），只有 http(s) 交系统浏览器
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: 'deny' };
  });

  // 导航只认自己的入口：页面里任何指向别处（含 file:// 到别的文件、外站）的跳转都拦下
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(entry)) return;
    event.preventDefault();
    console.warn('[main] 拦截导航：' + url);
  });

  if (devUrl) {
    void mainWindow.loadURL(devUrl + '#/today');
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'), {
      hash: '/today',
    });
  }
}

// 本应用没有任何 <webview>：任何 attach 都当作异常拦掉
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => event.preventDefault());
});

app.whenReady().then(async () => {
  // 渲染进程只需要麦克风；通知、地理位置、剪贴板读、串口…一律拒绝
  session.defaultSession.setPermissionRequestHandler(
    (_wc, permission, callback) => {
      callback(permission === 'media');
    },
  );
  // 先迁移再建目录：迁移自己会建目标目录，而它必须在任何读写之前落地
  await migrateLegacyData();
  await ensureDirs();
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// 退出前释放 SQLite 连接（回滚日志/句柄随进程结束本会自清，这里显式收口更稳）
app.on('will-quit', () => {
  closeDb();
});
