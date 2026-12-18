import {
  PITCH_CHART_MAX_HZ,
  PITCH_CHART_MIN_HZ,
  PITCH_HISTORY_POINTS,
  PITCH_HISTORY_SECONDS,
  PITCH_ZONES,
  pitchChartRatio,
  pitchSegments,
  type PitchSample,
} from '@/lib/realtime-analysis';
import { FONT_MONO, PITCH_PALETTE, useTheme } from '@/theme';
import { Typography, theme } from 'antd';
import type { ReactNode } from 'react';

const PITCH_TICKS = Array.from(
  { length: (PITCH_CHART_MAX_HZ - PITCH_CHART_MIN_HZ) / 50 + 1 },
  (_, index) => PITCH_CHART_MIN_HZ + index * 50,
);

const CHART_WIDTH = 960;
const CHART_HEIGHT = 360;
const PLOT_LEFT = 58;
const PLOT_RIGHT = CHART_WIDTH - 8;
const TRACE_RIGHT = CHART_WIDTH - 64;
const PLOT_TOP = 10;
const PLOT_BOTTOM = CHART_HEIGHT - 10;
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT;
const TRACE_WIDTH = TRACE_RIGHT - PLOT_LEFT;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const POINT_STEP_X = TRACE_WIDTH / (PITCH_HISTORY_POINTS - 1);
/** 10 秒窗口约 143 个采样点，按 3 帧抽样绘制圆点以保持参考图的点距。 */
const MARKER_STRIDE = 3;

function pitchY(hz: number): number {
  return PLOT_BOTTOM - pitchChartRatio(hz) * PLOT_HEIGHT;
}

function pointX(index: number): number {
  return PLOT_LEFT + index * POINT_STEP_X;
}

function pointCoord(sample: PitchSample): string {
  return pointX(sample.index).toFixed(1) + ',' + pitchY(sample.hz).toFixed(1);
}

function markerSamples(segment: readonly PitchSample[]): PitchSample[] {
  const last = segment.length - 1;
  return segment.filter(
    (_, index) => index === 0 || index === last || index % MARKER_STRIDE === 0,
  );
}

export function PitchPanel({
  hz,
  pitchHistory,
}: Readonly<{
  hz: number | null;
  pitchHistory: readonly (number | null)[];
}>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const palette = PITCH_PALETTE[mode];
  const samples = pitchHistory.slice(-PITCH_HISTORY_POINTS);
  const segments = pitchSegments(samples);
  const plotBackground = token.colorFillQuaternary;
  const viewBox = '0 0 ' + CHART_WIDTH + ' ' + CHART_HEIGHT;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Typography.Text type="secondary">当前基频</Typography.Text>
        <Typography.Text
          strong
          style={{ fontFamily: FONT_MONO, fontSize: token.fontSizeHeading2 }}
        >
          {hz === null ? '—' : Math.round(hz) + ' Hz'}
        </Typography.Text>
      </div>
      <svg
        viewBox={viewBox}
        role="img"
        aria-label="实时音高曲线"
        className="w-full"
        style={{ height: 'auto', display: 'block' }}
      >
        <desc>
          {hz === null
            ? '等待音频输入。'
            : '当前基频 ' + Math.round(hz) + ' Hz。'}
          纵轴 50 至 450 Hz，背景色带从低到高为男性、中性、女性音区。
        </desc>
        <rect
          x={PLOT_LEFT}
          y={PLOT_TOP}
          width={PLOT_WIDTH}
          height={PLOT_HEIGHT}
          fill={plotBackground}
        />
        {PITCH_ZONES.map((zone) => {
          const top = pitchY(zone.maxHz);
          const bottom = pitchY(zone.minHz);
          return (
            <rect
              key={zone.key}
              data-slot="pitch-zone"
              x={PLOT_LEFT}
              y={top}
              width={PLOT_WIDTH}
              height={bottom - top}
              fill={palette[zone.key]}
            />
          );
        })}
        {PITCH_TICKS.map((tick) => {
          const y = pitchY(tick);
          return (
            <g key={tick}>
              <line
                x1={PLOT_LEFT}
                x2={PLOT_RIGHT}
                y1={y}
                y2={y}
                stroke={palette.grid}
                strokeOpacity={0.55}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              <text
                x={PLOT_LEFT - 8}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                fill={token.colorTextSecondary}
                fontFamily={FONT_MONO}
                fontSize={token.fontSizeSM}
              >
                {tick} Hz
              </text>
            </g>
          );
        })}
        {PITCH_ZONES.map((zone) => (
          <text
            key={zone.key}
            x={PLOT_RIGHT - 10}
            y={pitchY(zone.maxHz) + token.fontSize + 4}
            textAnchor="end"
            fill={token.colorText}
            fontSize={token.fontSize}
            fontWeight={600}
          >
            {zone.label}
          </text>
        ))}
        {segments.map((segment) => (
          <g key={segment[0].index}>
            {segment.length > 1 ? (
              <polyline
                data-slot="pitch-line"
                points={segment.map(pointCoord).join(' ')}
                fill="none"
                stroke={palette.line}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
            {markerSamples(segment).map((sample) => (
              <circle
                key={sample.index}
                data-slot="pitch-point"
                cx={pointX(sample.index)}
                cy={pitchY(sample.hz)}
                r={5}
                fill={palette.point}
              />
            ))}
          </g>
        ))}
        {segments.length === 0 ? (
          <text
            x={PLOT_LEFT + PLOT_WIDTH / 2}
            y={PLOT_TOP + PLOT_HEIGHT / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            fill={token.colorTextSecondary}
            fontSize={token.fontSize}
          >
            等待音频输入…
          </text>
        ) : null}
      </svg>
      <Typography.Text type="secondary">
        滚动显示最近约 {PITCH_HISTORY_SECONDS}{' '}
        秒的音高轨迹；色带为常见音区参考， 停顿处自动断开。
      </Typography.Text>
    </div>
  );
}
