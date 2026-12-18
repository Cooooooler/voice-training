import { useRealtimeAudio } from '@/hooks/useRealtimeAudio';
import {
  SPECTROGRAM_ROWS,
  SPECTRUM_MAX_DB,
  SPECTRUM_MIN_DB,
  downsampleSpectrum,
  harmonicPercent,
  normalizeDb,
  pitchPercent,
  volumePercent,
} from '@/lib/realtime-analysis';
import { HEAT, catColor, useTheme } from '@/theme';
import { AudioOutlined, PauseCircleOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { Alert, Button, Card, Tabs, Typography, theme } from 'antd';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';

const MONO = 'ui-monospace, SFMono-Regular, Consolas, monospace';
const HARMONIC_LABELS = ['H1', 'H2', 'H3', 'H4', 'H5'] as const;
const HARMONIC_CATS = ['size', 'pitch', 'carry', 'relax', 'artic'] as const;
const PITCH_TICKS = [100, 165, 220] as const;
const SPECTRUM_TICKS = ['0 Hz', '2 kHz', '4 kHz', '6 kHz', '8 kHz'] as const;
const SPECTRUM_WIDTH = 600;
const SPECTRUM_HEIGHT = 200;
const SPECTROGRAM_WIDTH = 900;
const SPECTROGRAM_HEIGHT = 260;
const SPECTRUM_GRID = [0, 0.25, 0.5, 0.75, 1] as const;

interface MetricCardProps {
  readonly label: string;
  readonly value: string;
  readonly hint: string;
}

function MetricCard({ label, value, hint }: MetricCardProps): ReactNode {
  const { token } = theme.useToken();
  return (
    <div
      style={{
        background: token.colorFillQuaternary,
        borderRadius: token.borderRadiusLG,
        padding: token.paddingSM,
      }}
    >
      <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
        {label}
      </Typography.Text>
      <div
        style={{
          fontFamily: MONO,
          fontSize: token.fontSizeHeading4,
          fontWeight: 600,
        }}
      >
        {value}
      </div>
      <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
        {hint}
      </Typography.Text>
    </div>
  );
}

function PitchPanel({ hz }: Readonly<{ hz: number | null }>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const heat = HEAT[mode];
  const pct = pitchPercent(hz);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Typography.Text type="secondary">当前基频</Typography.Text>
        <Typography.Text
          strong
          style={{ fontFamily: MONO, fontSize: token.fontSizeHeading2 }}
        >
          {hz === null ? '—' : Math.round(hz) + ' Hz'}
        </Typography.Text>
      </div>
      <div>
        <div
          className="h-[12px] overflow-hidden"
          style={{ background: heat.track, borderRadius: 6 }}
        >
          <div
            style={{
              width: pct + '%',
              height: '100%',
              background: heat.full,
              borderRadius: 6,
              transition: 'width 120ms linear',
            }}
          />
        </div>
        <div className="relative mt-1 h-5">
          {PITCH_TICKS.map((tick) => (
            <Typography.Text
              key={tick}
              type="secondary"
              style={{
                position: 'absolute',
                left: pitchPercent(tick) + '%',
                transform: 'translateX(-50%)',
                fontSize: token.fontSizeSM,
                fontFamily: MONO,
              }}
            >
              {tick}
            </Typography.Text>
          ))}
        </div>
      </div>
      <Typography.Text type="secondary">
        实时跟踪麦克风基频；持续浊音时读数更稳定。正常说话通常在 100–250 Hz
        之间跳动。
      </Typography.Text>
    </div>
  );
}

function HarmonicsPanel({
  values,
}: Readonly<{ values: readonly (number | null)[] }>): ReactNode {
  const { resolvedTheme: mode } = useTheme();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex h-[220px] items-end justify-around gap-4">
        {HARMONIC_LABELS.map((label, index) => {
          const db = values[index] ?? null;
          const pct = harmonicPercent(db);
          return (
            <div
              key={label}
              className="flex flex-1 flex-col items-center gap-2"
            >
              <Typography.Text
                strong
                style={{ fontFamily: MONO, fontSize: 13 }}
              >
                {db === null ? '—' : db.toFixed(1) + ' dB'}
              </Typography.Text>
              <div
                className="flex h-[150px] w-full max-w-[64px] items-end overflow-hidden"
                style={{ borderRadius: 8 }}
              >
                <div
                  style={{
                    width: '100%',
                    height: pct + '%',
                    background: catColor(HARMONIC_CATS[index], mode),
                  }}
                />
              </div>
              <Typography.Text
                type="secondary"
                style={{ fontFamily: MONO, fontSize: 12 }}
              >
                {label}
              </Typography.Text>
            </div>
          );
        })}
      </div>
      <Typography.Text type="secondary">
        H1–H5 为当前基频对应的高次谐波电平；仅供训练对比，不构成医学诊断。
      </Typography.Text>
    </div>
  );
}

function VolumePanel({
  rmsDb,
  peakDb,
}: Readonly<{ rmsDb: number | null; peakDb: number | null }>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const heat = HEAT[mode];
  const pct = volumePercent(rmsDb);
  const peakPct = volumePercent(peakDb);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <MetricCard
          label="RMS 音量"
          value={rmsDb === null ? '—' : rmsDb.toFixed(1) + ' dBFS'}
          hint="当前帧均方根电平"
        />
        <MetricCard
          label="峰值"
          value={peakDb === null ? '—' : peakDb.toFixed(1) + ' dBFS'}
          hint="当前帧最大瞬时电平"
        />
      </div>
      <div>
        <div
          className="relative h-[12px] overflow-hidden"
          style={{ background: heat.track, borderRadius: 6 }}
        >
          <div
            style={{
              width: pct + '%',
              height: '100%',
              background: heat.full,
              borderRadius: 6,
              transition: 'width 120ms linear',
            }}
          />
          {peakDb === null ? null : (
            <div
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 'calc(' + peakPct + '% - 1px)',
                width: 2,
                background: token.colorTextSecondary,
              }}
            />
          )}
        </div>
        <div className="mt-1 flex justify-between">
          {['-60', '-30', '0 dBFS'].map((tick) => (
            <Typography.Text
              key={tick}
              type="secondary"
              style={{ fontFamily: MONO, fontSize: 12 }}
            >
              {tick}
            </Typography.Text>
          ))}
        </div>
      </div>
      <Typography.Text type="secondary">
        数值越接近 0 dBFS 越响；长期大声发声可能伤嗓，请保持舒适音量。
      </Typography.Text>
    </div>
  );
}

function SpectrumPanel({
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
            style={{ fontFamily: MONO, fontSize: token.fontSizeSM }}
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

function SpectrogramPanel({
  history,
}: Readonly<{ history: readonly (readonly number[])[] }>): ReactNode {
  const { token } = theme.useToken();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    const first = history[0];
    const cols = first?.length ?? 0;
    if (cols === 0) return;
    const rowHeight = height / SPECTROGRAM_ROWS;
    const colWidth = width / cols;
    ctx.fillStyle = token.colorPrimary;
    for (let r = 0; r < history.length; r++) {
      const row = history[r];
      const y = height - (history.length - r) * rowHeight;
      for (let c = 0; c < row.length; c++) {
        const value = row[c];
        if (value <= 0.02) continue;
        ctx.globalAlpha = Math.min(1, 0.12 + value * 0.88);
        ctx.fillRect(
          c * colWidth,
          y,
          Math.ceil(colWidth),
          Math.ceil(rowHeight),
        );
      }
    }
    ctx.globalAlpha = 1;
  }, [history, token.colorPrimary]);
  return (
    <div className="flex flex-col gap-2">
      {history.length === 0 ? (
        <Typography.Text type="secondary">等待音频输入…</Typography.Text>
      ) : (
        <figure aria-label="实时声谱图" style={{ margin: 0 }}>
          <canvas
            ref={canvasRef}
            width={SPECTROGRAM_WIDTH}
            height={SPECTROGRAM_HEIGHT}
            className="w-full"
            style={{
              height: 260,
              display: 'block',
              background: token.colorFillQuaternary,
              borderRadius: token.borderRadiusLG,
            }}
          />
        </figure>
      )}
      <Typography.Text type="secondary">
        滚动显示最近约 7 秒的频谱能量（0–8 kHz）。
      </Typography.Text>
    </div>
  );
}

export default function RealtimePage(): ReactNode {
  const audio = useRealtimeAudio();
  const onToggle = (): void => {
    if (audio.running) audio.stop();
    else void audio.start();
  };
  const items = [
    {
      key: 'pitch',
      label: '音高',
      children: <PitchPanel hz={audio.hz} />,
    },
    {
      key: 'harmonics',
      label: '谐波',
      children: <HarmonicsPanel values={audio.harmonicsDb} />,
    },
    {
      key: 'volume',
      label: '音量',
      children: <VolumePanel rmsDb={audio.rmsDb} peakDb={audio.peakDb} />,
    },
    {
      key: 'spectrum',
      label: '频谱',
      children: (
        <SpectrumPanel
          spectrumDb={audio.spectrumDb}
          sampleRate={audio.sampleRate}
          fftSize={audio.fftSize}
        />
      ),
    },
    {
      key: 'spectrogram',
      label: '声谱图',
      children: <SpectrogramPanel history={audio.history} />,
    },
  ];
  return (
    <PageContainer
      title="实时"
      subTitle="本地麦克风 · 实时声音监测"
      extra={
        <Button
          type={audio.running ? 'default' : 'primary'}
          danger={audio.running}
          icon={audio.running ? <PauseCircleOutlined /> : <AudioOutlined />}
          onClick={onToggle}
          aria-label={audio.running ? '停止监听' : '开始监听'}
        >
          {audio.running ? '停止监听' : '开始监听'}
        </Button>
      }
    >
      <div className="flex flex-col gap-[14px]">
        {audio.error ? (
          <Alert
            type="error"
            showIcon
            title="麦克风不可用"
            description={audio.error}
          />
        ) : null}
        <Card>
          <Tabs items={items} />
        </Card>
        <Typography.Text type="secondary">
          所有分析都在本机实时完成，不上传任何音频。
        </Typography.Text>
      </div>
    </PageContainer>
  );
}
