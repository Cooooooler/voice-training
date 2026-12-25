import type {
  CourseRecordingItem,
  FemininityAnalysisResult,
  RecordingAiAnalysis,
  RecordingItem,
  Res,
  VTState,
} from '@vt/shared';
import type { IpcMainInvokeEvent } from 'electron';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { isTrustedRendererUrl } from './app-url';
import { showAiDoneNotification } from './notify';
import {
  commitRecording,
  discardRecording,
  ensureDirs,
  listCourseRecordings,
  listRecordingAi,
  listRecordings,
  mimeOf,
  paths,
  readRecording,
  readState,
  removeRecording,
  resetAllData,
  saveBaselineRecording,
  saveCourseRecording,
  saveRecording,
  saveRecordingAi,
  sweepRecordings,
  writeState,
} from './storage';

function msg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** 一次录音的体积上限：30 分钟 opus 约 25MB，128MB 足够挡住误传的整块内存 */
const MAX_RECORDING_BYTES = 128 * 1024 * 1024;

/** 渲染进程是不可信输入源：进主进程前先把形状钉死，别让下游替它猜 */
function assertRecord(v: unknown, what: string): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    throw new Error(what + ' 必须是对象');
  }
  return v as Record<string, unknown>;
}

function assertString(v: unknown, what: string): string {
  if (typeof v !== 'string' || !v.length)
    throw new Error(what + ' 必须是非空字符串');
  return v;
}

function fail(e: unknown): Res<never> {
  return { ok: false, error: msg(e) };
}

/** 只认主窗口主 frame：子 frame 的 parent 非 null，缺失 senderFrame 也拒绝 */
function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  try {
    const frame = event?.senderFrame;
    if (!frame || frame.parent !== null) return false;
    return isTrustedRendererUrl(frame.url);
  } catch {
    return false;
  }
}

/** 所有通道的统一入口：发送方不可信时直接返回失败信封，不触碰任何下游 */
function handle(
  channel: string,
  listener: (event: IpcMainInvokeEvent, ...args: any[]) => unknown,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedSender(event)) {
      return { ok: false, error: '发送方不受信任' } satisfies Res<never>;
    }
    return listener(event, ...args);
  });
}

export function registerIpc(): void {
  handle('state:load', async (): Promise<Res<{ state: VTState | null }>> => {
    try {
      const text = await readState();
      return { ok: true, state: text ? (JSON.parse(text) as VTState) : null };
    } catch (e) {
      return fail(e);
    }
  });

  handle(
    'state:save',
    async (_e, state: VTState): Promise<Res<{ savedAt: number }>> => {
      try {
        // writeState 只认对象载荷（"abc" / 123 / 数组都会被它拒掉），这里先拦一道，
        // 避免 JSON.stringify(undefined) 这种「连字符串都没有」的入参走到下游
        const text = JSON.stringify(assertRecord(state, 'state'), null, 2);
        return { ok: true, ...(await writeState(text)) };
      } catch (e) {
        return fail(e);
      }
    },
  );

  handle('rec:list', async (): Promise<Res<{ items: RecordingItem[] }>> => {
    try {
      await ensureDirs();
      return { ok: true, items: await listRecordings() };
    } catch (e) {
      return fail(e);
    }
  });

  handle(
    'rec:save',
    async (
      _e,
      input: {
        round: string;
        week: string;
        name: string;
        data: Uint8Array;
      },
    ): Promise<Res<{ rel: string; bytes: number }>> => {
      try {
        const raw = assertRecord(input, 'rec:save 入参');
        const round = assertString(raw['round'], 'round');
        const week = assertString(raw['week'], 'week');
        const name = assertString(raw['name'], 'name');
        const data = raw['data'];
        // 结构化克隆后应当是 Uint8Array；长度先看再写盘，避免超限内容落进磁盘
        if (!(data instanceof Uint8Array))
          throw new Error('data 必须是 Uint8Array');
        if (data.length > MAX_RECORDING_BYTES) throw new Error('录音体积超限');
        return { ok: true, ...(await saveRecording(round, week, name, data)) };
      } catch (e) {
        return fail(e);
      }
    },
  );

  handle(
    'rec:saveBaseline',
    async (
      _e,
      input: { data: Uint8Array },
    ): Promise<Res<{ rel: string; bytes: number }>> => {
      try {
        const raw = assertRecord(input, 'rec:saveBaseline 入参');
        const data = raw['data'];
        if (!(data instanceof Uint8Array))
          throw new Error('data 必须是 Uint8Array');
        if (data.length > MAX_RECORDING_BYTES) throw new Error('录音体积超限');
        return { ok: true, ...(await saveBaselineRecording(data)) };
      } catch (e) {
        return fail(e);
      }
    },
  );

  handle('rec:remove', async (_e, rel: string): Promise<Res> => {
    try {
      await removeRecording(rel);
      return { ok: true };
    } catch (e) {
      return fail(e);
    }
  });

  handle('rec:commit', async (_e, rel: string): Promise<Res> => {
    try {
      await commitRecording(assertString(rel, 'rel'));
      return { ok: true };
    } catch (e) {
      return fail(e);
    }
  });

  handle('rec:discard', async (_e, rel: string): Promise<Res> => {
    try {
      await discardRecording(assertString(rel, 'rel'));
      return { ok: true };
    } catch (e) {
      return fail(e);
    }
  });

  handle(
    'rec:sweep',
    async (
      _e,
      used: string[],
    ): Promise<Res<{ removed: number; committed: number }>> => {
      try {
        if (!Array.isArray(used) || used.some((r) => typeof r !== 'string')) {
          throw new Error('used 必须是字符串数组');
        }
        return { ok: true, ...(await sweepRecordings(used)) };
      } catch (e) {
        return fail(e);
      }
    },
  );

  handle(
    'rec:read',
    async (
      _e,
      rel: string,
    ): Promise<Res<{ data: Uint8Array; mime: string }>> => {
      try {
        const data = await readRecording(rel);
        if (!data) throw new Error('文件不存在：' + rel);
        return { ok: true, data, mime: mimeOf(rel) };
      } catch (e) {
        return fail(e);
      }
    },
  );

  handle('rec:openFolder', async (): Promise<Res<{ dir: string }>> => {
    try {
      const dir = paths().recDir;
      await ensureDirs();
      await shell.openPath(dir);
      return { ok: true, dir };
    } catch (e) {
      return fail(e);
    }
  });

  handle('rec:aiList', (): Res<{ items: RecordingAiAnalysis[] }> => {
    try {
      return { ok: true, items: listRecordingAi() };
    } catch (e) {
      return fail(e);
    }
  });

  handle(
    'rec:aiSave',
    async (
      _e,
      input: { rel: string; result: FemininityAnalysisResult },
    ): Promise<Res<{ analyzedAt: number }>> => {
      try {
        const raw = assertRecord(input, 'rec:aiSave 入参');
        const rel = assertString(raw['rel'], 'rel');
        const result = assertRecord(raw['result'], 'result');
        const analyzedAt = await saveRecordingAi(
          rel,
          result as unknown as FemininityAnalysisResult,
        );
        return { ok: true, analyzedAt };
      } catch (e) {
        return fail(e);
      }
    },
  );

  handle(
    'rec:courseList',
    async (): Promise<Res<{ items: CourseRecordingItem[] }>> => {
      try {
        return { ok: true, items: await listCourseRecordings() };
      } catch (e) {
        return fail(e);
      }
    },
  );

  handle(
    'rec:courseSave',
    async (
      _e,
      input: {
        round: string;
        week: string;
        date: string;
        dayIndex: number;
        itemId: string;
        name: string;
        data: Uint8Array;
      },
    ): Promise<Res<{ rel: string; bytes: number }>> => {
      try {
        const raw = assertRecord(input, 'rec:courseSave 入参');
        const round = assertString(raw['round'], 'round');
        const week = assertString(raw['week'], 'week');
        const date = assertString(raw['date'], 'date');
        const dayIndex = raw['dayIndex'];
        if (typeof dayIndex !== 'number' || !Number.isInteger(dayIndex)) {
          throw new Error('dayIndex 必须是整数');
        }
        const itemId = assertString(raw['itemId'], 'itemId');
        const name = assertString(raw['name'], 'name');
        const data = raw['data'];
        if (!(data instanceof Uint8Array))
          throw new Error('data 必须是 Uint8Array');
        if (data.length > MAX_RECORDING_BYTES) throw new Error('录音体积超限');
        const saved = await saveCourseRecording({
          round,
          week,
          date,
          dayIndex,
          itemId,
          name,
          data,
        });
        return { ok: true, ...saved };
      } catch (e) {
        return fail(e);
      }
    },
  );

  handle('data:openFolder', async (): Promise<Res<{ dir: string }>> => {
    try {
      const dir = paths().dataDir;
      await ensureDirs();
      await shell.openPath(dir);
      return { ok: true, dir };
    } catch (e) {
      return fail(e);
    }
  });

  handle(
    'data:export',
    async (
      _e,
      text: string,
      suggestedName: string,
    ): Promise<Res<{ path: string }>> => {
      try {
        if (typeof text !== 'string') throw new Error('text 必须是字符串');
        const res = await dialog.showSaveDialog({
          title: '导出全部数据',
          // 建议名来自渲染进程：掐掉目录成分，别让它把默认路径拽到别处
          defaultPath: join(
            app.getPath('downloads'),
            basename(assertString(suggestedName, 'suggestedName')),
          ),
          filters: [{ name: 'JSON', extensions: ['json'] }],
        });
        if (res.canceled || !res.filePath) throw new Error('已取消');
        await writeFile(res.filePath, text, 'utf8');
        return { ok: true, path: res.filePath };
      } catch (e) {
        return fail(e);
      }
    },
  );

  handle('app:info', (): Res<{ root: string; version: string }> => ({
    ok: true,
    root: paths().root,
    version: app.getVersion(),
  }));

  handle('app:notify-ai-done', (_e, input: unknown): Res => {
    try {
      const raw = assertRecord(input, 'app:notify-ai-done 入参');
      const rel = assertString(raw['rel'], 'rel');
      const title = assertString(raw['title'], 'title');
      const body = assertString(raw['body'], 'body');
      showAiDoneNotification({ rel, title, body });
      return { ok: true };
    } catch (e) {
      return fail(e);
    }
  });

  handle('data:reset', async (): Promise<Res> => {
    try {
      await resetAllData();
      return { ok: true };
    } catch (e) {
      return fail(e);
    }
  });

  // 自绘窗口按钮（最小化 / 最大化·还原 / 关闭）只认发送方所在的窗口；
  // 找不到窗口（页面正在销毁）时静默成功，方法不存在时跳过，抛错折成失败信封。
  handle('window:minimize', (event): Res => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win && typeof win.minimize === 'function') win.minimize();
      return { ok: true };
    } catch (e) {
      return fail(e);
    }
  });

  handle('window:toggle-maximize', (event): Res => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win) {
        if (typeof win.isMaximized === 'function' && win.isMaximized()) {
          if (typeof win.unmaximize === 'function') win.unmaximize();
        } else if (typeof win.maximize === 'function') {
          win.maximize();
        }
      }
      return { ok: true };
    } catch (e) {
      return fail(e);
    }
  });

  handle('window:close', (event): Res => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win && typeof win.close === 'function') win.close();
      return { ok: true };
    } catch (e) {
      return fail(e);
    }
  });

  handle('window:is-maximized', (event): Res<{ maximized: boolean }> => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender);
      const maximized =
        win && typeof win.isMaximized === 'function' && win.isMaximized();
      return { ok: true, maximized: Boolean(maximized) };
    } catch (e) {
      return fail(e);
    }
  });
}
