import {
  filterCourseRecordings,
  filterReviewRecordings,
} from '@/pages/record/helpers';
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
import dayjs from 'dayjs';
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

const createObjectURL = vi.fn((b: Blob) => 'blob:' + b.type);
const revokeObjectURL = vi.fn();
let origCreate: PropertyDescriptor | undefined;
let origRevoke: PropertyDescriptor | undefined;

function rec(rel: string, mtime = 1): RecordingItem {
  const [round = '', week = ''] = rel.split('/');
  return { rel, round, week, size: 2048, mtime };
}
function course(
  rel: string,
  over: Partial<CourseRecordingItem> = {},
): CourseRecordingItem {
  const base = rec(rel);
  return {
    ...base,
    roundNo: 1,
    date: '2026-01-05',
    dayIndex: 1,
    itemId: 'R1',
    savedAt: 1,
    ...over,
  };
}
function cardOf(title: string): HTMLElement {
  const card = screen
    .getByText(title)
    .closest('[data-slot="card"]') as HTMLElement | null;
  if (!card) throw new Error('未找到卡片：' + title);
  return card;
}
beforeEach(() => {
  resetStores(stateWithPlan());
  createObjectURL.mockClear();
  origCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  origRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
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
  if (origCreate) Object.defineProperty(URL, 'createObjectURL', origCreate);
  else Reflect.deleteProperty(URL, 'createObjectURL');
  if (origRevoke) Object.defineProperty(URL, 'revokeObjectURL', origRevoke);
  else Reflect.deleteProperty(URL, 'revokeObjectURL');
});

describe('录音筛选与模糊匹配', () => {
  it('关键字模糊：子串与按顺序的子序列都算命中，空关键字不过滤', () => {
    const items = [
      rec('R01/W01/D001-课程-R1-颈肩释放.webm'),
      rec('R01/W02/D002-课程-R2-滑音.webm'),
    ];
    expect(filterReviewRecordings(items, '').map((i) => i.rel)).toEqual(
      items.map((i) => i.rel),
    );
    expect(filterReviewRecordings(items, '滑音').map((i) => i.rel)).toEqual([
      items[1].rel,
    ]);
    expect(filterReviewRecordings(items, '颈放').map((i) => i.rel)).toEqual([
      items[0].rel,
    ]);
    expect(
      filterReviewRecordings(items, '课程 滑音').map((i) => i.rel),
    ).toEqual([items[1].rel]);
    expect(filterReviewRecordings(items, '不存在')).toEqual([]);
    expect(filterReviewRecordings(items, '  ')).toEqual(items);
    expect(filterReviewRecordings(items, '\t课程\n滑音 ')).toEqual([items[1]]);
    expect(filterReviewRecordings(items, '课程\u3000滑音')).toEqual([items[1]]);
  });
  it('课程按周 + 天 + 关键字同时筛选', () => {
    const items = [
      course('R01/W01/D001-课程-R1-颈肩.webm', { dayIndex: 1, week: 'W01' }),
      course('R01/W02/D002-课程-R2-滑音.webm', { dayIndex: 2, week: 'W02' }),
    ];
    expect(
      filterCourseRecordings(items, {
        keyword: '',
        week: 'W02',
        day: 'all',
      }).map((i) => i.rel),
    ).toEqual([items[1].rel]);
    expect(
      filterCourseRecordings(items, { keyword: '', week: 'all', day: '1' }).map(
        (i) => i.rel,
      ),
    ).toEqual([items[0].rel]);
    expect(
      filterCourseRecordings(items, {
        keyword: '滑音',
        week: 'W02',
        day: '2',
      }).map((i) => i.rel),
    ).toEqual([items[1].rel]);
    expect(
      filterCourseRecordings(items, {
        keyword: '滑音',
        week: 'W01',
        day: 'all',
      }),
    ).toEqual([]);
  });
});

describe('RecordPage 筛选、分页、高亮与 tooltip', () => {
  it('课程按周/天/关键字筛选并给出空态；复评按关键字筛选', async () => {
    const user = userEvent.setup();
    const courses = [
      course('R01/W01/D001-课程-R1-颈肩.webm', { dayIndex: 1, week: 'W01' }),
      course('R01/W02/D002-课程-R2-滑音.webm', { dayIndex: 2, week: 'W02' }),
    ];
    const reviews = [
      rec('R01/W01/D001-复评-颈肩.webm'),
      rec('R01/W02/D002-复评-滑音.webm'),
    ];
    installVt({
      rec: {
        list: vi.fn(async () => ({ ok: true as const, items: reviews })),
        courseList: vi.fn(async () => ({ ok: true as const, items: courses })),
        read: vi.fn(async () => ({
          ok: true as const,
          data: new Uint8Array([1]),
          mime: 'audio/webm',
        })),
      },
    });
    resetStores(
      stateWithPlan({
        assessments: [
          makeAssessment({ recording: reviews[0].rel }),
          makeAssessment({ recording: reviews[1].rel, at: 2 }),
        ],
      }),
    );
    renderPage(<RecordPage />);
    await screen.findByText('R01/W01/D001-课程-R1-颈肩.webm');
    expect(
      screen.getByText('R01/W02/D002-课程-R2-滑音.webm'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('筛选复评录音'), '滑音');
    expect(
      within(cardOf('复评录音')).queryByText('R01/W01/D001-复评-颈肩.webm'),
    ).toBeNull();
    expect(
      within(cardOf('复评录音')).getByText('R01/W02/D002-复评-滑音.webm'),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('筛选复评录音'), '不存在的');
    expect(
      within(cardOf('复评录音')).getByText('没有符合筛选条件的录音。'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: '按训练日筛选' }));
    await user.click(await screen.findByRole('option', { name: '第 2 天' }));
    expect(
      within(cardOf('课程录音')).queryByText('R01/W01/D001-课程-R1-颈肩.webm'),
    ).toBeNull();
    expect(
      within(cardOf('课程录音')).getByText('R01/W02/D002-课程-R2-滑音.webm'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: '按周筛选' }));
    await user.click(await screen.findByRole('option', { name: 'W01' }));
    expect(
      within(cardOf('课程录音')).getByText('没有符合筛选条件的录音。'),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('筛选课程录音'), '滑音');
    await user.click(screen.getByRole('combobox', { name: '按周筛选' }));
    await user.click(await screen.findByRole('option', { name: '全部周' }));
    expect(
      within(cardOf('课程录音')).getByText('R01/W02/D002-课程-R2-滑音.webm'),
    ).toBeInTheDocument();
  });

  it('复评与课程都分页：11 条时第 2 页可见第 11 条', async () => {
    const user = userEvent.setup();
    const reviews = Array.from({ length: 11 }, (_, i) =>
      rec('R01/W01/r' + String(i + 1).padStart(2, '0') + '.webm', i + 1),
    );
    const courses = Array.from({ length: 11 }, (_, i) =>
      course('R01/W01/D001-课程-c' + String(i + 1).padStart(2, '0') + '.webm', {
        mtime: i,
      }),
    );
    installVt({
      rec: {
        list: vi.fn(async () => ({ ok: true as const, items: reviews })),
        courseList: vi.fn(async () => ({ ok: true as const, items: courses })),
        read: vi.fn(async () => ({ ok: false as const, error: 'x' })),
      },
    });
    resetStores(
      stateWithPlan({
        assessments: reviews.map((r, i) =>
          makeAssessment({ recording: r.rel, at: i + 1 }),
        ),
      }),
    );
    renderPage(<RecordPage />);
    const rcard = await waitFor(() => cardOf('复评录音'));
    const ccard = cardOf('课程录音');
    await waitFor(() =>
      expect(within(rcard).getByText(reviews[0].rel)).toBeInTheDocument(),
    );
    const rNav = within(rcard).getByRole('navigation', { name: '分页' });
    const cNav = within(ccard).getByRole('navigation', { name: '分页' });
    await user.click(within(rNav).getByRole('link', { name: '2' }));
    expect(within(rcard).getByText(reviews[10].rel)).toBeInTheDocument();
    expect(within(ccard).queryByText(courses[10].rel)).toBeNull();
    await user.click(within(cNav).getByRole('link', { name: '2' }));
    expect(within(ccard).getByText(courses[10].rel)).toBeInTheDocument();
    expect(within(ccard).queryByText(courses[0].rel)).toBeNull();
  });

  it('文件名省略时悬停出 tooltip 显示完整 rel', async () => {
    const user = userEvent.setup();
    const rel = 'R01/W01/D001-课程-R1-一个很长很长的练习标题会被表格截断.webm';
    installVt({
      rec: {
        courseList: vi.fn(async () => ({
          ok: true as const,
          items: [course(rel)],
        })),
        read: vi.fn(async () => ({ ok: false as const, error: 'x' })),
      },
    });
    renderPage(<RecordPage />);
    const cell = await screen.findByText(rel);
    expect(cell).toHaveClass('truncate');
    await user.hover(cell);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(rel);
    fireEvent.blur(cell);
  });

  it('focusRel 带入课程筛选并高亮课程卡', async () => {
    const target = course('R01/W02/D002-课程-R2-滑音.webm', {
      dayIndex: 2,
      week: 'W02',
    });
    const other = course('R01/W01/D001-课程-R1-颈肩.webm', {
      dayIndex: 1,
      week: 'W01',
    });
    installVt({
      rec: {
        courseList: vi.fn(async () => ({
          ok: true as const,
          items: [other, target],
        })),
        read: vi.fn(async () => ({ ok: false as const, error: 'x' })),
      },
    });
    renderPage(<RecordPage focusRel={target.rel} />);
    await waitFor(() =>
      expect(screen.getByLabelText('筛选课程录音')).toHaveValue(target.rel),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('combobox', { name: '按周筛选' }),
      ).toHaveTextContent('W02'),
    );
    expect(
      screen.getByRole('combobox', { name: '按训练日筛选' }),
    ).toHaveTextContent('第 2 天');
    expect(
      within(cardOf('课程录音')).getByText(target.rel),
    ).toBeInTheDocument();
    expect(within(cardOf('课程录音')).queryByText(other.rel)).toBeNull();
    expect(cardOf('课程录音')).toHaveAttribute('data-highlighted', 'true');
    expect(cardOf('复评录音')).not.toHaveAttribute('data-highlighted');
  });

  it('focusRel 为复评/基线时通过关键字带入并高亮对应卡片', async () => {
    const baseRel = '基线录音/基线录音.webm';
    const rev = rec('R01/W01/D001-复评-滑音.webm');
    installVt({
      rec: {
        list: vi.fn(async () => ({
          ok: true as const,
          items: [rec(baseRel), rev],
        })),
        read: vi.fn(async () => ({ ok: false as const, error: 'x' })),
      },
    });
    resetStores(
      stateWithPlan({
        assessments: [
          makeAssessment({ kind: 'baseline', recording: baseRel }),
          makeAssessment({ recording: rev.rel, at: 2 }),
        ],
      }),
    );
    renderPage(<RecordPage focusRel={baseRel} />);
    await waitFor(() =>
      expect(cardOf('基线录音')).toHaveAttribute('data-highlighted', 'true'),
    );
    expect(cardOf('复评录音')).not.toHaveAttribute('data-highlighted');
    cleanup();
    renderPage(<RecordPage focusRel={rev.rel} />);
    await waitFor(() =>
      expect(screen.getByLabelText('筛选复评录音')).toHaveValue(rev.rel),
    );
    await waitFor(() =>
      expect(cardOf('复评录音')).toHaveAttribute('data-highlighted', 'true'),
    );
    expect(within(cardOf('复评录音')).getByText(rev.rel)).toBeInTheDocument();
  });

  it('基线卡片展示轮次/时间/音高，操作按钮直接可见且没有周次/自评/备注行', async () => {
    const rel = '基线录音/基线录音.webm';
    const mtime = new Date(2026, 0, 5, 9, 30).getTime();
    installVt({
      rec: {
        list: vi.fn(async () => ({
          ok: true as const,
          items: [rec(rel, mtime)],
        })),
        read: vi.fn(async () => ({
          ok: true as const,
          data: new Uint8Array([1]),
          mime: 'audio/webm',
        })),
      },
    });
    const at = new Date(2026, 0, 5, 9, 30).getTime();
    resetStores(
      stateWithPlan({
        assessments: [
          makeAssessment({
            kind: 'baseline',
            recording: rel,
            at,
            week: 1,
            f0: 225,
            self: { size: 50, pitch: 83, melody: 50, artic: 50, comfort: 60 },
            note: '',
          }),
        ],
      }),
    );
    renderPage(<RecordPage />);
    const card = await waitFor(() => cardOf('基线录音'));
    expect(within(card).getByText('第 1 轮')).toBeInTheDocument();
    expect(
      within(card).getByText(dayjs(mtime).format('YYYY-MM-DD HH:mm')),
    ).toBeInTheDocument();
    expect(within(card).getByText('225 Hz')).toBeInTheDocument();
    expect(within(card).queryByText(/W0\d/)).toBeNull();
    expect(within(card).queryByText(/共鸣\/音色/)).toBeNull();
    expect(
      await within(card).findByRole('button', { name: '试听 ' + rel }),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole('button', { name: '分析' }),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole('button', { name: '进行ai分析' }),
    ).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: /更多操作/ })).toBeNull();
    expect(within(card).queryByRole('table')).toBeNull();
  });

  it('课程录音按「轮 + 周」分组：先轮号再周号升序，组内按文件名排序', async () => {
    const specs = [
      ['R02/W01/D006-课程-a.webm', 'R02', 'W01'],
      ['R01/W02/D002-课程-b.webm', 'R01', 'W02'],
      ['R01/W01/D002-课程-a.webm', 'R01', 'W01'],
      ['R01/W01/D001-课程-a.webm', 'R01', 'W01'],
    ] as const;
    const items = specs.map(([rel, round, week]) =>
      course(rel, { round, week }),
    );
    installVt({
      rec: {
        courseList: vi.fn(async () => ({ ok: true as const, items })),
        read: vi.fn(async () => ({ ok: false as const, error: 'x' })),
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
    const rows = within(r1w1).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('R01/W01/D001-课程-a.webm'),
      expect.stringContaining('R01/W01/D002-课程-a.webm'),
    ]);
    expect(within(r1w2).getByText('R01/W02/D002-课程-b.webm')).toBeTruthy();
    expect(within(r2w1).getByText('R02/W01/D006-课程-a.webm')).toBeTruthy();
  });
});
