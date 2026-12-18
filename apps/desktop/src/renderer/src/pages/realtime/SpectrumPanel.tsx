import {
  SPECTRUM_MAX_DB,
  SPECTRUM_MIN_DB,
  downsampleSpectrum,
  normalizeDb,
} from '@/lib/realtime-analysis';
import { FONT_MONO } from '@/theme';
import { Typography, theme } from 'antd';
import { useMemo, type ReactNode } from 'react';

const SPECTRUM_TICKS = ['0 Hz', '2 kHz', '4 kHz', '6 kHz', '8 kHz'] as const;
const SPECTRUM_WIDTH = 600;
const SPECTRUM_HEIGHT = 200;
const SPECTRUM_GRID = [0, 0.25, 0.5, 0.75, 1] as const;

export function SpectrumPanel({
  spectrumDb,
  sampleRate,
  fftSize,
}: Readonly<{
  spectrumDb: readonly number[];
  sampleRate: number;
  fftSize: number;
}>): ReactNode {
  const { token } = theme.useToken();
  const points = useMemo(
    () => downsampleSpectrum(spectrumDb, sampleRate, fftSize),
    [spectrumDb, sampleRate, fftSize],
  );
  if (points.length === 0) {
    return <Typography.Text type="secondary">等待音频输入…</Typography.Text>;
  }
  const stepX = SPECTRUM_WIDTH / Math.max(1, points.length - 1);
  const coords = points.map((db, index) => {
    const x = index * stepX;
    const y =
      SPECTRUM_HEIGHT -
      normalizeDb(db, SPECTRUM_MIN_DB, SPECTRUM_MAX_DB) * SPECTRUM_HEIGHT;
    return x.toFixed(1) + ' ' + y.toFixed(1);
  });
  const line = 'M' + coords.join(' L');
  const area =
    line +
    ' L' +
    SPECTRUM_WIDTH +
    ' ' +
    SPECTRUM_HEIGHT +
    ' L0 ' +
    SPECTRUM_HEIGHT +
    ' Z';
  const viewBox = '0 0 ' + SPECTRUM_WIDTH + ' ' + SPECTRUM_HEIGHT;
  return (
    <div className="flex flex-col gap-2">
      <svg
        viewBox={viewBox}
        role="img"
        aria-label="实时频谱图"
        className="w-full"
        style={{ height: 220, display: 'block' }}
      >
        {SPECTRUM_GRID.map((ratio) => (
          <line
            key={ratio}
            x1={0}
            x2={SPECTRUM_WIDTH}
            y1={ratio * SPECTRUM_HEIGHT}
            y2={ratio * SPECTRUM_HEIGHT}
            stroke={token.colorBorderSecondary}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path d={area} fill={token.colorPrimary} fillOpacity={0.14} />
        <path
          d={line}
          fill="none"
          stroke={token.colorPrimary}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="flex justify-between">
        {SPECTRUM_TICKS.map((tick) => (
          <Typography.Text
            key={tick}
            type="secondary"
            style={{ fontFamily: FONT_MONO, fontSize: token.fontSizeSM }}
          >
            {tick}
          </Typography.Text>
        ))}
      </div>
      <Typography.Text type="secondary">
        当前帧频谱 · 0–8 kHz（dB）
      </Typography.Text>
    </div>
  );
}
