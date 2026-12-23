import RecordPage from '@/pages/RecordPage';
import {
  installVt,
  makeAssessment,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { RecordingItem } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/AiAnalysisDrawer', () => ({
  AiAnalysisDrawer: () => null,
}));

vi.mock('@/lib/femininity-analysis', () => ({
  analyzeFemininityRecording: vi.fn(),
}));

vi.mock('@/components/AudioAnalysisDrawer', () => ({
  AudioAnalysisDrawer: (props: {
    open: boolean;
    rel: string | null;
    onClose: () => void;
  }) =>
    props.open ? (
      <div data-testid="analysis-drawer">
        <span>{props.rel}</span>
        <button onClick={props.onClose}>关闭分析</button>
      </div>
    ) : null,
}));

function item(overrides: Partial<RecordingItem> = {}): RecordingItem {
  return {
    rel: 'R01/W01/a.webm',
    round: 'R01',
    week: 'W01',
    size: 2048,
    mtime: 1,
    ...overrides,
  };
}

function okRead() {
  return vi.fn(async (_rel: string) => ({
    ok: true as const,
    data: new Uint8Array([1, 2]),
    mime: 'audio/webm',
  }));
}

async function openRowMenu(
  user: ReturnType<typeof userEvent.setup>,
): Promise<HTMLElement> {
  await user.click(
    screen.getByRole('button', { name: '更多操作 R01/W01/a.webm' }),
  );
  return screen.findByRole('menu');
}

async function chooseAction(
  user: ReturnType<typeof userEvent.setup>,
  name: string | RegExp,
): Promise<void> {
  const menu = await openRowMenu(user);
  await user.click(within(menu).getByRole('menuitem', { name }));
}

const IN_USE_HINT =
  '录音 R01/W01/a.webm 已被评估记录（2026-01-10 09:30）引用，不能删除';

let urlSeq = 0;
const createObjectURL = vi.fn((blob: Blob) => {
  urlSeq += 1;
  return 'blob:' + blob.type + ':' + urlSeq;
});
const revokeObjectURL = vi.fn();
let originalCreateObjectURL: PropertyDescriptor | undefined;
let originalRevokeObjectURL: PropertyDescriptor | undefined;

beforeEach(() => {
  resetStores(stateWithPlan());
  urlSeq = 0;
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
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(
    () => undefined,
  );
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

describe('RecordPage', () => {
  it('挂载读取列表并渲染文件、大小；点击试听才装载隐藏 audio 的 src', async () => {
    const user = userEvent.setup();
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [item()],
    }));
    const read = okRead();
    installVt({ rec: { list, read } });

    renderPage(<RecordPage />);

    expect(await screen.findByText('R01/W01/a.webm')).toBeInTheDocument();
    expect(screen.getByText('2 KB')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith('R01/W01/a.webm');
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));
    const audio = document.querySelector('audio');
    expect(audio).not.toBeNull();
    expect(audio).not.toHaveAttribute('controls');
    expect(audio).not.toHaveAttribute('src');
    const blob = createObjectURL.mock.calls[0]?.[0];
    expect(blob?.type).toBe('audio/webm');
    expect(blob?.size).toBe(2);

    await user.click(
      screen.getByRole('button', { name: '试听 R01/W01/a.webm' }),
    );
    expect(audio).toHaveAttribute('src', 'blob:audio/webm:1');
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('button', { name: '暂停 R01/W01/a.webm' }),
    ).toBeInTheDocument();
    expect(screen.getByText('00:00 / --:--')).toBeInTheDocument();
  });

  it('不再渲染录音入口：没有开始录音按钮，录音库与删除仍正常', async () => {
    const user = userEvent.setup();
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [item()],
    }));
    const remove = vi.fn(async (_rel: string) => ({ ok: true as const }));
    installVt({ rec: { list, read: okRead(), remove } });

    renderPage(<RecordPage />);

    expect(await screen.findByText('R01/W01/a.webm')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '开始录音' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('录音与实时音高')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('meter', { name: '录音实时音高' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('录音库')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '试听 R01/W01/a.webm' }),
    ).toBeInTheDocument();

    await chooseAction(user, /删除/);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /删\s*除/ }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('R01/W01/a.webm'));
  });

  it('空列表显示空态文案', async () => {
    const list = vi.fn(async () => ({ ok: true as const, items: [] }));
    const read = okRead();
    installVt({ rec: { list, read } });

    renderPage(<RecordPage />);

    expect(
      await screen.findByText(
        '还没有录音。录第一段基线会存到 recordings/R01/W01/ 下。',
      ),
    ).toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('读取录音列表失败时显示错误', async () => {
    const list = vi.fn(async () => ({
      ok: false as const,
      error: '磁盘不可读',
    }));
    installVt({ rec: { list } });

    renderPage(<RecordPage />);

    expect(
      await screen.findByText('读取录音列表失败：磁盘不可读'),
    ).toBeInTheDocument();
  });

  it('单条录音读取失败时显示无法读取', async () => {
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [item()],
    }));
    const read = vi.fn(async (_rel: string) => ({
      ok: false as const,
      error: '坏文件',
    }));
    installVt({ rec: { list, read } });

    renderPage(<RecordPage />);

    expect(await screen.findByText('R01/W01/a.webm')).toBeInTheDocument();
    expect(await screen.findByText('无法读取')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '试听 R01/W01/a.webm' }),
    ).not.toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('打开 recordings 目录成功显示路径', async () => {
    const user = userEvent.setup();
    const openFolder = vi.fn(async () => ({
      ok: true as const,
      dir: '/recordings',
    }));
    installVt({ rec: { openFolder } });

    renderPage(<RecordPage />);

    await user.click(
      screen.getByRole('button', { name: /在资源管理器打开 recordings/ }),
    );
    expect(openFolder).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('已打开 /recordings')).toBeInTheDocument();
  });

  it('打开 recordings 目录失败显示错误', async () => {
    const user = userEvent.setup();
    const openFolder = vi.fn(async () => ({
      ok: false as const,
      error: '无权限',
    }));
    installVt({ rec: { openFolder } });

    renderPage(<RecordPage />);

    await user.click(
      screen.getByRole('button', { name: /在资源管理器打开 recordings/ }),
    );
    expect(await screen.findByText('打开失败：无权限')).toBeInTheDocument();
  });

  it('删除录音：弹确认框，确认后调用 remove 并刷新列表', async () => {
    const user = userEvent.setup();
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [] as RecordingItem[],
    }));
    list
      .mockResolvedValueOnce({ ok: true, items: [item()] })
      .mockResolvedValueOnce({ ok: true, items: [] });
    const remove = vi.fn(async (_rel: string) => ({ ok: true as const }));
    installVt({ rec: { list, remove, read: okRead() } });

    renderPage(<RecordPage />);
    await screen.findByText('R01/W01/a.webm');
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));

    await chooseAction(user, /删除/);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByText('删除录音').length).toBeGreaterThan(0);
    expect(
      within(dialog).getByText('删除 R01/W01/a.webm ？'),
    ).toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: /删\s*除/ }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('R01/W01/a.webm'));
    expect(
      (await screen.findAllByText('已删除 R01/W01/a.webm')).length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      await screen.findByText(
        '还没有录音。录第一段基线会存到 recordings/R01/W01/ 下。',
      ),
    ).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:audio/webm:1');
  });

  it('已被评估记录引用：删除项禁用，Tooltip 悬停给引用时间（非内联段落），不调 remove', async () => {
    const at = new Date(2026, 0, 10, 9, 30).getTime();
    resetStores(
      stateWithPlan({
        assessments: [
          makeAssessment({
            at,
            date: '2026-01-10',
            recording: 'R01/W01/a.webm',
          }),
        ],
      }),
    );
    const user = userEvent.setup();
    const remove = vi.fn(async (_rel: string) => ({ ok: true as const }));
    const list = vi.fn(async () => ({ ok: true as const, items: [item()] }));
    installVt({ rec: { list, remove, read: okRead() } });

    renderPage(<RecordPage />);
    await screen.findByText('R01/W01/a.webm');
    const menu = await openRowMenu(user);
    const del = within(menu).getByRole('menuitem', { name: /删除/ });
    expect(del).toHaveAttribute('data-disabled');
    // 提示不再作为菜单内联段落出现，默认也不展示 tooltip
    expect(within(menu).queryByText(IN_USE_HINT)).toBeNull();
    await user.hover(del.parentElement as HTMLElement);
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent(IN_USE_HINT);
    expect(tip).toHaveAttribute('data-side', 'top');
    fireEvent.blur(del.parentElement as HTMLElement);
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(remove).not.toHaveBeenCalled();
  });

  it('删除失败时显示错误并保留录音行', async () => {
    const user = userEvent.setup();
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [item()],
    }));
    const remove = vi.fn(async (_rel: string) => ({
      ok: false as const,
      error: '被占用',
    }));
    installVt({ rec: { list, remove, read: okRead() } });

    renderPage(<RecordPage />);
    await screen.findByText('R01/W01/a.webm');

    await chooseAction(user, /删除/);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /删\s*除/ }));

    expect(await screen.findByText('删除失败：被占用')).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith('R01/W01/a.webm');
    expect(list).toHaveBeenCalledTimes(1);
    expect(screen.getByText('R01/W01/a.webm')).toBeInTheDocument();
  });

  it('点击行菜单的“分析”项打开抽屉并可关闭', async () => {
    const user = userEvent.setup();
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [item()],
    }));
    installVt({ rec: { list, read: okRead() } });
    renderPage(<RecordPage />);
    expect(await screen.findByText('R01/W01/a.webm')).toBeInTheDocument();
    expect(screen.queryByTestId('analysis-drawer')).not.toBeInTheDocument();
    await chooseAction(user, '分析');
    const drawer = await screen.findByTestId('analysis-drawer');
    expect(within(drawer).getByText('R01/W01/a.webm')).toBeInTheDocument();
    expect(within(drawer).queryByText(/blob:/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '关闭分析' }));
    expect(screen.queryByTestId('analysis-drawer')).not.toBeInTheDocument();
  });

  it('录音库按「轮 + 周」分组：先轮号再周号升序展示，组内带 Dxxx 编号的文件按文件名排序', async () => {
    const items = [
      ['R02/W01/D006-复评-a.webm', 'R02', 'W01'],
      ['R01/W02/D002-复评-b.webm', 'R01', 'W02'],
      ['R01/W01/D002-复评-a.webm', 'R01', 'W01'],
      ['R01/W01/D001-基线-a.webm', 'R01', 'W01'],
    ].map(([rel, round, week]) => item({ rel, round, week }));
    const list = vi.fn(async () => ({ ok: true as const, items }));
    installVt({ rec: { list, read: okRead() } });

    renderPage(<RecordPage />);

    expect(
      await screen.findByRole('region', { name: '录音周分组 R01/W01' }),
    ).toBeInTheDocument();
    const r1w1 = screen.getByRole('region', { name: '录音周分组 R01/W01' });
    const r1w2 = screen.getByRole('region', { name: '录音周分组 R01/W02' });
    const r2w1 = screen.getByRole('region', { name: '录音周分组 R02/W01' });
    expect(r1w1.compareDocumentPosition(r1w2)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(r1w2.compareDocumentPosition(r2w1)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(within(r1w1).getByText('R01/W01')).toBeInTheDocument();
    const rows = within(r1w1).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('R01/W01/D001-基线-a.webm'),
      expect.stringContaining('R01/W01/D002-复评-a.webm'),
    ]);
    expect(
      within(r1w2).getByText('R01/W02/D002-复评-b.webm'),
    ).toBeInTheDocument();
    expect(
      within(r2w1).getByText('R02/W01/D006-复评-a.webm'),
    ).toBeInTheDocument();
  });
});
