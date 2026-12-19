import { LiveG2Chart } from '@/components/charts/LiveG2Chart';
import { Metric } from '@/components/ui/Metric';
import {
  VOLUME_CHART_MAX_DB,
  VOLUME_CHART_MIN_DB,
  VOLUME_DISPLAY_OFFSET_DB,
  VOLUME_HISTORY_SECONDS,
  volumeLevelDb,
} from '@/lib/realtime-analysis';
import { useTheme } from '@/theme';
import { useId, useMemo, type ReactNode } from 'react';
import { buildVolumeSpec } from './volume-spec';

export function VolumePanel({
  rmsDb,
  peakDb,
  volumeHistory,
}: Readonly<{
  rmsDb: number | null;
  peakDb: number | null;
  volumeHistory: readonly (number | null)[];
}>): ReactNode {
  const { resolvedTheme: mode, tokens: token } = useTheme();
  const descriptionId = useId();
  const spec = useMemo(
    () => buildVolumeSpec(volumeHistory, mode, token),
    [volumeHistory, mode, token],
  );
  const latestDb = volumeHistory.at(-1) ?? null;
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
        <Metric.Root size="md">
          <Metric.Label>RMS 音量</Metric.Label>
          <Metric.Value>
            {rmsDb === null ? '—' : rmsDb.toFixed(1) + ' dBFS'}
          </Metric.Value>
          <Metric.Hint>当前帧均方根电平</Metric.Hint>
        </Metric.Root>
        <Metric.Root size="md">
          <Metric.Label>峰值</Metric.Label>
          <Metric.Value>
            {peakDb === null ? '—' : peakDb.toFixed(1) + ' dBFS'}
          </Metric.Value>
          <Metric.Hint>当前帧最大瞬时电平</Metric.Hint>
        </Metric.Root>
      </div>
      <div>
        <LiveG2Chart
          spec={spec}
          ariaLabel="实时音量曲线"
          role="img"
          aria-describedby={descriptionId}
          style={{ aspectRatio: '960 / 420' }}
        />
        <span id={descriptionId} className="sr-only">
          {desc}纵轴 {VOLUME_CHART_MIN_DB} 至 {VOLUME_CHART_MAX_DB}{' '}
          dB，滚动显示最近约 {VOLUME_HISTORY_SECONDS} 秒的 RMS 音量轨迹。
        </span>
      </div>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        滚动显示最近约 {VOLUME_HISTORY_SECONDS} 秒的 RMS 音量轨迹；纵轴为{' '}
        {VOLUME_CHART_MIN_DB}–{VOLUME_CHART_MAX_DB} dB 的相对刻度（RMS dBFS +{' '}
        {VOLUME_DISPLAY_OFFSET_DB}，非校准声压级）。数值越接近 0 dBFS
        越响；长期大声发声可能伤嗓，请保持舒适音量。
      </p>
    </div>
  );
}
