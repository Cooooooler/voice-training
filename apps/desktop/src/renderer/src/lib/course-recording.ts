import { stamp } from '@/pages/record/helpers';
import { recordingMeta } from '@vt/core/curriculum';
import type { Plan } from '@vt/shared';

/** 今日页唯一计时会话的阶段：申请麦克风 → 计时录音中 → 保存中 */
export type CoursePhase = 'starting' | 'recording' | 'saving';

export interface CourseSession {
  itemId: string;
  phase: CoursePhase;
}

/** 课程录音的目录归属与文件主名（主进程负责 safeName 清洗并追加 .webm） */
export function courseRecordingNaming(
  plan: Plan,
  date: string,
  dayIndex: number,
  itemId: string,
  title: string,
  at: Date,
): { round: string; week: string; name: string } {
  const { round, week, tag } = recordingMeta(plan, date, dayIndex);
  const name = [tag, '课程', itemId, title, stamp(at)].join('-');
  return { round, week, name };
}

/** 把未知异常收成可读原因，用于 toast 文案 */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
