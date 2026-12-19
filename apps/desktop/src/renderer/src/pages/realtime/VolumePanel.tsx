import {
  ChartTooltip,
  useChartHover,
  type ChartTooltipRow,
} from '@/components/charts/ChartTooltip';
import { LiveG2Chart } from '@/components/charts/LiveG2Chart';
import { Metric } from '@/components/ui/Metric';
import { SketchLayer } from '@/components/ui/sketch';
import {
  VOLUME_CHART_MAX_DB,
  VOLUME_CHART_MIN_DB,
  VOLUME_DISPLAY_OFFSET_DB,
  VOLUME_HISTORY_POINTS,
  VOLUME_HISTORY_SECONDS,
  volumeLevelDb,
} from '@/lib/realtime-analysis';
import {
  buildVolumeSpec,
  VOLUME_PLOT_INSETS,
} from '@/pages/realtime/volume-spec';
import { useTheme } from '@/theme';
import { useId, useMemo, type ReactNode } from 'react';

function volumeTooltipRows(db: number | null): ChartTooltipRow[] {
  if (db === null || !Number.isFinite(db)) {
    return [
      { label: '相对音量', value: '—' },
      { label: 'RMS', value: '—' },
    ];
  }
  return [
    { label: '相对音量', value: `${Math.round(volumeLevelDb(db))} dB` },
    { label: 'RMS', value: `${db.toFixed(1)} dBFS` },
  ];
}

export function VolumePanel({
  rmsDb,
  peakDb,
  volumeHistory,
  historyPoints = VOLUME_HISTORY_POINTS,
  rmsHint = '当前帧均方根电平',
  peakHint = '当前帧最大瞬时电平',
  description,
  caption,
}: Readonly<{
  rmsDb: number | null;
  peakDb: number | null;
  volumeHistory: readonly (number | null)[];
  historyPoints?: number;
  rmsHint?: string;
  peakHint?: string;
  description?: string;
  caption?: string;
}>): ReactNode {
  const { resolvedTheme: mode, tokens: token } = useTheme();
  const descriptionId = useId();
  const points = Math.max(2, Math.floor(historyPoints));
  const {
    hostRef,
    hover,
    onPointerMove,
    onPointerLeave,
    onPointerCancel,
    onMouseLeave,
  } = useChartHover(VOLUME_PLOT_INSETS);
  const spec = useMemo(
    () => buildVolumeSpec(volumeHistory, mode, token, points),
    [volumeHistory, mode, token, points],
  );
  const latestDb = volumeHistory.at(-1) ?? null;
  const samples = volumeHistory.slice(-points);
  const hoverIndex =
    hover === null ? -1 : Math.round(hover.ratioX * (points - 1));
  const latestLevel =
    latestDb === null || !Number.isFinite(latestDb)
      ? null
      : volumeLevelDb(latestDb);
  const desc =
    latestLevel === null
      ? '等待音频输入。'
      : '当前相对音量 ' + Math.round(latestLevel) + ' dB。';
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Metric.Root
          size="md"
          className="vt-sketch-host vt-sketch-ink-border relative"
        >
          <SketchLayer shape="rect" radius={8} roughness={1.1} inset={1.5} />
          <Metric.Label>RMS 音量</Metric.Label>
          <Metric.Value>
            {rmsDb === null ? '—' : rmsDb.toFixed(1) + ' dBFS'}
          </Metric.Value>
          <Metric.Hint>{rmsHint}</Metric.Hint>
        </Metric.Root>
        <Metric.Root
          size="md"
          className="vt-sketch-host vt-sketch-ink-border relative"
        >
          <SketchLayer shape="rect" radius={8} roughness={1.1} inset={1.5} />
          <Metric.Label>峰值</Metric.Label>
          <Metric.Value>
            {peakDb === null ? '—' : peakDb.toFixed(1) + ' dBFS'}
          </Metric.Value>
          <Metric.Hint>{peakHint}</Metric.Hint>
        </Metric.Root>
      </div>
      <div
        ref={hostRef}
        className="relative"
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        onPointerCancel={onPointerCancel}
        onMouseLeave={onMouseLeave}
      >
        <LiveG2Chart
          spec={spec}
          ariaLabel="实时音量曲线"
          role="img"
          aria-describedby={descriptionId}
          style={{ aspectRatio: '960 / 420' }}
        />
        {hover !== null && hoverIndex < samples.length ? (
          <ChartTooltip
            x={hover.x}
            y={hover.y}
            title="音量"
            rows={volumeTooltipRows(samples[hoverIndex] ?? null)}
          />
        ) : null}
        <span id={descriptionId} className="sr-only">
          {description ?? (
            <>
              {desc}纵轴 {VOLUME_CHART_MIN_DB} 至 {VOLUME_CHART_MAX_DB}{' '}
              dB，滚动显示最近约 {VOLUME_HISTORY_SECONDS} 秒的 RMS 音量轨迹。
            </>
          )}
        </span>
      </div>
      <p className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
        {caption ?? (
          <>
            滚动显示最近约 {VOLUME_HISTORY_SECONDS} 秒的 RMS 音量轨迹；纵轴为{' '}
            {VOLUME_CHART_MIN_DB}–{VOLUME_CHART_MAX_DB} dB 的相对刻度（RMS dBFS
            + {VOLUME_DISPLAY_OFFSET_DB}，非校准声压级）。数值越接近 0 dBFS
            越响；长期大声发声可能伤嗓，请保持舒适音量。
          </>
        )}
      </p>
    </div>
  );
}
