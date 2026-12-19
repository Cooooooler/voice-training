import { FemininityPanel } from '@/components/analysis/FemininityPanel';
import {
  buildOfflineHistory,
  durationLabel,
  voicedShareLabel,
} from '@/components/analysis/offline-history';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  PITCH_CHART_MAX_HZ,
  PITCH_CHART_MIN_HZ,
  SPECTROGRAM_MAX_HZ,
  SPECTROGRAM_MIN_HZ,
  VOLUME_CHART_MAX_DB,
  VOLUME_CHART_MIN_DB,
  VOLUME_DISPLAY_OFFSET_DB,
} from '@/lib/realtime-analysis';
import { HarmonicsPanel } from '@/pages/realtime/HarmonicsPanel';
import { PitchPanel } from '@/pages/realtime/PitchPanel';
import { SpectrogramPanel } from '@/pages/realtime/SpectrogramPanel';
import { VolumePanel } from '@/pages/realtime/VolumePanel';
import type { FemininityAnalysisResult, VoiceAnalysisResult } from '@vt/core';
import { useMemo, type ReactNode } from 'react';

export type FemininityReportState =
  | { status: 'ready'; result: FemininityAnalysisResult }
  | { status: 'error'; error: string };

export interface AnalysisReportProps {
  readonly result: VoiceAnalysisResult;
  /** 本地 AI 女性化分析；未提供或失败时在页签里显示原因 */
  readonly femininity?: FemininityReportState | null;
}

const PITCH_EMPTY_NOTE =
  '没有检测到稳定浊音（需要持续发声的片段），音高面板暂无轨迹。';
const PITCH_EMPTY_DESCRIPTION = '整段录音没有检测到稳定浊音。';
const HARMONICS_EMPTY_NOTE = '没有检测到稳定浊音，无法估计 H1–H5 谐波结构。';
const HARMONICS_NOTE =
  '整段录音的 H1–H5 各阶电平、H1-H2、H1-H5、频谱倾斜与低频/高频平衡均取浊音帧中位数；象限与摘要为启发式参考，仅供训练对比，不构成医学诊断。';
const VOLUME_EMPTY_DESCRIPTION = '整段录音没有可用电平。';

export function AnalysisReport({
  result,
  femininity = null,
}: Readonly<AnalysisReportProps>): ReactNode {
  const history = useMemo(() => buildOfflineHistory(result), [result]);
  const { pitch, harmonics, volume } = result;
  const duration = durationLabel(result.durationSec);
  const voicedShare = voicedShareLabel(
    result.frameCount,
    result.voicedFrameCount,
  );
  const hasPitch = pitch !== null && pitch.count > 0;

  const pitchDescription = pitch
    ? '整段录音的音高中位数 ' +
      Math.round(pitch.median) +
      ' Hz，P10 ' +
      Math.round(pitch.p10) +
      ' Hz，P90 ' +
      Math.round(pitch.p90) +
      ' Hz，共 ' +
      pitch.count +
      ' 个浊音帧。'
    : PITCH_EMPTY_DESCRIPTION;
  const pitchCaption =
    '整段录音约 ' +
    duration +
    '的音高轨迹；色带为 ' +
    PITCH_CHART_MIN_HZ +
    '–' +
    PITCH_CHART_MAX_HZ +
    ' Hz 的常见音区参考，停顿处自动断开。';

  const volumeDescription = volume
    ? '整段录音的 RMS 音量中位数 ' +
      volume.rmsDbMedian.toFixed(1) +
      ' dBFS，P10 ' +
      volume.rmsDbP10.toFixed(1) +
      ' dBFS，P90 ' +
      volume.rmsDbP90.toFixed(1) +
      ' dBFS；峰值 ' +
      volume.peakDb.toFixed(1) +
      ' dBFS。'
    : VOLUME_EMPTY_DESCRIPTION;
  const volumeCaption =
    '整段录音约 ' +
    duration +
    '的 RMS 音量轨迹；纵轴为 ' +
    VOLUME_CHART_MIN_DB +
    '–' +
    VOLUME_CHART_MAX_DB +
    ' dB 的相对刻度（RMS dBFS + ' +
    VOLUME_DISPLAY_OFFSET_DB +
    '，非校准声压级）；数值越接近 0 dBFS 越响，请保持舒适音量。';

  const spectrogramDescription =
    '整段录音约 ' +
    duration +
    '的声谱图：纵轴为 ' +
    SPECTROGRAM_MIN_HZ +
    '–' +
    SPECTROGRAM_MAX_HZ +
    ' Hz 的 ERB 感知频率刻度，颜色由深可可到浅玫瑰表示能量由低到高；浅粉折线与圆点标记基频轨迹。';
  const spectrogramCaption =
    '整段录音约 ' +
    duration +
    '的声谱图与基频轨迹；逐帧数据按时间桶降采样为 ' +
    history.spectrogram.length +
    ' 行（每行 72 列，' +
    SPECTROGRAM_MIN_HZ +
    '–' +
    SPECTROGRAM_MAX_HZ +
    ' Hz，ERB 感知频率刻度）。';

  let femininityContent: ReactNode;
  if (femininity === null) {
    femininityContent = (
      <p className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
        未运行本地 AI 女性化分析。
      </p>
    );
  } else if (femininity.status === 'error') {
    femininityContent = (
      <output className="block text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
        女性化分析暂不可用：{femininity.error}
      </output>
    );
  } else {
    femininityContent = <FemininityPanel result={femininity.result} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
        <span>
          时长 <span className="vt-num text-foreground">{duration}</span>
        </span>
        <span>
          浊音帧占比{' '}
          <span className="vt-num text-foreground">{voicedShare}</span>
        </span>
        <span className="vt-num">
          {result.voicedFrameCount} / {result.frameCount} 帧
        </span>
      </div>

      <Tabs defaultValue="pitch">
        <TabsList>
          <TabsTrigger value="pitch">音高</TabsTrigger>
          <TabsTrigger value="harmonics">谐波</TabsTrigger>
          <TabsTrigger value="volume">音量</TabsTrigger>
          <TabsTrigger value="spectrogram">声谱图</TabsTrigger>
          <TabsTrigger value="femininity">女性化</TabsTrigger>
        </TabsList>

        <TabsContent value="pitch" className="[animation:none]">
          {hasPitch ? null : (
            <p className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
              {PITCH_EMPTY_NOTE}
            </p>
          )}
          <PitchPanel
            hz={pitch?.median ?? null}
            pitchHistory={history.pitch}
            hzLabel="音高中位数"
            description={pitchDescription}
            caption={pitchCaption}
          />
        </TabsContent>

        <TabsContent value="harmonics" className="[animation:none]">
          {harmonics === null ? (
            <p className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
              {HARMONICS_EMPTY_NOTE}
            </p>
          ) : null}
          <HarmonicsPanel summary={harmonics} note={HARMONICS_NOTE} />
        </TabsContent>

        <TabsContent value="volume" className="[animation:none]">
          <VolumePanel
            rmsDb={volume?.rmsDbMedian ?? null}
            peakDb={volume?.peakDb ?? null}
            volumeHistory={history.rms}
            rmsHint="整段录音的 RMS 中位数"
            peakHint="整段录音的峰值"
            description={volumeDescription}
            caption={volumeCaption}
          />
        </TabsContent>

        <TabsContent value="spectrogram" className="[animation:none]">
          <SpectrogramPanel
            history={history.spectrogram}
            pitchHistory={history.spectrogramPitch}
            description={spectrogramDescription}
            caption={spectrogramCaption}
          />
        </TabsContent>
        <TabsContent value="femininity" className="[animation:none]">
          {femininityContent}
        </TabsContent>
      </Tabs>

      <p className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
        以上均为启发式参考指标，仅供训练对比，不构成医学诊断。分析由 essentia.js
        在本机完成，不上传任何音频。
      </p>
    </div>
  );
}
