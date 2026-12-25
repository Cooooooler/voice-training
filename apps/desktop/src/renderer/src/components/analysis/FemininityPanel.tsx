import { FemininityWindowChart } from '@/components/analysis/FemininityWindowChart';
import { Metric } from '@/components/ui/Metric';
import { Section } from '@/components/ui/Section';
import { SketchLayer } from '@/components/ui/sketch';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { FemininityAnalysisResult } from '@vt/core/femininity';
import type { ReactNode } from 'react';

export interface FemininityPanelProps {
  readonly result: FemininityAnalysisResult;
}

const RULE_NOTES: Record<
  FemininityAnalysisResult['composite']['rule'],
  string
> = {
  continuous: '综合参考分由音色分、自然度与平均音高三项加权得出。',
  f0_unavailable: '没有检测到可靠的平均音高，综合参考分直接采用音色分。',
  pass_boost:
    '音高、音色分与自然度都较高，综合参考分按 Pass 规则上调；仍只是模型参考。',
  high_f0_stylized_cap:
    '音高已偏高，但自然度偏低，综合参考分被上限压住：可能听起来刻意或偏挤。',
  low_f0_natural_cap:
    '声音自然，但平均音高还在参考门槛以下，综合参考分被上限压住。',
  low_f0_stylized_cap:
    '平均音高与自然度都偏低（可能偏挤或刻意），综合参考分被上限压住。',
  high_f0_male_cap:
    '音高与自然度不低，但音色分仍偏低，综合参考分被上限压住：共鸣或语调还不够女性化。',
};

function formatScore(value: number): string {
  return value.toFixed(1);
}

function formatSeconds(value: number): string {
  return value.toFixed(2) + ' s';
}

/** 区块标题统一的手绘下划线装饰：与 PageHeader 的标题笔触同款 */
function UnderlinedTitle({
  children,
}: Readonly<{ children: ReactNode }>): ReactNode {
  return (
    <span className="vt-sketch-host vt-sketch-ink-accent inline-block pb-1">
      {children}
      <SketchLayer shape="line" at={1} inset={2} roughness={1.5} />
    </span>
  );
}

export function FemininityPanel({
  result,
}: Readonly<FemininityPanelProps>): ReactNode {
  const { vfp, naturalness, f0, composite, vad } = result;
  return (
    <Section.Root>
      <Section.Title>
        <UnderlinedTitle>女性化参考分</UnderlinedTitle>
      </Section.Title>
      <Section.Content>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Metric.Root className="vt-sketch-host vt-sketch-ink-border relative">
            <SketchLayer shape="rect" radius={8} roughness={1.1} inset={1.5} />
            <Metric.Label>综合参考分</Metric.Label>
            <Metric.Value>
              {formatScore(composite.finalScore)}
              <span className="text-muted-foreground"> / 100</span>
            </Metric.Value>
            <Metric.Hint>训练参考，非医学评估</Metric.Hint>
          </Metric.Root>
          <Metric.Root className="vt-sketch-host vt-sketch-ink-border relative">
            <SketchLayer shape="rect" radius={8} roughness={1.1} inset={1.5} />
            <Metric.Label>音色分（VFP）</Metric.Label>
            <Metric.Value>{formatScore(vfp.standardScore)}</Metric.Value>
            <Metric.Hint>{vfp.windowCount} 个语音窗</Metric.Hint>
          </Metric.Root>
          <Metric.Root className="vt-sketch-host vt-sketch-ink-border relative">
            <SketchLayer shape="rect" radius={8} roughness={1.1} inset={1.5} />
            <Metric.Label>自然度</Metric.Label>
            <Metric.Value>{formatScore(naturalness.score)}</Metric.Value>
            <Metric.Hint>越低越可能听起来偏挤或刻意</Metric.Hint>
          </Metric.Root>
          <Metric.Root className="vt-sketch-host vt-sketch-ink-border relative">
            <SketchLayer shape="rect" radius={8} roughness={1.1} inset={1.5} />
            <Metric.Label>平均音高（F0）</Metric.Label>
            <Metric.Value>
              {f0.meanHz === null ? '—' : Math.round(f0.meanHz) + ' Hz'}
            </Metric.Value>
            <Metric.Hint>专用音高模型，范围 75–600 Hz</Metric.Hint>
          </Metric.Root>
        </div>
        <p className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-foreground">
          {RULE_NOTES[composite.rule]}
        </p>
        {vfp.windows.length > 0 ? (
          <div>
            <Tooltip>
              <TooltipTrigger asChild>
                <h3 className="vt-display mb-2 w-fit cursor-help text-[calc(16px*var(--vt-font-scale,1))] font-semibold text-foreground">
                  <UnderlinedTitle>逐窗音色分</UnderlinedTitle>
                </h3>
              </TooltipTrigger>
              <TooltipContent side="top" className="max-w-[360px]">
                分析用语音时长{' '}
                <span className="vt-num">
                  {formatSeconds(vad.speechSeconds)}
                </span>
                {'，共 '}
                <span className="vt-num">{vfp.windowCount}</span>
                {' 个语音窗（每窗约 1.515 秒），检出 '}
                <span className="vt-num">{vad.segments.length}</span>{' '}
                段语音；平均音高只统计{' '}
                <span className="vt-num">{f0.voicedFrameCount}</span> 个浊音帧。
              </TooltipContent>
            </Tooltip>
            <FemininityWindowChart windows={vfp.windows} />
            <ol className="vt-vfp-window-list sr-only">
              {vfp.windows.map((window) => (
                <li key={window.startSec + '-' + window.endSec}>
                  <span className="vt-num">
                    {window.startSec.toFixed(2)}–{window.endSec.toFixed(2)} s
                  </span>
                  <span className="vt-num text-foreground">
                    {formatScore(window.score)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        <p className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
          以上由本地 AI 模型在本机推理，不上传音频；
          它评估的是声音听起来偏女性化的倾向，不代表性别认同，也不构成医学诊断。建议用同一段固定朗读文本比较变化。
        </p>
      </Section.Content>
    </Section.Root>
  );
}
