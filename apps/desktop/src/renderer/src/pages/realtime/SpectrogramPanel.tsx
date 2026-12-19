import {
  SPECTROGRAM_FREQ_TICKS,
  SPECTROGRAM_HISTORY_SECONDS,
  SPECTROGRAM_MAX_HZ,
  SPECTROGRAM_MIN_HZ,
  SPECTROGRAM_ROWS,
  alignPitchHistory,
  buildSpectrogramRamp,
  pitchSegments,
  sampleSpectrogramColor,
  spectrogramDisplayLevel,
  spectrogramFrequencyRatio,
  type PitchSample,
} from '@/lib/realtime-analysis';
import { FONT_MONO, SPECTROGRAM_PALETTE, useTheme } from '@/theme';
import {
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';

const CHART_WIDTH = 960;
const CHART_HEIGHT = 400;
const PLOT_WIDTH = 900;
const PLOT_RIGHT = PLOT_WIDTH;
const PLOT_TOP = 8;
const PLOT_BOTTOM = 392;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const FRAME_WIDTH = PLOT_WIDTH / SPECTROGRAM_ROWS;
const AXIS_TEXT_X = PLOT_RIGHT + 10;
/** 约 9px 一帧时每 2 帧画一个圆点，point 间距与参考图一致。 */
const PITCH_MARKER_STRIDE = 2;
const SPECTROGRAM_RAMP = buildSpectrogramRamp(SPECTROGRAM_PALETTE.stops);
const VIEW_BOX = '0 0 ' + CHART_WIDTH + ' ' + CHART_HEIGHT;
const CANVAS_STYLE: CSSProperties = {
  position: 'absolute',
  left: 0,
  top: (PLOT_TOP / CHART_HEIGHT) * 100 + '%',
  width: (PLOT_WIDTH / CHART_WIDTH) * 100 + '%',
  height: (PLOT_HEIGHT / CHART_HEIGHT) * 100 + '%',
  display: 'block',
};

function frequencyY(hz: number): number {
  return PLOT_BOTTOM - spectrogramFrequencyRatio(hz) * PLOT_HEIGHT;
}

function pitchPointX(rowIndex: number, startX: number): number {
  return startX + (rowIndex + 0.5) * FRAME_WIDTH;
}

function markerSamples(segment: readonly PitchSample[]): PitchSample[] {
  const last = segment.length - 1;
  return segment.filter(
    (_, index) =>
      index === 0 || index === last || index % PITCH_MARKER_STRIDE === 0,
  );
}

function pointCoord(sample: PitchSample, startX: number): string {
  return (
    pitchPointX(sample.index, startX).toFixed(1) +
    ',' +
    frequencyY(sample.hz).toFixed(1)
  );
}

export function SpectrogramPanel({
  history,
  pitchHistory = [],
  description,
  caption,
}: Readonly<{
  history: readonly (readonly number[])[];
  pitchHistory?: readonly (number | null)[];
  description?: string;
  caption?: string;
}>): ReactNode {
  const { tokens: token } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bufferRef = useRef<HTMLCanvasElement | null>(null);
  const rows = useMemo(() => history.slice(-SPECTROGRAM_ROWS), [history]);
  const alignedPitch = useMemo(
    () => alignPitchHistory(pitchHistory, rows.length),
    [pitchHistory, rows.length],
  );
  const segments = useMemo(() => pitchSegments(alignedPitch), [alignedPitch]);
  const hasData = rows.some((row) => row.length > 0);
  const frameStartX = PLOT_RIGHT - rows.length * FRAME_WIDTH;
  const seconds = Math.round(SPECTROGRAM_HISTORY_SECONDS);
  const fallbackDescription = hasData
    ? '实时声谱图：滚动显示最近约 ' +
      seconds +
      ' 秒的频率能量，纵轴为 ' +
      SPECTROGRAM_MIN_HZ +
      '–' +
      SPECTROGRAM_MAX_HZ +
      ' Hz 的 ERB 感知频率刻度，颜色由深可可到浅玫瑰表示能量由低到高；浅粉折线与圆点标记基频轨迹。'
    : '实时声谱图：等待音频输入。';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = SPECTROGRAM_PALETTE.plot;
    ctx.fillRect(0, 0, width, height);
    const cols = rows.reduce((max, row) => Math.max(max, row.length), 0);
    if (rows.length === 0 || cols === 0) return;
    const buffer = (bufferRef.current ??= document.createElement('canvas'));
    buffer.width = rows.length;
    buffer.height = cols;
    const bufferCtx = buffer.getContext('2d');
    if (!bufferCtx) return;
    bufferCtx.clearRect(0, 0, buffer.width, buffer.height);
    for (let t = 0; t < rows.length; t++) {
      const row = rows[t];
      for (let c = 0; c < row.length; c++) {
        bufferCtx.fillStyle = sampleSpectrogramColor(
          spectrogramDisplayLevel(row[c]),
          SPECTROGRAM_RAMP,
        );
        bufferCtx.fillRect(t, cols - 1 - c, 1, 1);
      }
    }
    const frameWidth = width / SPECTROGRAM_ROWS;
    const startX = width - rows.length * frameWidth;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      buffer,
      0,
      0,
      rows.length,
      cols,
      startX,
      0,
      rows.length * frameWidth,
      height,
    );
  }, [rows]);

  return (
    <div className="flex flex-col gap-2">
      <figure aria-label="实时声谱图" style={{ margin: 0 }}>
        <div
          className="relative aspect-[12/5] w-full overflow-hidden"
          aria-hidden="true"
          style={{
            background: SPECTROGRAM_PALETTE.plot,
            borderRadius: token.borderRadiusLG,
          }}
        >
          <canvas
            ref={canvasRef}
            width={PLOT_WIDTH}
            height={PLOT_HEIGHT}
            style={CANVAS_STYLE}
          />
          <svg
            viewBox={VIEW_BOX}
            aria-hidden="true"
            focusable="false"
            className="absolute inset-0 h-full w-full"
          >
            {SPECTROGRAM_FREQ_TICKS.map((tick) => {
              const y = frequencyY(tick);
              return (
                <g key={tick}>
                  <line
                    x1={PLOT_RIGHT - 4}
                    x2={PLOT_RIGHT + 4}
                    y1={y}
                    y2={y}
                    stroke={SPECTROGRAM_PALETTE.axis}
                    strokeWidth={1}
                  />
                  <text
                    data-slot="spectrogram-freq-tick"
                    x={AXIS_TEXT_X}
                    y={y}
                    textAnchor="start"
                    dominantBaseline="middle"
                    fill={SPECTROGRAM_PALETTE.axisText}
                    fontFamily={FONT_MONO}
                    fontSize={token.fontSizeSM}
                  >
                    {tick}Hz
                  </text>
                </g>
              );
            })}
            {hasData ? (
              segments.map((segment) => (
                <g key={segment[0].index}>
                  {segment.length > 1 ? (
                    <polyline
                      data-slot="spectrogram-pitch-line"
                      points={segment
                        .map((sample) => pointCoord(sample, frameStartX))
                        .join(' ')}
                      fill="none"
                      stroke={SPECTROGRAM_PALETTE.pitchLine}
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null}
                  {markerSamples(segment).map((sample) => (
                    <circle
                      key={sample.index}
                      data-slot="spectrogram-pitch-point"
                      cx={pitchPointX(sample.index, frameStartX)}
                      cy={frequencyY(sample.hz)}
                      r={4.5}
                      fill={SPECTROGRAM_PALETTE.pitchPoint}
                      stroke={SPECTROGRAM_PALETTE.pitchPointRing}
                      strokeWidth={1.5}
                    />
                  ))}
                </g>
              ))
            ) : (
              <text
                data-slot="spectrogram-waiting"
                x={PLOT_WIDTH / 2}
                y={PLOT_TOP + PLOT_HEIGHT / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={SPECTROGRAM_PALETTE.axisText}
                fontSize={token.fontSize}
              >
                等待音频输入…
              </text>
            )}
          </svg>
        </div>
        <figcaption className="sr-only">
          {description ?? fallbackDescription}
        </figcaption>
      </figure>
      <p className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
        {caption ?? (
          <>
            滚动显示最近约 {seconds} 秒的频谱能量（{SPECTROGRAM_MIN_HZ}–
            {SPECTROGRAM_MAX_HZ} Hz，ERB
            感知频率刻度）；颜色由深可可到浅玫瑰表示能量由低到高，浅粉折线与圆点标记基频轨迹。
          </>
        )}
      </p>
    </div>
  );
}
