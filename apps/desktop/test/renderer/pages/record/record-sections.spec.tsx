import { setPendingRecordFocus } from '@/lib/record-focus';
import RecordPage from '@/pages/RecordPage';
import {
  installVt,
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
vi.mock('@/components/AudioAnalysisDrawer', () => ({
  AudioAnalysisDrawer: () => null,
}));
vi.mock('@/lib/femininity-analysis', () => ({
  analyzeFemininityRecording: vi.fn(),
}));

const COURSE_HINT = '课程录音是这项练习的完成凭据，取消该项勾选后会重新开始';

function recItem(rel: string): RecordingItem {
  const [round = '', week = ''] = rel.split('/');
  return { rel, round, week, size: 2048, mtime: 1 };
}

function course(rel: string): CourseRecordingItem {
  return {
    ...recItem(rel),
    roundNo: 1,
    date: '2026-01-05',
    dayIndex: 1,
    itemId: 'R1',
    savedAt: 1,
  };
}

function cardOf(title: string): HTMLElement {
  const card = screen
    .getByText(title)
    .closest('[data-slot="card"]') as HTMLElement | null;
  if (!card) throw new Error('未找到卡片：' + title);
  return card;
}

const createObjectURL = vi.fn(() => 'blob:x');
const revokeObjectURL = vi.fn();
let originalCreate: PropertyDescriptor | undefined;
let originalRevoke: PropertyDescriptor | undefined;

beforeEach(() => {
  resetStores(stateWithPlan());
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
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

describe('RecordPage 三卡独立分页与删除保护', () => {
  it('三张卡各自分页独立：翻课程卡的第二页不影响复评卡的分页', async () => {
    const user = userEvent.setup();
    const courseItems = Array.from({ length: 12 }, (_, i) =>
      course('R01/W01/c' + String(i + 1).padStart(2, '0') + '.webm'),
    );
    const reviewItems = Array.from({ length: 12 }, (_, i) =>
      recItem('R01/W02/r' + String(i + 1).padStart(2, '0') + '.webm'),
    );
    const list = vi.fn(async () => ({
      ok: true as const,
      items: reviewItems,
    }));
    installVt({
      rec: {
        list,
        courseList: vi.fn(async () => ({
          ok: true as const,
          items: courseItems,
        })),
        read: vi.fn(async () => ({ ok: false as const, error: 'x' })),
      },
    });
    const state = stateWithPlan({
      assessments: reviewItems.map((it, i) => ({
        kind: 'review' as const,
        at: i + 1,
        date: '2026-01-05',
        round: 1,
        dayIndex: 1,
        week: 1,
        self: {
          size: 60,
          pitch: 70,
          melody: 50,
          artic: 55,
          comfort: 65,
        },
        f0: 200,
        goals: [],
        note: '',
        recording: it.rel,
      })),
    });
    resetStores(state);

    renderPage(<RecordPage />);

    const courseCard = await waitFor(() => cardOf('课程录音'));
    const reviewCard = cardOf('复评录音');
    await waitFor(() =>
      expect(
        within(courseCard).getByText('R01/W01/c01.webm'),
      ).toBeInTheDocument(),
    );
    expect(within(courseCard).queryByText('R01/W01/c11.webm')).toBeNull();
    expect(
      within(reviewCard).getByText('R01/W02/r01.webm'),
    ).toBeInTheDocument();
    expect(within(reviewCard).queryByText('R01/W02/r11.webm')).toBeNull();

    await user.click(
      within(
        within(courseCard).getByRole('navigation', { name: '分页' }),
      ).getByRole('link', { name: '2' }),
    );
    expect(
      within(courseCard).getByText('R01/W01/c11.webm'),
    ).toBeInTheDocument();
    expect(within(courseCard).queryByText('R01/W01/c01.webm')).toBeNull();
    // 复评卡仍停在第一页
    expect(
      within(reviewCard).getByText('R01/W02/r01.webm'),
    ).toBeInTheDocument();
    expect(within(reviewCard).queryByText('R01/W02/r11.webm')).toBeNull();
    expect(
      within(
        within(reviewCard).getByRole('navigation', { name: '分页' }),
      ).getByRole('link', { name: '1' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('课程录音删除项被禁用，Tooltip 提示为完成凭据，不调用 remove', async () => {
    const user = userEvent.setup();
    const remove = vi.fn(async (_rel: string) => ({ ok: true as const }));
    installVt({
      rec: {
        courseList: vi.fn(async () => ({
          ok: true as const,
          items: [course('R01/W01/a.webm')],
        })),
        remove,
      },
    });

    renderPage(<RecordPage />);
    expect(await screen.findByText('R01/W01/a.webm')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: '更多操作 R01/W01/a.webm' }),
    );
    const menu = await screen.findByRole('menu');
    const del = within(menu).getByRole('menuitem', { name: /删除/ });
    expect(del).toHaveAttribute('data-disabled');
    await user.hover(del.parentElement as HTMLElement);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(COURSE_HINT);
    fireEvent.blur(del.parentElement as HTMLElement);
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(remove).not.toHaveBeenCalled();
  });

  it('打开 recordings 目录成功显示路径、失败显示错误', async () => {
    const user = userEvent.setup();
    const openFolder = vi
      .fn()
      .mockResolvedValueOnce({ ok: true as const, dir: '/recordings' })
      .mockResolvedValueOnce({ ok: false as const, error: '无权限' });
    installVt({ rec: { openFolder } });

    renderPage(<RecordPage />);
    const button = screen.getByRole('button', {
      name: /在资源管理器打开 recordings/,
    });
    await user.click(button);
    expect(await screen.findByText('已打开 /recordings')).toBeInTheDocument();
    await user.click(button);
    expect(await screen.findByText('打开失败：无权限')).toBeInTheDocument();
    expect(openFolder).toHaveBeenCalledTimes(2);
  });

  it('今日页交接的一次性 focusRel：自动填入课程筛选并高亮卡片', async () => {
    const rel = 'R01/W02/D002-课程-R2-滑音.webm';
    installVt({
      rec: {
        courseList: vi.fn(async () => ({
          ok: true as const,
          items: [course(rel), course('R01/W01/D001-课程-R1-颈肩.webm')],
        })),
        read: vi.fn(async () => ({ ok: false as const, error: 'x' })),
      },
    });
    setPendingRecordFocus(rel);
    renderPage(<RecordPage />);
    await waitFor(() =>
      expect(screen.getByLabelText('筛选课程录音')).toHaveValue(rel),
    );
    expect(
      screen.getByRole('combobox', { name: '按周筛选' }),
    ).toHaveTextContent('W02');
    expect(cardOf('课程录音')).toHaveAttribute('data-highlighted', 'true');
    // 一次性交接：再次挂载后不再自动带入
    cleanup();
    renderPage(<RecordPage />);
    await screen.findByLabelText('筛选课程录音');
    expect(screen.getByLabelText('筛选课程录音')).toHaveValue('');
    expect(cardOf('课程录音')).not.toHaveAttribute('data-highlighted');
  });
});
