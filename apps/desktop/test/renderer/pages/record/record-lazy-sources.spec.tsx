import RecordPage from '@/pages/RecordPage';
import { useRecordingSources } from '@/pages/record/useRecordingSources';
import {
  installVt,
  makeAssessment,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import {
  act,
  cleanup,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CourseRecordingItem, RecordingItem, VTApi } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/AiAnalysisDrawer', () => ({
  AiAnalysisDrawer: () => null,
}));
vi.mock('@/components/AudioAnalysisDrawer', () => ({
  AudioAnalysisDrawer: () => null,
}));
vi.mock('@/lib/femininity-analysis', () => ({
  analyzeFemininityRecording: vi.fn(),
}));

type ReadRes = Awaited<ReturnType<VTApi['rec']['read']>>;

function rec(rel: string): RecordingItem {
  const [round = '', week = ''] = rel.split('/');
  return { rel, round, week, size: 2048, mtime: 1 };
}

function course(rel: string): CourseRecordingItem {
  return {
    ...rec(rel),
    roundNo: 1,
    date: '2026-01-05',
    dayIndex: 1,
    itemId: 'R1',
    savedAt: 1,
  };
}

function courseRel(name: string): string {
  return 'R01/W01/D001-课程-' + name + '.webm';
}

function cardOf(title: string): HTMLElement {
  const card = screen
    .getByText(title)
    .closest('[data-slot="card"]') as HTMLElement | null;
  if (!card) throw new Error('未找到卡片：' + title);
  return card;
}

function deferredRead() {
  const pending = new Map<string, (res: ReadRes) => void>();
  const read = vi.fn(
    (rel: string) =>
      new Promise<ReadRes>((resolve) => {
        pending.set(rel, resolve);
      }),
  );
  const resolveAll = (): void => {
    for (const [, resolve] of pending) {
      resolve({
        ok: true as const,
        data: new Uint8Array([1, 2]),
        mime: 'audio/webm',
      });
    }
    pending.clear();
  };
  return { read, resolveAll };
}

function okRead() {
  return vi.fn(async (_rel: string): Promise<ReadRes> => ({
    ok: true as const,
    data: new Uint8Array([1, 2]),
    mime: 'audio/webm',
  }));
}

let seq = 0;
const createObjectURL = vi.fn((_blob: Blob) => {
  seq += 1;
  return 'blob:rec-' + seq;
});
const revokeObjectURL = vi.fn();
let originalCreate: PropertyDescriptor | undefined;
let originalRevoke: PropertyDescriptor | undefined;

beforeEach(() => {
  seq = 0;
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  resetStores(stateWithPlan());
  originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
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
  if (originalCreate) {
    Object.defineProperty(URL, 'createObjectURL', originalCreate);
  } else {
    Reflect.deleteProperty(URL, 'createObjectURL');
  }
  if (originalRevoke) {
    Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
  } else {
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  }
});

describe('录音按可见项惰性读取', () => {
  it('只读取当前页的录音，翻页后再按需读取下一页并回收上一页地址', async () => {
    const user = userEvent.setup();
    const courses = Array.from({ length: 12 }, (_, i) =>
      course(courseRel('c' + String(i + 1).padStart(2, '0'))),
    );
    const { read, resolveAll } = deferredRead();
    installVt({
      rec: {
        courseList: vi.fn(async () => ({ ok: true as const, items: courses })),
        read,
      },
    });

    renderPage(<RecordPage />);
    const card = await waitFor(() => cardOf('课程录音'));
    await within(card).findByText(courses[0].rel);
    expect(within(card).queryByText(courses[10].rel)).toBeNull();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(10));
    expect(read.mock.calls.map((c) => c[0]).sort()).toEqual(
      courses
        .slice(0, 10)
        .map((it) => it.rel)
        .sort(),
    );
    // 元数据已显示、字节未到达：读取中而不是误报无法读取
    expect(within(card).getAllByText('读取中…').length).toBeGreaterThan(0);
    expect(within(card).queryByText('无法读取')).toBeNull();
    expect(
      within(card).queryByRole('button', {
        name: '试听 ' + courses[0].rel,
      }),
    ).toBeNull();

    resolveAll();
    expect(
      await within(card).findByRole('button', {
        name: '试听 ' + courses[0].rel,
      }),
    ).toBeInTheDocument();
    expect(within(card).queryByText('读取中…')).toBeNull();

    const nav = within(card).getByRole('navigation', { name: '分页' });
    await user.click(within(nav).getByRole('link', { name: '2' }));
    expect(within(card).getByText(courses[10].rel)).toBeInTheDocument();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(12));
    expect(
      read.mock.calls
        .slice(10)
        .map((c) => c[0])
        .sort(),
    ).toEqual([courses[10].rel, courses[11].rel].sort());
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledTimes(10));
    expect(within(card).getAllByText('读取中…').length).toBeGreaterThan(0);
    resolveAll();
    expect(
      await within(card).findByRole('button', {
        name: '试听 ' + courses[10].rel,
      }),
    ).toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalledTimes(12);
  });

  it('基线卡片按 items 读取字节，读取期间显示读取中', async () => {
    const rel = '基线录音/基线录音.webm';
    const { read, resolveAll } = deferredRead();
    resetStores(
      stateWithPlan({
        assessments: [makeAssessment({ kind: 'baseline', recording: rel })],
      }),
    );
    installVt({
      rec: {
        list: vi.fn(async () => ({ ok: true as const, items: [rec(rel)] })),
        read,
      },
    });

    renderPage(<RecordPage />);
    const card = await waitFor(() => cardOf('基线录音'));
    expect(await within(card).findByText('读取中…')).toBeInTheDocument();
    expect(within(card).queryByText('无法读取')).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(rel);
    resolveAll();
    expect(
      await within(card).findByRole('button', { name: '试听 ' + rel }),
    ).toBeInTheDocument();
    expect(within(card).queryByText('读取中…')).toBeNull();
  });
});

describe('筛选输入不重挂载录音卡', () => {
  it('筛选变化回到第 1 页，输入框保持焦点与完整值，卡片节点不重建', async () => {
    const user = userEvent.setup();
    const courses = Array.from({ length: 12 }, (_, i) =>
      course(courseRel('颈肩-c' + String(i + 1).padStart(2, '0'))),
    );
    installVt({
      rec: {
        courseList: vi.fn(async () => ({ ok: true as const, items: courses })),
        read: okRead(),
      },
    });

    renderPage(<RecordPage />);
    const card = await waitFor(() => cardOf('课程录音'));
    await within(card).findByText(courses[0].rel);
    const nav = within(card).getByRole('navigation', { name: '分页' });
    await user.click(within(nav).getByRole('link', { name: '2' }));
    expect(within(card).getByText(courses[10].rel)).toBeInTheDocument();

    const input = screen.getByLabelText('筛选课程录音');
    await user.type(input, '颈肩');
    expect(input).toHaveValue('颈肩');
    expect(input).toHaveFocus();
    expect(cardOf('课程录音')).toBe(card);
    // 12 条仍全部命中筛选，但筛选指纹变化 → 回到第 1 页
    expect(within(card).getByText(courses[0].rel)).toBeInTheDocument();
    expect(within(card).queryByText(courses[10].rel)).toBeNull();

    // 手动翻页仍然可用
    await user.click(
      within(within(card).getByRole('navigation', { name: '分页' })).getByRole(
        'link',
        { name: '2' },
      ),
    );
    expect(within(card).getByText(courses[10].rel)).toBeInTheDocument();
  });

  it('连续输入筛选时在播录音保持试听，仍可见项不重复读取字节', async () => {
    const user = userEvent.setup();
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    const keepA = course(courseRel('R1-颈肩-a'));
    const keepB = course(courseRel('R1-颈肩-b'));
    const dropped = course(courseRel('R1-滑音-c'));
    const read = okRead();
    installVt({
      rec: {
        courseList: vi.fn(async () => ({
          ok: true as const,
          items: [keepA, keepB, dropped],
        })),
        read,
      },
    });

    renderPage(<RecordPage />);
    const card = await waitFor(() => cardOf('课程录音'));
    await user.click(
      await within(card).findByRole('button', {
        name: '试听 ' + keepA.rel,
      }),
    );
    expect(
      within(card).getByRole('button', { name: '暂停 ' + keepA.rel }),
    ).toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalledTimes(3);
    expect(read).toHaveBeenCalledTimes(3);

    const input = screen.getByLabelText('筛选课程录音');
    await user.type(input, '颈肩');
    expect(input).toHaveValue('颈肩');
    expect(input).toHaveFocus();
    expect(within(card).queryByText(dropped.rel)).toBeNull();
    // 仍在播的 a 继续播放：src 未变、未重新读取、未 pause
    expect(
      within(card).getByRole('button', { name: '暂停 ' + keepA.rel }),
    ).toBeInTheDocument();
    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
    expect(createObjectURL).toHaveBeenCalledTimes(3);
    expect(read).toHaveBeenCalledTimes(3);
    // 被筛掉的 c 的 objectURL 已回收
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledTimes(1));
  });
});

describe('useRecordingSources 生命周期', () => {
  it('卸载后迟到的读取结果被撤销，不残留 objectURL', async () => {
    const { read, resolveAll } = deferredRead();
    installVt({ rec: { read } });
    const hook = renderHook(() => useRecordingSources([rec('R01/W01/a.webm')]));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    expect(hook.result.current.loadingRels.has('R01/W01/a.webm')).toBe(true);
    expect(hook.result.current.sources).toEqual({});
    hook.unmount();
    act(() => resolveAll());
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('可见项变化时保留仍可见项的地址、回收离开项，卸载时回收剩余地址', async () => {
    const read = okRead();
    installVt({ rec: { read } });
    const a = rec('R01/W01/a.webm');
    const b = rec('R01/W01/b.webm');
    const hook = renderHook(({ items }) => useRecordingSources(items), {
      initialProps: { items: [a, b] },
    });
    await waitFor(() =>
      expect(hook.result.current.sources[a.rel]).toBeTruthy(),
    );
    const urlA = hook.result.current.sources[a.rel];
    expect(hook.result.current.sources[b.rel]).toBeTruthy();
    expect(createObjectURL).toHaveBeenCalledTimes(2);

    hook.rerender({ items: [a] });
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledTimes(1));
    expect(hook.result.current.sources[a.rel]).toBe(urlA);
    expect(createObjectURL).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledTimes(2);
    hook.unmount();
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
  });
});
