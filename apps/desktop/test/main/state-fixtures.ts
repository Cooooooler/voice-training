import { rendererEntryUrl } from '../../src/main/app-url';

const BASE = { size: 50, pitch: 60, melody: 50, artic: 50, comfort: 60 };

/**
 * 主进程 IPC 的假 event：默认是生产入口上的顶层 frame 发送方。
 * 传入 frame 可构造不可信 URL、缺失 senderFrame 或子 frame 场景。
 */
export function fakeEvent(
  opts: { frame?: Record<string, unknown> | null; sender?: unknown } = {},
) {
  return {
    sender: opts.sender ?? { id: 1 },
    senderFrame:
      opts.frame === undefined
        ? { url: rendererEntryUrl(), parent: null }
        : opts.frame,
  };
}

/** data-storage.spec 的完整 VTState 样例：覆盖当前轮、历史轮和跨轮字段 */
export function fullState() {
  return {
    v: 1,
    createdAt: 123,
    profile: {
      startDate: '2026-01-05',
      restDays: 2,
      pendingRestDays: 3,
      pendingMinutes: 30,
      pendingFrom: '2026-01-12',
      minutes: 25,
      goals: [],
    },
    plan: {
      round: 1,
      generatedAt: 11,
      minutes: 25,
      restDays: 2,
      startDate: '2026-01-05',
      scores: BASE,
      replannedAt: 22,
      finishedAt: 33,
      missed: ['2026-01-06'],
      weeks: [
        {
          week: 1,
          days: [
            {
              date: '2026-01-05',
              dayIndex: 1,
              locked: true,
              items: [
                { id: 'a', min: 5 },
                { id: 'b', min: 10 },
              ],
            },
            { date: '2026-01-07', dayIndex: 2, items: [] },
          ],
        },
      ],
      practiced: ['2026-01-05'],
      pendingRecordings: ['R01/W01/pending.webm'],
    },
    history: [
      {
        round: 1,
        generatedAt: 1,
        minutes: 20,
        startDate: '2025-12-01',
        restDays: 1,
        finishedAt: 999,
        missed: ['2025-12-02'],
        practiced: ['2025-12-01'],
        scores: { size: 40, pitch: 50, melody: 40, artic: 40, comfort: 50 },
        weeks: [
          {
            week: 1,
            days: [
              {
                date: '2025-12-01',
                dayIndex: 1,
                items: [{ id: 'h1', min: 15 }],
              },
            ],
          },
        ],
      },
    ],
    round: 2,
    checkins: {
      '2026-01-05': { done: ['a', 'b'], note: '好', at: 99, round: 2 },
      '2026-01-07': { done: [], note: '' },
    },
    assessments: [
      {
        kind: 'baseline',
        at: 1000,
        date: '2026-01-05',
        round: 1,
        week: 1,
        self: BASE,
        f0: 180,
        goals: ['日常对话', '工作/会议'],
        note: 'n1',
        recording: 'R01/W01/n1.webm',
      },
      {
        kind: 'review',
        at: 2000,
        date: '2026-01-12',
        round: 2,
        dayIndex: 1,
        week: 2,
        self: { size: 55, pitch: 65, melody: 55, artic: 55, comfort: 65 },
        f0: null,
        goals: [],
        note: '',
        recording: 'R02/W02/n2.webm',
      },
    ],
    scores: {
      size: 55,
      pitch: 65,
      melody: 55,
      artic: 55,
      comfort: 65,
      pitchMeasured: 42,
      f0: 185,
    },
  };
}
