import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  RecordingPlayerCell,
  RecordingSeekSlider,
  recordingProgressStyle,
  useRecordingSeekHandlers,
  type RecordingPlayerController,
} from '@/pages/record/RecordingPlayer';
import { DIMS } from '@vt/core/curriculum';
import { pad2 } from '@vt/core/selectors';
import type { ReviewAssessment } from '@vt/shared';
import dayjs from 'dayjs';
import type { ReactNode } from 'react';

export interface AssessmentHistoryTableProps {
  /** 新的在前 */
  history: ReviewAssessment[];
  player: RecordingPlayerController;
  /** 该录音的 objectURL 是否已就绪，就绪才可试听 */
  isAvailable: (rel: string) => boolean;
}

interface RowProps {
  a: ReviewAssessment;
  player: RecordingPlayerController;
  available: boolean;
}

function Row({ a, player, available }: Readonly<RowProps>): ReactNode {
  const rel = a.recording;
  const active = player.state.rel === rel;
  const seek = useRecordingSeekHandlers(rel, player);
  return (
    <TableRow
      className={active ? 'vt-rec-row-progress' : undefined}
      style={active ? recordingProgressStyle(player.state) : undefined}
      {...(active ? seek : {})}
    >
      <TableCell className="vt-num text-[calc(13px*var(--vt-font-scale,1))]">
        {dayjs(a.at).format('YYYY-MM-DD HH:mm')}
      </TableCell>
      <TableCell className="text-[calc(13px*var(--vt-font-scale,1))]">
        {'W' + pad2(a.week)}
      </TableCell>
      <TableCell className="text-[calc(13px*var(--vt-font-scale,1))]">
        {'第 ' + a.dayIndex + ' 天'}
      </TableCell>
      <TableCell className="vt-num text-[calc(13px*var(--vt-font-scale,1))]">
        {a.f0 ? a.f0 + ' Hz' : '—'}
      </TableCell>
      <TableCell className="text-[calc(13px*var(--vt-font-scale,1))] whitespace-normal">
        {DIMS.map((d) => d.label + ' ' + a.self[d.key]).join(' · ')}
      </TableCell>
      <TableCell className="text-[calc(13px*var(--vt-font-scale,1))] whitespace-normal">
        {a.note || '—'}
      </TableCell>
      <TableCell>
        <RecordingPlayerCell rel={rel} player={player} available={available} />
        {active ? <RecordingSeekSlider rel={rel} player={player} /> : null}
      </TableCell>
    </TableRow>
  );
}

/** 复评历史：受控表格；player 与 objectURL 由 AssessmentHistorySection 共享 */
export function AssessmentHistoryTable({
  history,
  player,
  isAvailable,
}: Readonly<AssessmentHistoryTableProps>): ReactNode {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            时间
          </TableHead>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            周次
          </TableHead>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            训练日
          </TableHead>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            音高（F0）
          </TableHead>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            自评（五项）
          </TableHead>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            备注
          </TableHead>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            试听
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {history.map((a) => (
          <Row
            key={`${a.round}-${a.at}-${a.recording}`}
            a={a}
            player={player}
            available={isAvailable(a.recording)}
          />
        ))}
      </TableBody>
    </Table>
  );
}
