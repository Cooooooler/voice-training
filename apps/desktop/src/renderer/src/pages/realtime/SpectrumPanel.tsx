import {
  SPECTRUM_CHART_MAX_DB,
  SPECTRUM_CHART_MAX_HZ,
  SPECTRUM_DISPLAY_OFFSET_DB,
  SPECTRUM_FREQ_TICKS,
  SPECTRUM_LEVEL_TICKS,
  buildSpectrumCurves,
  spectrumFrequencyRatio,
  spectrumLevelRatio,
  spectrumMarker,
  type SpectrumPoint,
} from '@/lib/realtime-analysis';
import { FONT_MONO, SPECTRUM_PALETTE, useTheme } from '@/theme';
import { Typography, theme } from 'antd';
import { useMemo, type ReactNode } from 'react';

const CHART_WIDTH = 960;
const CHART_HEIGHT = 420;
const PLOT_LEFT = 52;
const PLOT_RIGHT = CHART_WIDTH - 8;
const PLOT_TOP = 14;
const PLOT_BOTTOM = CHART_HEIGHT - 34;
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;

function formatFreqTick(hz: number): string {
  if (hz === 0) return '0';
  return hz >= 1000 ? hz / 1000 + 'k' : String(hz);
}

function tickTextAnchor(tick: number): 'start' | 'middle' | 'end' {
  if (tick === 0) return 'start';
  if (tick === SPECTRUM_CHART_MAX_HZ) return 'end';
  return 'middle';
}

function pointX(point: SpectrumPoint): number {
  return PLOT_LEFT + point.x * PLOT_WIDTH;
}

function pointY(point: SpectrumPoint): number {
  return PLOT_BOTTOM - point.y * PLOT_HEIGHT;
}

function pointCoord(point: SpectrumPoint): string {
  return pointX(point).toFixed(1) + ',' + pointY(point).toFixed(1);
}

function envelopeArea(points: readonly SpectrumPoint[]): string {
  const first = points[0];
  const last = points.at(-1);
  if (!last) return '';
  const line = 'M' + points.map(pointCoord).join(' L');
  return (
    line +
    ' L' +
    pointX(last).toFixed(1) +
    ' ' +
    PLOT_BOTTOM +
    ' L' +
    pointX(first).toFixed(1) +
    ' ' +
    PLOT_BOTTOM +
    ' Z'
  );
}

export function SpectrumPanel({
  spectrumDb,
  spectrumPeakDb,
  sampleRate,
  fftSize,
  hz,
}: Readonly<{
  spectrumDb: readonly number[];
  spectrumPeakDb: readonly number[];
  sampleRate: number;
  fftSize: number;
  hz: number | null;
}>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const palette = SPECTRUM_PALETTE[mode];
  const curves = useMemo(
    () => buildSpectrumCurves(spectrumDb, spectrumPeakDb, sampleRate, fftSize),
    [spectrumDb, spectrumPeakDb, sampleRate, fftSize],
  );
  const marker = useMemo(
    () => spectrumMarker(curves.envelope, hz),
    [curves.envelope, hz],
  );
  const hasData = curves.current.length > 0;
  const envelopeLine = hasData
    ? 'M' + curves.envelope.map(pointCoord).join(' L')
    : '';
  const currentPoints = hasData ? curves.current.map(pointCoord).join(' ') : '';
  const areaPath = hasData ? envelopeArea(curves.envelope) : '';
  const markerLabel =
    marker !== null && hz !== null ? Math.round(hz) + ' Hz' : '';
  const markerNote = markerLabel ? '当前基频标记 ' + markerLabel + '。' : '';
  const desc = hasData
    ? '当前帧实时频谱与峰值保持包络，横轴 0–' +
      SPECTRUM_CHART_MAX_HZ / 1000 +
      ' kHz ERB 感知频率刻度，纵轴 0–' +
      SPECTRUM_CHART_MAX_DB +
      ' dB 相对刻度。' +
      markerNote
    : '等待音频输入。';
  const viewBox = '0 0 ' + CHART_WIDTH + ' ' + CHART_HEIGHT;
  return (
    <div className="flex flex-col gap-2">
      <svg
        viewBox={viewBox}
        role="img"
        aria-label="实时频谱图"
        className="w-full"
        style={{ height: 'auto', display: 'block' }}
      >
        <desc>{desc}</desc>
        <rect
          data-slot="spectrum-plot"
          x={0}
          y={0}
          width={CHART_WIDTH}
          height={CHART_HEIGHT}
          rx={token.borderRadiusLG}
          fill={palette.plot}
        />
        {SPECTRUM_LEVEL_TICKS.map((tick) => {
          const y = PLOT_BOTTOM - spectrumLevelRatio(tick) * PLOT_HEIGHT;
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
                data-slot="spectrum-level-tick"
                x={PLOT_LEFT - 10}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                fill={token.colorText}
                fontFamily={FONT_MONO}
                fontSize={token.fontSizeSM}
              >
                {tick}
              </text>
            </g>
          );
        })}
        {SPECTRUM_FREQ_TICKS.map((tick) => {
          const x = PLOT_LEFT + spectrumFrequencyRatio(tick) * PLOT_WIDTH;
          const anchor = tickTextAnchor(tick);
          return (
            <g key={tick}>
              <line
                x1={x}
                x2={x}
                y1={PLOT_BOTTOM}
                y2={PLOT_BOTTOM + 5}
                stroke={palette.grid}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              <text
                data-slot="spectrum-freq-tick"
                x={x}
                y={CHART_HEIGHT - 10}
                textAnchor={anchor}
                fill={token.colorText}
                fontFamily={FONT_MONO}
                fontSize={token.fontSizeSM}
              >
                {formatFreqTick(tick)}
              </text>
            </g>
          );
        })}
        {hasData ? (
          <>
            <path
              data-slot="spectrum-envelope"
              d={areaPath}
              fill={palette.area}
              fillOpacity={0.9}
            />
            <path
              data-slot="spectrum-envelope-line"
              d={envelopeLine}
              fill="none"
              stroke={palette.envelope}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            <polyline
              data-slot="spectrum-current"
              points={currentPoints}
              fill="none"
              stroke={palette.line}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </>
        ) : (
          <text
            x={PLOT_LEFT + PLOT_WIDTH / 2}
            y={PLOT_TOP + PLOT_HEIGHT / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            fill={token.colorText}
            fontSize={token.fontSize}
          >
            等待音频输入…
          </text>
        )}
        {marker !== null ? (
          <g>
            <circle
              data-slot="spectrum-marker"
              cx={pointX(marker)}
              cy={pointY(marker)}
              r={8}
              fill={palette.marker}
              stroke={palette.markerRing}
              strokeWidth={3}
            />
            <text
              data-slot="spectrum-marker-label"
              x={Math.min(
                PLOT_RIGHT - 44,
                Math.max(PLOT_LEFT + 44, pointX(marker)),
              )}
              y={Math.max(PLOT_TOP + token.fontSize + 2, pointY(marker) - 18)}
              textAnchor="middle"
              fill={token.colorText}
              fontSize={token.fontSize}
              fontWeight={600}
            >
              {markerLabel}
            </text>
          </g>
        ) : null}
      </svg>
      <Typography.Text type="secondary">
        横轴为 0–{SPECTRUM_CHART_MAX_HZ / 1000} kHz 的 ERB 感知频率刻度，纵轴 0–
        {SPECTRUM_CHART_MAX_DB} dB 为相对刻度（幅度 dB +{' '}
        {SPECTRUM_DISPLAY_OFFSET_DB}
        ）。浅蓝填充为峰值保持包络（缓慢衰减），红线为当前帧频谱，红点标记当前检测到的基频。
      </Typography.Text>
    </div>
  );
}
