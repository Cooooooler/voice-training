import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  RecordingPlayerCell,
  RecordingSeekSlider,
  recordingProgressStyle,
  useRecordingSeekHandlers,
  type RecordingPlayerController,
} from '@/pages/record/RecordingPlayer';
import { DIMS } from '@vt/core/curriculum';
import { pad2 } from '@vt/core/selectors';
import type { BaselineAssessment } from '@vt/shared';
import dayjs from 'dayjs';
import type { ReactNode } from 'react';

export interface BaselineAssessmentCardProps {
  /** 新的在前 */
  items: BaselineAssessment[];
  player: RecordingPlayerController;
  /** 该录音的 objectURL 是否已就绪，就绪才可试听 */
  isAvailable: (rel: string) => boolean;
}

interface BaselineRowProps {
  a: BaselineAssessment;
  player: RecordingPlayerController;
  available: boolean;
}

function BaselineRow({
  a,
  player,
  available,
}: Readonly<BaselineRowProps>): ReactNode {
  const rel = a.recording;
  const active = player.state.rel === rel;
  return (
    // 三行：轮次/时间/周次/音高 → 五项自评与备注 → 试听（靠右）
    <li className="flex flex-col gap-1.5 py-2 text-[calc(13px*var(--vt-font-scale,1))]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="vt-num text-muted-foreground">
          {'第 ' + a.round + ' 轮'}
        </span>
        <span className="vt-num">{dayjs(a.at).format('YYYY-MM-DD HH:mm')}</span>
        <span>{'W' + pad2(a.week)}</span>
        <span className="vt-num">{a.f0 ? a.f0 + ' Hz' : '—'}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="whitespace-normal">
          {DIMS.map((d) => d.label + ' ' + a.self[d.key]).join(' · ')}
        </span>
        <span className="whitespace-normal text-muted-foreground">
          {a.note || '—'}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
        <RecordingPlayerCell rel={rel} player={player} available={available} />
        {active ? <RecordingSeekSlider rel={rel} player={player} /> : null}
      </div>
    </li>
  );
}

interface BaselineProgressProps {
  rel: string;
  player: RecordingPlayerController;
}

/** 活动基线的进度条：紧贴卡片底边、横贯整宽，底边可拖动 seek（与复评表同一套手势） */
function BaselineProgress({
  rel,
  player,
}: Readonly<BaselineProgressProps>): ReactNode {
  const seek = useRecordingSeekHandlers(rel, player);
  return (
    <div
      data-slot="baseline-progress"
      className="vt-rec-progress vt-rec-progress-bar absolute inset-x-0 bottom-0 z-10 h-[6px]"
      style={recordingProgressStyle(player.state)}
      {...seek}
    />
  );
}

/** 基线录音：独立卡片展示 kind === 'baseline' 的评估，与复评历史共用同一个播放器 */
export function BaselineAssessmentCard({
  items,
  player,
  isAvailable,
}: Readonly<BaselineAssessmentCardProps>): ReactNode {
  // 活动行可能是卡片里任意一条基线；进度条挂在卡片底边（Card 为定位宿主）
  const activeItem = items.find((a) => a.recording === player.state.rel);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
          基线录音
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {items.map((a) => (
            <BaselineRow
              key={`${a.round}-${a.at}-${a.recording}`}
              a={a}
              player={player}
              available={isAvailable(a.recording)}
            />
          ))}
        </ul>
      </CardContent>
      {activeItem ? (
        <BaselineProgress rel={activeItem.recording} player={player} />
      ) : null}
    </Card>
  );
}
