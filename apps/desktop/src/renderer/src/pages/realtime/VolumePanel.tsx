import { Metric } from '@/components/ui/Metric';
import {
  VOLUME_CHART_MAX_DB,
  VOLUME_CHART_MIN_DB,
  VOLUME_DISPLAY_OFFSET_DB,
  VOLUME_HISTORY_POINTS,
  VOLUME_HISTORY_SECONDS,
  volumeChartRatio,
  volumeLevelDb,
  volumeSegments,
  type VolumeSample,
} from '@/lib/realtime-analysis';
import { FONT_MONO, VOLUME_PALETTE, useTheme } from '@/theme';
import { Typography, theme } from 'antd';
import type { ReactNode } from 'react';

const VOLUME_TICKS = Array.from(
  { length: (VOLUME_CHART_MAX_DB - VOLUME_CHART_MIN_DB) / 10 + 1 },
  (_, index) => VOLUME_CHART_MIN_DB + index * 10,
);

const CHART_WIDTH = 960;
const CHART_HEIGHT = 420;
const PLOT_LEFT = 78;
const PLOT_RIGHT = CHART_WIDTH - 8;
const PLOT_TOP = 22;
const PLOT_BOTTOM = CHART_HEIGHT - 18;
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const POINT_STEP_X = PLOT_WIDTH / (VOLUME_HISTORY_POINTS - 1);
const EMPTY_TEXT = '等待音频输入…';

function levelY(level: number): number {
  return (
    PLOT_BOTTOM -
    ((level - VOLUME_CHART_MIN_DB) /
      (VOLUME_CHART_MAX_DB - VOLUME_CHART_MIN_DB)) *
      PLOT_HEIGHT
  );
}

function pointX(index: number): number {
  return PLOT_LEFT + index * POINT_STEP_X;
}

function pointY(db: number): number {
  return PLOT_BOTTOM - volumeChartRatio(db) * PLOT_HEIGHT;
}

function pointCoord(sample: VolumeSample): string {
  return pointX(sample.index).toFixed(1) + ',' + pointY(sample.db).toFixed(1);
}

export function VolumePanel({
  rmsDb,
  peakDb,
  volumeHistory,
}: Readonly<{
  rmsDb: number | null;
  peakDb: number | null;
  volumeHistory: readonly (number | null)[];
}>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const palette = VOLUME_PALETTE[mode];
  const samples = volumeHistory.slice(-VOLUME_HISTORY_POINTS);
  const segments = volumeSegments(samples);
  const latestDb = samples[samples.length - 1] ?? null;
  const latestLevel =
    latestDb === null || !Number.isFinite(latestDb)
      ? null
      : volumeLevelDb(latestDb);
  const viewBox = '0 0 ' + CHART_WIDTH + ' ' + CHART_HEIGHT;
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
      <svg
        viewBox={viewBox}
        role="img"
        aria-label="实时音量曲线"
        className="w-full"
        style={{ height: 'auto', display: 'block' }}
      >
        <desc>
          {desc}纵轴 {VOLUME_CHART_MIN_DB} 至 {VOLUME_CHART_MAX_DB} dB，滚动显示
          最近约 {VOLUME_HISTORY_SECONDS} 秒的 RMS 音量轨迹。
        </desc>
        <rect
          data-slot="volume-plot"
          x={0}
          y={0}
          width={CHART_WIDTH}
          height={CHART_HEIGHT}
          rx={token.borderRadiusLG}
          fill={palette.plot}
        />
        {VOLUME_TICKS.map((tick) => {
          const y = levelY(tick);
          return (
            <g key={tick}>
              <line
                x1={PLOT_LEFT}
                x2={PLOT_RIGHT}
                y1={y}
                y2={y}
                stroke={palette.grid}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              <text
                data-slot="volume-tick"
                x={PLOT_LEFT - 12}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                fill={token.colorText}
                fontFamily={FONT_MONO}
                fontSize={token.fontSizeSM}
              >
                {tick} dB
              </text>
            </g>
          );
        })}
        <line
          x1={PLOT_LEFT}
          x2={PLOT_LEFT}
          y1={PLOT_TOP}
          y2={PLOT_BOTTOM}
          stroke={palette.axis}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
        {segments.map((segment) => (
          <g key={segment[0].index}>
            {segment.length > 1 ? (
              <polyline
                data-slot="volume-line"
                points={segment.map(pointCoord).join(' ')}
                fill="none"
                stroke={palette.line}
                strokeWidth={4}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ) : (
              <circle
                data-slot="volume-point"
                cx={pointX(segment[0].index)}
                cy={pointY(segment[0].db)}
                r={3.5}
                fill={palette.line}
              />
            )}
          </g>
        ))}
        {segments.length === 0 ? (
          <text
            x={PLOT_LEFT + PLOT_WIDTH / 2}
            y={PLOT_TOP + PLOT_HEIGHT / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            fill={token.colorText}
            fontSize={token.fontSize}
          >
            {EMPTY_TEXT}
          </text>
        ) : null}
      </svg>
      <Typography.Text type="secondary">
        滚动显示最近约 {VOLUME_HISTORY_SECONDS} 秒的 RMS 音量轨迹；纵轴为{' '}
        {VOLUME_CHART_MIN_DB}–{VOLUME_CHART_MAX_DB} dB 的相对刻度（RMS dBFS +{' '}
        {VOLUME_DISPLAY_OFFSET_DB}，非校准声压级）。数值越接近 0 dBFS
        越响；长期大声发声可能伤嗓，请保持舒适音量。
      </Typography.Text>
    </div>
  );
}
