import { ChartTooltip, useChartHover } from '@/components/charts/ChartTooltip';
import { LiveG2Chart } from '@/components/charts/LiveG2Chart';
import {
  SPECTRUM_CHART_MAX_DB,
  SPECTRUM_CHART_MAX_HZ,
  SPECTRUM_DISPLAY_OFFSET_DB,
  buildSpectrumCurves,
  spectrumHzAtRatio,
  spectrumMarker,
} from '@/lib/realtime-analysis';
import {
  SPECTRUM_PLOT_INSETS,
  buildSpectrumSpec,
} from '@/pages/realtime/spectrum-spec';
import { useTheme } from '@/theme';
import { useId, useMemo, type ReactNode } from 'react';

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
  const { resolvedTheme: mode, tokens: token } = useTheme();
  const descriptionId = useId();
  const {
    hostRef,
    hover,
    onPointerMove,
    onPointerLeave,
    onPointerCancel,
    onMouseLeave,
  } = useChartHover(SPECTRUM_PLOT_INSETS);
  const curves = useMemo(
    () => buildSpectrumCurves(spectrumDb, spectrumPeakDb, sampleRate, fftSize),
    [spectrumDb, spectrumPeakDb, sampleRate, fftSize],
  );
  const spec = useMemo(
    () => buildSpectrumSpec(curves, hz, mode, token),
    [curves, hz, mode, token],
  );
  const marker = useMemo(
    () => spectrumMarker(curves.envelope, hz),
    [curves.envelope, hz],
  );
  const readout = useMemo(() => {
    if (hover === null || curves.current.length === 0) return null;
    const ratio = hover.ratioX;
    const env = curves.envelope;
    const envIdx = Math.round(ratio * Math.max(0, env.length - 1));
    const nearest = curves.current.reduce((best, point) =>
      Math.abs(point.x - ratio) < Math.abs(best.x - ratio) ? point : best,
    );
    return {
      freq: Math.round(spectrumHzAtRatio(ratio)),
      currentDb: Math.round(nearest.y * 100),
      envDb: Math.round((env[envIdx]?.y ?? 0) * 100),
    };
  }, [hover, curves]);
  const hasData = curves.current.length > 0;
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
  return (
    <div className="flex flex-col gap-2">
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
          ariaLabel="实时频谱图"
          role="img"
          aria-describedby={descriptionId}
          style={{ aspectRatio: '960 / 420' }}
        />
        <span id={descriptionId} className="sr-only">
          {desc}
        </span>
        {readout !== null && hover !== null ? (
          <ChartTooltip
            x={hover.x}
            y={hover.y}
            title="频谱"
            rows={[
              { label: '频率', value: readout.freq + ' Hz' },
              { label: '当前帧', value: readout.currentDb + ' dB' },
              { label: '峰值保持', value: readout.envDb + ' dB' },
            ]}
          />
        ) : null}
      </div>
      <p className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
        横轴为 0–{SPECTRUM_CHART_MAX_HZ / 1000} kHz 的 ERB 感知频率刻度，纵轴 0–
        {SPECTRUM_CHART_MAX_DB} dB 为相对刻度（幅度 dB +{' '}
        {SPECTRUM_DISPLAY_OFFSET_DB}
        ）。淡粉填充与雾紫曲线为峰值保持包络（缓慢衰减），深紫折线为当前帧频谱，玫红圆点标记当前检测到的基频。
      </p>
    </div>
  );
}
