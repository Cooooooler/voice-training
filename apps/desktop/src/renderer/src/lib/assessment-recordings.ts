import type { Assessment } from '@vt/shared';
import dayjs from 'dayjs';

/** 某段录音被评估引用时的说明；没被引用返回 null */
export function recordingInUseMessage(
  rel: string,
  refs: Assessment[],
): string | null {
  if (!refs.length) return null;
  const when = refs
    .map((a) => dayjs(a.at).format('YYYY-MM-DD HH:mm'))
    .join('、');
  return '录音 ' + rel + ' 已被评估记录（' + when + '）引用，不能删除';
}

/** 按录音库路径查出引用说明，供禁用删除按钮的 tooltip 使用 */
export function recordingInUseByPath(
  assessments: Assessment[],
): Record<string, string> {
  const rels = Array.from(new Set(assessments.map((a) => a.recording)));
  const out: Record<string, string> = {};
  for (const rel of rels) {
    const msg = recordingInUseMessage(
      rel,
      assessments.filter((a) => a.recording === rel),
    );
    if (msg) out[rel] = msg;
  }
  return out;
}
