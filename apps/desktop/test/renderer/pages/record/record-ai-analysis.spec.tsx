import RecordPage from '@/pages/RecordPage';
import {
  installVt,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FemininityAnalysisResult } from '@vt/core';
import type { RecordingAiAnalysis, RecordingItem, VTApi } from '@vt/shared';
import { toast as sonnerToast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const analysis = vi.hoisted(() => ({
  analyzeFemininityRecording: vi.fn(),
}));

vi.mock('@/lib/femininity-analysis', () => ({
  analyzeFemininityRecording: analysis.analyzeFemininityRecording,
}));

vi.mock('@/components/AudioAnalysisDrawer', () => ({
  AudioAnalysisDrawer: () => null,
}));

const REL = 'R01/W01/a.webm';
const DONE_TOAST = `${REL} 已ai分析完成，请前往录音库查看。`;
const FAILED_TOAST = 'AI 分析失败：模型加载失败';

function makeResult(): FemininityAnalysisResult {
  const windows = [{ startSec: 0.5, endSec: 2.02, score: 62.5 }];
  return {
    modelVersion: 'test-model',
    vad: {
      sileroSegmentCount: 1,
      segments: [{ startSec: 0.5, endSec: 2.02 }],
      discardedBreathLikeCount: 0,
      trimmedSegmentCount: 0,
      speechSeconds: 1.52,
    },
    vfp: {
      standardScore: 62.46,
      windowCount: 1,
      windowDurationSec: 1.515,
      windows,
    },
    naturalness: {
      score: 88.24,
      windowCount: 1,
      windowDurationSec: 1.515,
      windows: [{ ...windows[0], score: 88.24 }],
    },
    f0: {
      meanHz: 185.4,
      standardDeviationHz: 4.2,
      voicedFrameCount: 57,
      voicedWindowCount: 1,
      windowHz: [185.4],
    },
    composite: {
      baseScore: 67.04,
      finalScore: 67.04,
      cap: null,
      rule: 'continuous',
      limited: false,
      boosted: false,
    },
  };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function item(overrides: Partial<RecordingItem> = {}): RecordingItem {
  return {
    rel: REL,
    round: 'R01',
    week: 'W01',
    size: 2048,
    mtime: 1,
    ...overrides,
  };
}

function storedRecord(): RecordingAiAnalysis {
  return { rel: REL, analyzedAt: 123, result: makeResult() };
}

const createObjectURL = vi.fn(() => 'blob:audio/webm:1');
const revokeObjectURL = vi.fn();
let originalCreateObjectURL: PropertyDescriptor | undefined;
let originalRevokeObjectURL: PropertyDescriptor | undefined;

beforeEach(() => {
  sonnerToast.dismiss();
  resetStores(stateWithPlan());
  analysis.analyzeFemininityRecording.mockReset();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  originalCreateObjectURL = Object.getOwnPropertyDescriptor(
    URL,
    'createObjectURL',
  );
  originalRevokeObjectURL = Object.getOwnPropertyDescriptor(
    URL,
    'revokeObjectURL',
  );
  Object.defineProperty(URL, 'createObjectURL', {
    value: createObjectURL,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: revokeObjectURL,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  cleanup();
  if (originalCreateObjectURL) {
    Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
  } else {
    Reflect.deleteProperty(URL, 'createObjectURL');
  }
  if (originalRevokeObjectURL) {
    Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL);
  } else {
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  }
});

interface RecOptions {
  aiItems?: RecordingAiAnalysis[];
  aiList?: VTApi['rec']['aiList'];
  aiSave?: VTApi['rec']['aiSave'];
  remove?: VTApi['rec']['remove'];
  notify?: VTApi['notify'];
}

function installRec(opts: RecOptions = {}): void {
  const list = vi.fn(async () => ({ ok: true as const, items: [item()] }));
  const read = vi.fn(async () => ({
    ok: true as const,
    data: new Uint8Array([1, 2]),
    mime: 'audio/webm',
  }));
  const aiList =
    opts.aiList ??
    vi.fn(async () => ({ ok: true as const, items: opts.aiItems ?? [] }));
  const aiSave =
    opts.aiSave ?? vi.fn(async () => ({ ok: true as const, analyzedAt: 456 }));
  installVt({
    ...(opts.notify ? { notify: opts.notify } : {}),
    rec: {
      list,
      read,
      aiList,
      aiSave,
      ...(opts.remove ? { remove: opts.remove } : {}),
    },
  });
}

function row(): HTMLElement {
  const cell = screen.getByText(REL);
  const tr = cell.closest('tr');
  if (!tr) throw new Error('未找到录音行');
  return tr;
}

function trigger(): HTMLElement {
  return within(row()).getByRole('button', { name: '更多操作 ' + REL });
}

async function openMenu(
  user: ReturnType<typeof userEvent.setup>,
): Promise<HTMLElement> {
  await user.click(trigger());
  return screen.findByRole('menu');
}

async function clickMenuItem(
  user: ReturnType<typeof userEvent.setup>,
  name: string | RegExp,
): Promise<void> {
  const menu = await openMenu(user);
  await user.click(within(menu).getByRole('menuitem', { name }));
}

async function closeDrawer(
  user: ReturnType<typeof userEvent.setup>,
): Promise<void> {
  await user.keyboard('{Escape}');
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
}

describe('RecordPage AI 分析', () => {
  it('点击进行ai分析：不打开抽屉，三点按钮不变，仅菜单项变 正在ai分析；完成后 toast 并可 查看ai分析', async () => {
    const user = userEvent.setup();
    const pending = deferred<FemininityAnalysisResult>();
    const result = makeResult();
    analysis.analyzeFemininityRecording.mockReturnValue(pending.promise);
    const aiSave = vi.fn(async () => ({ ok: true as const, analyzedAt: 456 }));
    installRec({ aiSave });

    renderPage(<RecordPage />);
    expect(await screen.findByText(REL)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const menu = await openMenu(user);
    const start = within(menu).getByRole('menuitem', { name: '进行ai分析' });
    expect(start).toBeEnabled();
    await user.click(start);
    expect(analysis.analyzeFemininityRecording).toHaveBeenCalledTimes(1);
    expect(analysis.analyzeFemininityRecording).toHaveBeenCalledWith(REL);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(aiSave).not.toHaveBeenCalled();

    // 外层三个点保持原样：仍是「更多操作」按钮，无 aria-busy、无 spinner
    const ellipsis = trigger();
    expect(ellipsis).not.toHaveAttribute('aria-busy');
    expect(ellipsis.querySelector('svg.animate-spin')).toBeNull();
    expect(
      within(row()).queryByRole('button', { name: /正在ai分析/ }),
    ).toBeNull();

    const busyMenu = await openMenu(user);
    const busyItem = within(busyMenu).getByRole('menuitem', {
      name: '正在ai分析',
    });
    expect(busyItem).toHaveAttribute('aria-busy', 'true');
    expect(busyItem.querySelector('svg.animate-spin')).not.toBeNull();
    expect(within(busyMenu).queryByText('进行ai分析')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    pending.resolve(result);

    await waitFor(() =>
      expect(aiSave).toHaveBeenCalledWith({ rel: REL, result }),
    );
    expect(await screen.findByText(DONE_TOAST)).toBeInTheDocument();
    expect(window.vt.notify.aiDone).toHaveBeenCalledExactlyOnceWith({
      rel: REL,
      title: 'AI 分析完成',
      body: DONE_TOAST,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger()).not.toHaveAttribute('aria-busy');

    const doneMenu = await openMenu(user);
    expect(
      within(doneMenu).getByRole('menuitem', { name: '查看ai分析' }),
    ).toBeInTheDocument();
    expect(within(doneMenu).queryByText('进行ai分析')).toBeNull();
    await user.click(
      within(doneMenu).getByRole('menuitem', { name: '查看ai分析' }),
    );
    const ready = await screen.findByRole('dialog', {
      name: 'AI 分析 · ' + REL,
    });
    expect(await within(ready).findByText('女性化参考分')).toBeInTheDocument();
    expect(within(ready).getByText('67.0')).toHaveTextContent('67.0 / 100');
    expect(analysis.analyzeFemininityRecording).toHaveBeenCalledTimes(1);
  });

  it('aiList 已有记录：直接显示 查看ai分析，点击只打开抽屉不重跑分析也不保存', async () => {
    const user = userEvent.setup();
    const aiSave = vi.fn();
    installRec({ aiItems: [storedRecord()], aiSave });

    renderPage(<RecordPage />);
    expect(await screen.findByText(REL)).toBeInTheDocument();

    const menu = await openMenu(user);
    expect(
      within(menu).getByRole('menuitem', { name: '查看ai分析' }),
    ).toBeInTheDocument();
    expect(within(menu).queryByText('进行ai分析')).toBeNull();
    await user.click(
      within(menu).getByRole('menuitem', { name: '查看ai分析' }),
    );

    const dialog = await screen.findByRole('dialog', {
      name: 'AI 分析 · ' + REL,
    });
    expect(await within(dialog).findByText('女性化参考分')).toBeInTheDocument();
    expect(within(dialog).getByText('67.0')).toHaveTextContent('67.0 / 100');
    expect(analysis.analyzeFemininityRecording).not.toHaveBeenCalled();
    expect(aiSave).not.toHaveBeenCalled();
  });

  it('分析失败：弹出错误提示、不打开抽屉、无完成 toast，菜单恢复 进行ai分析 且可重试成功', async () => {
    const user = userEvent.setup();
    analysis.analyzeFemininityRecording
      .mockRejectedValueOnce(new Error('模型加载失败'))
      .mockResolvedValueOnce(makeResult());
    const aiSave = vi.fn(async () => ({ ok: true as const, analyzedAt: 456 }));
    installRec({ aiSave });

    renderPage(<RecordPage />);
    expect(await screen.findByText(REL)).toBeInTheDocument();
    await clickMenuItem(user, '进行ai分析');

    expect(await screen.findByText(FAILED_TOAST)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(DONE_TOAST)).not.toBeInTheDocument();
    expect(aiSave).not.toHaveBeenCalled();

    const menu = await openMenu(user);
    expect(
      within(menu).getByRole('menuitem', { name: '进行ai分析' }),
    ).toBeInTheDocument();
    expect(within(menu).queryByText('查看ai分析')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    await clickMenuItem(user, '进行ai分析');
    expect(analysis.analyzeFemininityRecording).toHaveBeenCalledTimes(2);
    expect(analysis.analyzeFemininityRecording).toHaveBeenLastCalledWith(REL);
    expect(aiSave).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(DONE_TOAST)).toBeInTheDocument();
  });

  it('aiSave 失败也弹出错误提示，菜单恢复 进行ai分析 且无完成 toast', async () => {
    const user = userEvent.setup();
    analysis.analyzeFemininityRecording.mockResolvedValue(makeResult());
    const aiSave = vi.fn(async () => ({
      ok: false as const,
      error: '写库失败',
    }));
    installRec({ aiSave });

    renderPage(<RecordPage />);
    expect(await screen.findByText(REL)).toBeInTheDocument();
    await clickMenuItem(user, '进行ai分析');

    expect(
      await screen.findByText('AI 分析失败：写库失败'),
    ).toBeInTheDocument();
    expect(screen.queryByText(DONE_TOAST)).not.toBeInTheDocument();
    expect(aiSave).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const menu = await openMenu(user);
    expect(
      within(menu).getByRole('menuitem', { name: '进行ai分析' }),
    ).toBeInTheDocument();
    expect(within(menu).queryByText('查看ai分析')).toBeNull();
  });

  it('分析中再次点击 正在ai分析 不重复请求；完成后可从菜单打开结果', async () => {
    const user = userEvent.setup();
    const pending = deferred<FemininityAnalysisResult>();
    analysis.analyzeFemininityRecording.mockReturnValue(pending.promise);
    installRec();

    renderPage(<RecordPage />);
    expect(await screen.findByText(REL)).toBeInTheDocument();
    await clickMenuItem(user, '进行ai分析');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await clickMenuItem(user, '正在ai分析');
    expect(analysis.analyzeFemininityRecording).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    pending.resolve(makeResult());
    expect(await screen.findByText(DONE_TOAST)).toBeInTheDocument();

    await clickMenuItem(user, '查看ai分析');
    const dialog = await screen.findByRole('dialog', {
      name: 'AI 分析 · ' + REL,
    });
    expect(await within(dialog).findByText('女性化参考分')).toBeInTheDocument();
    expect(analysis.analyzeFemininityRecording).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['拒绝', vi.fn(async () => Promise.reject(new Error('通知不可用')))],
    ['信封', vi.fn(async () => ({ ok: false as const, error: '通知不可用' }))],
    ['旧版 preload 缺 notify', undefined],
  ])(
    '系统通知%s时不影响分析成功：toast 照常、菜单回到 查看ai分析',
    async (_name, aiDone) => {
      const user = userEvent.setup();
      analysis.analyzeFemininityRecording.mockResolvedValue(makeResult());
      installRec(aiDone ? { notify: { aiDone } } : {});
      if (!aiDone) delete (window.vt as Partial<VTApi>).notify;
      renderPage(<RecordPage />);
      expect(await screen.findByText(REL)).toBeInTheDocument();
      await clickMenuItem(user, '进行ai分析');

      expect(await screen.findByText(DONE_TOAST)).toBeInTheDocument();
      if (aiDone) {
        expect(aiDone).toHaveBeenCalledWith({
          rel: REL,
          title: 'AI 分析完成',
          body: DONE_TOAST,
        });
      }
      const menu = await openMenu(user);
      expect(
        within(menu).getByRole('menuitem', { name: '查看ai分析' }),
      ).toBeInTheDocument();
      expect(within(menu).queryByText('进行ai分析')).toBeNull();
    },
  );

  it('删除成功后清理该录音的 AI 记录，菜单回到 进行ai分析', async () => {
    const user = userEvent.setup();
    const remove = vi.fn(async (_rel: string) => ({ ok: true as const }));
    const aiList = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, items: [storedRecord()] })
      .mockResolvedValue({ ok: true, items: [] });
    installRec({ aiList, remove });

    renderPage(<RecordPage />);
    expect(await screen.findByText(REL)).toBeInTheDocument();
    await clickMenuItem(user, '查看ai分析');
    await closeDrawer(user);

    await clickMenuItem(user, /删除/);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /删\s*除/ }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith(REL));
    expect(await screen.findByText('已删除 ' + REL)).toBeInTheDocument();

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    const menu = await openMenu(user);
    expect(
      within(menu).getByRole('menuitem', { name: '进行ai分析' }),
    ).toBeInTheDocument();
    expect(within(menu).queryByText('查看ai分析')).toBeNull();
  });
});
