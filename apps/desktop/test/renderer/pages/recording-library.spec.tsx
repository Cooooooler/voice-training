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
import type { CourseRecordingItem, RecordingItem } from '@vt/shared';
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

const SUBTITLE =
  '课程录音在「今日」页计时结束后自动保存；复评 / 基线录音在复评页提交时保存';
const COURSE_EMPTY = '还没有课程录音。在「今日」页完成一项计时后会自动保存。';
const REVIEW_EMPTY = '还没有复评录音。提交复评后会自动保存到这里。';
const BASELINE_EMPTY = '还没有基线录音。完成基线后会保存到这里。';
const COURSE_HINT = '课程录音是这项练习的完成凭据，取消该项勾选后会重新开始';
const IN_USE_HINT =
  '录音 R01/W01/a.webm 已被评估记录（2026-01-10 09:30）引用，不能删除';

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

function courseItem(
  overrides: Partial<CourseRecordingItem> = {},
): CourseRecordingItem {
  return {
    ...item(),
    roundNo: 1,
    date: '2026-01-05',
    dayIndex: 1,
    itemId: 'R1',
    savedAt: 1,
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

function emptyList() {
  return vi.fn(async () => ({ ok: true as const, items: [] }));
}

function cardOf(title: string): HTMLElement {
  const card = screen
    .getByText(title)
    .closest('[data-slot="card"]') as HTMLElement | null;
  if (!card) throw new Error('未找到卡片：' + title);
  return card;
}

async function openRowMenu(
  user: ReturnType<typeof userEvent.setup>,
  rel = 'R01/W01/a.webm',
): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: '更多操作 ' + rel }));
  return screen.findByRole('menu');
}

async function chooseAction(
  user: ReturnType<typeof userEvent.setup>,
  name: RegExp | string,
): Promise<void> {
  const menu = await openRowMenu(user);
  await user.click(within(menu).getByRole('menuitem', { name }));
}

let urlSeq = 0;
const createObjectURL = vi.fn((blob: Blob) => {
  urlSeq += 1;
  return 'blob:' + blob.type + ':' + urlSeq;
});
const revokeObjectURL = vi.fn();
let originalCreate: PropertyDescriptor | undefined;
let originalRevoke: PropertyDescriptor | undefined;

function stubUrl(name: string, value: unknown): void {
  Object.defineProperty(URL, name, {
    value,
    configurable: true,
    writable: true,
  });
}

function restoreUrl(name: string, saved?: PropertyDescriptor): void {
  if (saved) Object.defineProperty(URL, name, saved);
  else Reflect.deleteProperty(URL, name);
}

beforeEach(() => {
  resetStores(stateWithPlan());
  urlSeq = 0;
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  stubUrl('createObjectURL', createObjectURL);
  stubUrl('revokeObjectURL', revokeObjectURL);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(
    () => undefined,
  );
});

afterEach(() => {
  cleanup();
  restoreUrl('createObjectURL', originalCreate);
  restoreUrl('revokeObjectURL', originalRevoke);
});

describe('RecordPage 录音页三卡', () => {
  it('挂载并行读取课程/复评/基线：三张卡按序展示，课程录音可试听且点击才装载 src', async () => {
    const user = userEvent.setup();
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [item(), item({ rel: 'R01/W01/b.webm' })],
    }));
    const courseList = vi.fn(async () => ({
      ok: true as const,
      items: [courseItem()],
    }));
    const read = okRead();
    installVt({ rec: { list, courseList, read } });

    renderPage(<RecordPage />);

    expect(await screen.findByText('R01/W01/a.webm')).toBeInTheDocument();
    expect(screen.getByText('课程录音')).toBeInTheDocument();
    expect(screen.getByText('复评录音')).toBeInTheDocument();
    expect(screen.getByText('基线录音')).toBeInTheDocument();
    expect(courseList).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledTimes(1);
    // b.webm 不在任何评估引用中，也不在课程表 → 不展示
    expect(screen.queryByText('R01/W01/b.webm')).toBeNull();
    expect(screen.getByText('2 KB')).toBeInTheDocument();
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

  it('不再渲染录音入口，页头副标题说明三类保存入口且页面不出现 录音库', async () => {
    installVt({ rec: { list: emptyList(), courseList: emptyList() } });

    renderPage(<RecordPage />);

    expect(await screen.findByText(COURSE_EMPTY)).toBeInTheDocument();
    expect(screen.getByText(SUBTITLE)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '开始录音' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('录音与实时音高')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('meter', { name: '录音实时音高' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/录音库/)).toBeNull();
  });

  it('空列表显示三张卡各自的空态文案且不读取文件', async () => {
    const read = okRead();
    installVt({ rec: { list: emptyList(), courseList: emptyList(), read } });

    renderPage(<RecordPage />);

    expect(await screen.findByText(COURSE_EMPTY)).toBeInTheDocument();
    expect(screen.getByText(REVIEW_EMPTY)).toBeInTheDocument();
    expect(screen.getByText(BASELINE_EMPTY)).toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('读取录音列表失败时显示错误', async () => {
    installVt({
      rec: {
        list: vi.fn(async () => ({ ok: false as const, error: '磁盘不可读' })),
        courseList: emptyList(),
      },
    });

    renderPage(<RecordPage />);

    // 复评 / 基线两张卡都来自 rec.list，错误分别展示在各自卡内
    expect(
      await within(cardOf('复评录音')).findByText(
        '读取录音列表失败：磁盘不可读',
      ),
    ).toBeInTheDocument();
    expect(
      within(cardOf('基线录音')).getByText('读取录音列表失败：磁盘不可读'),
    ).toBeInTheDocument();
    expect(
      within(cardOf('课程录音')).queryByText(/读取录音列表失败/),
    ).toBeNull();
  });

  it('课程录音读取失败不静默显示空表，课程卡给出错误文本', async () => {
    installVt({
      rec: {
        list: emptyList(),
        courseList: vi.fn(async () => ({
          ok: false as const,
          error: '课程表损坏',
        })),
      },
    });

    renderPage(<RecordPage />);

    expect(
      await screen.findByText('读取课程录音失败：课程表损坏'),
    ).toBeInTheDocument();
    expect(within(cardOf('课程录音')).queryByText(COURSE_EMPTY)).toBeNull();
  });

  it('单条录音读取失败时显示无法读取', async () => {
    const read = vi.fn(async (_rel: string) => ({
      ok: false as const,
      error: '坏文件',
    }));
    installVt({
      rec: {
        list: emptyList(),
        courseList: vi.fn(async () => ({
          ok: true as const,
          items: [courseItem()],
        })),
        read,
      },
    });

    renderPage(<RecordPage />);

    expect(await screen.findByText('R01/W01/a.webm')).toBeInTheDocument();
    expect(await screen.findByText('无法读取')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '试听 R01/W01/a.webm' }),
    ).not.toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('课程录音行：分析抽屉可打开，菜单分析/AI 分析可用而删除禁用并给完成凭据提示', async () => {
    const user = userEvent.setup();
    const remove = vi.fn(async (_rel: string) => ({ ok: true as const }));
    installVt({
      rec: {
        list: emptyList(),
        courseList: vi.fn(async () => ({
          ok: true as const,
          items: [courseItem()],
        })),
        read: okRead(),
        remove,
      },
    });

    renderPage(<RecordPage />);
    expect(await screen.findByText('R01/W01/a.webm')).toBeInTheDocument();
    expect(
      within(cardOf('课程录音')).getByText('R01/W01/a.webm'),
    ).toBeInTheDocument();
    await chooseAction(user, '分析');
    const drawer = await screen.findByTestId('analysis-drawer');
    expect(within(drawer).getByText('R01/W01/a.webm')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '关闭分析' }));
    expect(screen.queryByTestId('analysis-drawer')).not.toBeInTheDocument();

    const menu = await openRowMenu(user);
    expect(
      within(menu).getByRole('menuitem', { name: '进行ai分析' }),
    ).toBeEnabled();
    const del = within(menu).getByRole('menuitem', { name: /删除/ });
    expect(del).toHaveAttribute('data-disabled');
    expect(within(menu).queryByText(COURSE_HINT)).toBeNull();
    await user.hover(del.parentElement as HTMLElement);
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent(COURSE_HINT);
    expect(tip).toHaveAttribute('data-side', 'top');
    expect(remove).not.toHaveBeenCalled();
  });

  it('复评/基线行按评估引用拆分；被引用删除项禁用并悬停给引用时间，不调 remove', async () => {
    const at = new Date(2026, 0, 10, 9, 30).getTime();
    resetStores(
      stateWithPlan({
        assessments: [
          makeAssessment({
            at,
            date: '2026-01-10',
            recording: 'R01/W01/a.webm',
          }),
          makeAssessment({
            kind: 'baseline',
            recording: 'R01/W01/c.webm',
          }),
        ],
      }),
    );
    const user = userEvent.setup();
    const remove = vi.fn(async (_rel: string) => ({ ok: true as const }));
    installVt({
      rec: {
        list: vi.fn(async () => ({
          ok: true as const,
          items: [
            item(),
            item({ rel: 'R01/W01/c.webm' }),
            item({ rel: 'R01/W01/orphan.webm' }),
          ],
        })),
        remove,
        read: okRead(),
      },
    });

    renderPage(<RecordPage />);
    expect(await screen.findByText('R01/W01/a.webm')).toBeInTheDocument();
    expect(screen.getByText('R01/W01/c.webm')).toBeInTheDocument();
    expect(screen.queryByText('R01/W01/orphan.webm')).toBeNull();
    expect(
      within(cardOf('复评录音')).getByText('R01/W01/a.webm'),
    ).toBeInTheDocument();
    expect(
      within(cardOf('基线录音')).getByText('R01/W01/c.webm'),
    ).toBeInTheDocument();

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

  it('课程录音按「轮 + 周」分组：先轮号再周号升序，组内按文件名排序', async () => {
    const specs = [
      ['R02/W01/D006-课程-a.webm', 'R02', 'W01'],
      ['R01/W02/D002-课程-b.webm', 'R01', 'W02'],
      ['R01/W01/D002-课程-a.webm', 'R01', 'W01'],
      ['R01/W01/D001-课程-a.webm', 'R01', 'W01'],
    ] as const;
    const items = specs.map(([rel, round, week]) =>
      courseItem({ rel, round, week }),
    );
    installVt({
      rec: {
        courseList: vi.fn(async () => ({ ok: true as const, items })),
        read: okRead(),
      },
    });

    renderPage(<RecordPage />);

    const card = await waitFor(() => cardOf('课程录音'));
    const r1w1 = await within(card).findByRole('region', {
      name: '录音周分组 R01/W01',
    });
    const r1w2 = within(card).getByRole('region', {
      name: '录音周分组 R01/W02',
    });
    const r2w1 = within(card).getByRole('region', {
      name: '录音周分组 R02/W01',
    });
    expect(r1w1.compareDocumentPosition(r1w2)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(r1w2.compareDocumentPosition(r2w1)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(within(r1w1).getByText('R01/W01')).toBeInTheDocument();
    const rows = within(r1w1).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('R01/W01/D001-课程-a.webm'),
      expect.stringContaining('R01/W01/D002-课程-a.webm'),
    ]);
    expect(
      within(r1w2).getByText('R01/W02/D002-课程-b.webm'),
    ).toBeInTheDocument();
    expect(
      within(r2w1).getByText('R02/W01/D006-课程-a.webm'),
    ).toBeInTheDocument();
  });
});
