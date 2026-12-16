import { analyzeRecording } from '@/lib/audio-analysis';
import type { VoiceAnalysisResult } from '@vt/core';
import { Alert, Drawer, Spin, theme, Typography } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
import { HarmonicsReport } from './HarmonicsReport';
import { SpectrogramView } from './SpectrogramView';

const MONO = 'ui-monospace, SFMono-Regular, Consolas, monospace';

export interface AudioAnalysisDrawerProps {
  readonly open: boolean;
  readonly rel: string | null;
  readonly sourceUrl: string | null;
  readonly onClose: () => void;
}

type SettledState =
  | { rel: string; status: 'ready'; result: VoiceAnalysisResult }
  | { rel: string; status: 'error'; error: string };

function MetricCard({
  label,
  value,
  hint,
}: Readonly<{
  label: string;
  value: string;
  hint: string;
}>): ReactNode {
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
          fontSize: token.fontSizeHeading5,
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

function SpectrumChart({
  series,
}: Readonly<{
  series: VoiceAnalysisResult['spectrum'];
}>): ReactNode {
  const { token } = theme.useToken();
  if (series.freqsHz.length === 0) {
    return (
      <Typography.Text type="secondary">
        没有可用的频谱数据（需要浊音片段）。
      </Typography.Text>
    );
  }
  const width = 600;
  const height = 140;
  const values = series.magnitudeDb;
  const max = Math.max(...values);
  const min = max - 80;
  const span = max - min || 1;
  const path = values
    .map((db, index) => {
      const x = (index / Math.max(values.length - 1, 1)) * width;
      const clamped = Math.min(max, Math.max(min, db));
      const y = height - ((clamped - min) / span) * height;
      return (index === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1);
    })
    .join(' ');
  const lastHz = series.freqsHz[series.freqsHz.length - 1];
  return (
    <div className="flex flex-col gap-1">
      <svg
        viewBox={'0 0 ' + width + ' ' + height}
        className="w-full"
        role="img"
        aria-label="平均频谱图"
      >
        <path
          d={path}
          fill="none"
          stroke={token.colorPrimary}
          strokeWidth={1.5}
        />
      </svg>
      <Typography.Text type="secondary">
        浊音帧平均幅度谱 · 0–{Math.round(lastHz)} Hz
      </Typography.Text>
    </div>
  );
}

function AnalysisReport({
  result,
  sourceUrl,
}: Readonly<{
  result: VoiceAnalysisResult;
  sourceUrl: string | null;
}>): ReactNode {
  const { pitch, volume, spectralShape, spectrum } = result;
  const pitchHint = pitch
    ? 'P10 ' +
      Math.round(pitch.p10) +
      ' Hz · P90 ' +
      Math.round(pitch.p90) +
      ' Hz · ' +
      pitch.count +
      ' 帧'
    : '未检测到稳定浊音';
  const volumeHint = volume
    ? 'P10 ' +
      volume.rmsDbP10.toFixed(1) +
      ' · P90 ' +
      volume.rmsDbP90.toFixed(1) +
      ' · 峰值 ' +
      volume.peakDb.toFixed(1) +
      ' dBFS'
    : '没有可用电平';
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <Typography.Title level={5} style={{ margin: 0 }}>
          谐波
        </Typography.Title>
        <HarmonicsReport summary={result.harmonics} />
      </section>

      <section className="flex flex-col gap-2">
        <Typography.Title level={5} style={{ margin: 0 }}>
          音高 · 音量 · 频谱
        </Typography.Title>
        <div className="grid grid-cols-2 gap-3">
          <MetricCard
            label="音高中位数"
            value={pitch ? Math.round(pitch.median) + ' Hz' : '—'}
            hint={pitchHint}
          />
          <MetricCard
            label="音量（RMS 中位）"
            value={volume ? volume.rmsDbMedian.toFixed(1) + ' dBFS' : '—'}
            hint={volumeHint}
          />
          <MetricCard
            label="谱质心"
            value={
              spectralShape.centroidHz === null
                ? '—'
                : Math.round(spectralShape.centroidHz) + ' Hz'
            }
            hint="浊音帧谱能量的重心"
          />
          <MetricCard
            label="谱滚降 / 平坦度"
            value={
              spectralShape.rolloffHz === null
                ? '—'
                : Math.round(spectralShape.rolloffHz) + ' Hz'
            }
            hint={
              spectralShape.flatness === null
                ? '—'
                : '平坦度 ' + spectralShape.flatness.toFixed(4)
            }
          />
        </div>
        <SpectrumChart series={spectrum} />
      </section>

      <section className="flex flex-col gap-2">
        <Typography.Title level={5} style={{ margin: 0 }}>
          声谱图
        </Typography.Title>
        <SpectrogramView url={sourceUrl} />
      </section>

      <Typography.Text type="secondary">
        谐波与象限为启发式参考指标，仅供训练对比，不构成医学诊断。分析由
        essentia.js 在本机完成。
      </Typography.Text>
    </div>
  );
}

export function AudioAnalysisDrawer({
  open,
  rel,
  sourceUrl,
  onClose,
}: Readonly<AudioAnalysisDrawerProps>): ReactNode {
  const [settled, setSettled] = useState<SettledState | null>(null);

  useEffect(() => {
    if (!open || rel === null) return;
    let cancelled = false;
    analyzeRecording(rel).then(
      (result) => {
        if (!cancelled) setSettled({ rel, status: 'ready', result });
      },
      (error: unknown) => {
        if (!cancelled) {
          setSettled({
            rel,
            status: 'error',
            error: error instanceof Error ? error.message : String(error),
          });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, rel]);

  const current = settled !== null && settled.rel === rel ? settled : null;

  let content: ReactNode;
  if (current === null) {
    content = (
      <div className="flex flex-col items-center gap-3 py-10">
        <Spin />
        <Typography.Text type="secondary">正在分析录音…</Typography.Text>
      </div>
    );
  } else if (current.status === 'error') {
    content = (
      <Alert
        type="error"
        title="分析失败"
        description={current.error}
        showIcon
      />
    );
  } else {
    content = <AnalysisReport result={current.result} sourceUrl={sourceUrl} />;
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={rel ? '声音分析 · ' + rel : '声音分析'}
      size={760}
    >
      {content}
    </Drawer>
  );
}
