import { ChartTooltip, useChartHover } from '@/components/charts/ChartTooltip';
import { LiveG2Chart } from '@/components/charts/LiveG2Chart';
import {
  PITCH_CHART_MAX_HZ,
  PITCH_CHART_MIN_HZ,
  PITCH_HISTORY_POINTS,
  PITCH_HISTORY_SECONDS,
  PITCH_ZONES,
} from '@/lib/realtime-analysis';
import { buildPitchSpec, PITCH_PLOT_INSETS } from '@/pages/realtime/pitch-spec';
import { FONT_MONO, useTheme } from '@/theme';
import { useId, useMemo, type ReactNode } from 'react';

export function PitchPanel({
  hz,
  pitchHistory,
  historyPoints = PITCH_HISTORY_POINTS,
  hzLabel = '当前基频',
  description,
  caption,
}: Readonly<{
  hz: number | null;
  pitchHistory: readonly (number | null)[];
  historyPoints?: number;
  hzLabel?: string;
  description?: string;
  caption?: string;
}>): ReactNode {
  const { resolvedTheme: mode, tokens: token } = useTheme();
  const descriptionId = useId();
  const points = Math.max(2, Math.floor(historyPoints));
  const spec = useMemo(
    () => buildPitchSpec(pitchHistory, mode, token, points),
    [pitchHistory, mode, token, points],
  );
  const {
    hostRef,
    hover,
    onPointerMove,
    onPointerLeave,
    onPointerCancel,
    onMouseLeave,
  } = useChartHover(PITCH_PLOT_INSETS);
  const samples = pitchHistory.slice(-points);
  const index = hover ? Math.round(hover.ratioX * (points - 1)) : -1;
  const sample = index < samples.length ? samples[index] : undefined;
  const hzValue =
    typeof sample === 'number' && Number.isFinite(sample) ? sample : null;
  const zone =
    hzValue === null
      ? undefined
      : PITCH_ZONES.find(
          (item) => hzValue >= item.minHz && hzValue <= item.maxHz,
        )?.label;
  const desc =
    hz === null ? '等待音频输入。' : '当前基频 ' + Math.round(hz) + ' Hz。';
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
          {hzLabel}
        </span>
        <span
          className="vt-num font-semibold text-foreground"
          style={{ fontFamily: FONT_MONO, fontSize: token.fontSizeHeading2 }}
        >
          {hz === null ? '—' : Math.round(hz) + ' Hz'}
        </span>
      </div>
      <div
        ref={hostRef}
        data-slot="pitch-chart"
        className="relative"
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        onPointerCancel={onPointerCancel}
        onMouseLeave={onMouseLeave}
      >
        <LiveG2Chart
          spec={spec}
          ariaLabel="实时音高曲线"
          role="img"
          aria-describedby={descriptionId}
          style={{ aspectRatio: '960 / 360' }}
        />
        <span id={descriptionId} className="sr-only">
          {description ?? (
            <>
              {desc}纵轴 {PITCH_CHART_MIN_HZ} 至 {PITCH_CHART_MAX_HZ}{' '}
              Hz，背景色带从低到高为男性、中性、女性音区。
            </>
          )}
        </span>
        {hover && index < samples.length ? (
          <ChartTooltip
            x={hover.x}
            y={hover.y}
            title="音高"
            rows={[
              {
                label: '音高',
                value: hzValue === null ? '—' : `${Math.round(hzValue)} Hz`,
              },
              { label: '音区', value: zone ?? '—' },
            ]}
          />
        ) : null}
      </div>
      <p className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
        {caption ?? (
          <>
            滚动显示最近约 {PITCH_HISTORY_SECONDS}{' '}
            秒的音高轨迹；色带为常见音区参考， 停顿处自动断开。
          </>
        )}
      </p>
    </div>
  );
}
