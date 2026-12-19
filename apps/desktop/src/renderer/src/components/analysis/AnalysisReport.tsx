import { HarmonicsReport } from '@/components/HarmonicsReport';
import { SpectrogramView } from '@/components/SpectrogramView';
import { SpectrumChart } from '@/components/analysis/SpectrumChart';
import { Metric } from '@/components/ui/Metric';
import { Section } from '@/components/ui/Section';
import type { VoiceAnalysisResult } from '@vt/core';
import type { ReactNode } from 'react';

export interface AnalysisReportProps {
  readonly result: VoiceAnalysisResult;
  readonly sourceUrl: string | null;
}

export function AnalysisReport({
  result,
  sourceUrl,
}: Readonly<AnalysisReportProps>): ReactNode {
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
      <Section.Root>
        <Section.Title level={5}>谐波</Section.Title>
        <Section.Content>
          <HarmonicsReport summary={result.harmonics} />
        </Section.Content>
      </Section.Root>

      <Section.Root>
        <Section.Title level={5}>音高 · 音量 · 频谱</Section.Title>
        <Section.Content>
          <div className="grid grid-cols-2 gap-3">
            <Metric.Root>
              <Metric.Label>音高中位数</Metric.Label>
              <Metric.Value>
                {pitch ? Math.round(pitch.median) + ' Hz' : '—'}
              </Metric.Value>
              <Metric.Hint>{pitchHint}</Metric.Hint>
            </Metric.Root>
            <Metric.Root>
              <Metric.Label>音量（RMS 中位）</Metric.Label>
              <Metric.Value>
                {volume ? volume.rmsDbMedian.toFixed(1) + ' dBFS' : '—'}
              </Metric.Value>
              <Metric.Hint>{volumeHint}</Metric.Hint>
            </Metric.Root>
            <Metric.Root>
              <Metric.Label>谱质心</Metric.Label>
              <Metric.Value>
                {spectralShape.centroidHz === null
                  ? '—'
                  : Math.round(spectralShape.centroidHz) + ' Hz'}
              </Metric.Value>
              <Metric.Hint>浊音帧谱能量的重心</Metric.Hint>
            </Metric.Root>
            <Metric.Root>
              <Metric.Label>谱滚降 / 平坦度</Metric.Label>
              <Metric.Value>
                {spectralShape.rolloffHz === null
                  ? '—'
                  : Math.round(spectralShape.rolloffHz) + ' Hz'}
              </Metric.Value>
              <Metric.Hint>
                {spectralShape.flatness === null
                  ? '—'
                  : '平坦度 ' + spectralShape.flatness.toFixed(4)}
              </Metric.Hint>
            </Metric.Root>
          </div>
          <SpectrumChart series={spectrum} />
        </Section.Content>
      </Section.Root>

      <Section.Root>
        <Section.Title level={5}>声谱图</Section.Title>
        <Section.Content>
          <SpectrogramView url={sourceUrl} />
        </Section.Content>
      </Section.Root>

      <p className="text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
        谐波与象限为启发式参考指标，仅供训练对比，不构成医学诊断。分析由
        essentia.js 在本机完成。
      </p>
    </div>
  );
}
