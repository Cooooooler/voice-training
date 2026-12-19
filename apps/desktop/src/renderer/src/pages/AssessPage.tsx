import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/PageHeader';
import { SketchLayer } from '@/components/ui/sketch';
import { Slider } from '@/components/ui/slider';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { submitAssessment, vtStore } from '@/lib/store';
import { AssessmentHistoryTable } from '@/pages/assess/AssessmentHistoryTable';
import { AssessRecorder } from '@/pages/assess/AssessRecorder';
import { useSelector } from '@tanstack/react-store';
import { BASELINE_SCRIPT, DIMS } from '@vt/core';
import type { Assessment, ScoreKey, Scores } from '@vt/shared';
import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

const GOALS = [
  '日常对话',
  '工作/会议',
  '客服电话',
  '公共场所',
  '线上出镜',
  '完全过渡',
];

const DEFAULTS: Record<ScoreKey, number> = {
  size: 50,
  pitch: 50,
  melody: 50,
  artic: 50,
  comfort: 60,
};

function initialSelf(scores: Scores | null): Record<ScoreKey, number> {
  const out = { ...DEFAULTS };
  if (!scores) return out;
  DIMS.forEach((d) => {
    const v = scores[d.key];
    if (typeof v === 'number') out[d.key] = v;
  });
  return out;
}

function historyRows(assessments: Assessment[]): Assessment[] {
  return assessments.slice().reverse();
}

export default function AssessPage(): ReactNode {
  // 本页要读 scores / profile / plan / assessments 四张切片，且 assessments 还要 reverse() 出新数组，
  // 逐片选择器每次都会返回新引用导致无限重渲染，所以整体订阅。
  const state = useSelector(vtStore);

  const [self, setSelf] = useState<Record<ScoreKey, number>>(() =>
    initialSelf(state.scores),
  );
  const [f0, setF0] = useState<number | null>(null);
  const [goals, setGoals] = useState<string[]>(() =>
    state.profile.goals?.length ? state.profile.goals.slice() : ['日常对话'],
  );
  const [note, setNote] = useState('');
  // 已存入录音库的当前片段；为 null 时不能提交（评估必须绑定音频）
  const [recording, setRecording] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  // 提交需要两件事：录音已入库，并且这段录音测到了有效音高
  const pitchMissing = f0 === null;
  const canSubmit = recording !== null && !pitchMissing;
  let blockedReason: string | null = null;
  if (!recording) {
    blockedReason =
      '还不能提交：请先录音，并点录音条里的「保存到录音库」按钮；评估必须绑定音频。';
  } else if (pitchMissing) {
    blockedReason =
      '还不能提交：这段录音没测到有效音高（需 60–400 Hz）。请重新录一段、正常说话，测出音高后再提交。';
  }

  const hint = state.plan
    ? '这是第 ' +
      (state.assessments.length + 1) +
      ' 次评估。提交后，今天及以后的练习会按新分数重排，已打卡的历史不动。'
    : '第一次进来先做基线：录一段固定文本 → 填 5 个自评 → 生成 12 周路线。';

  const history = historyRows(state.assessments);

  const submit = (): void => {
    if (!recording) {
      toast.warning('请先录音并保存到录音库，再提交评估');
      return;
    }
    if (f0 === null) {
      toast.warning('没测到有效音高，不能提交评估，请重新录音');
      return;
    }
    const res = submitAssessment({
      self,
      f0: typeof f0 === 'number' && f0 > 0 ? f0 : null,
      goals,
      note,
      recording,
    });
    if (res.first) {
      toast.success(
        '路线已生成：12 周，共 ' +
          (state.plan ? state.plan.weeks.length : 12) * 5 +
          ' 个训练日',
      );
    } else {
      toast.success('已按新分数重排今天及以后的练习');
    }
    setSelf({ ...DEFAULTS });
    setF0(null);
    setNote('');
    // 本次片段已绑定到刚提交的评估；清掉待录音区，下一次评估重新录
    setRecording(null);
    setResetKey((k) => k + 1);
  };

  return (
    <div>
      <PageHeader
        title="基线 / 复评"
        subTitle={
          state.plan
            ? '第 ' + (state.assessments.length + 1) + ' 次评估'
            : '首次基线'
        }
      />
      <SpringStagger className="flex flex-col gap-4">
        <Alert>
          <AlertDescription className="text-[calc(13px*var(--vt-font-scale,1))] text-foreground">
            {hint}
          </AlertDescription>
        </Alert>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]">
          <Card>
            <CardHeader>
              <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
                基线录音与自评
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-5">
                <AssessRecorder
                  key={resetKey}
                  onF0={(hz) => setF0(hz)}
                  onRecordingChange={setRecording}
                />
                <Collapsible className="vt-sketch-host vt-sketch-ink-border relative rounded-lg border-0">
                  <SketchLayer
                    shape="rect"
                    radius={8}
                    roughness={0.95}
                    inset={1.25}
                  />
                  <CollapsibleTrigger asChild>
                    <Button
                      variant="ghost"
                      className="group h-auto w-full justify-between gap-2 rounded-lg px-3 py-2 text-left text-[calc(13px*var(--vt-font-scale,1))] font-medium text-foreground"
                    >
                      {BASELINE_SCRIPT.title}
                      <ChevronDown
                        data-icon="inline-end"
                        className="size-4 text-muted-foreground transition-transform duration-(--vt-dur-state) ease-out group-data-[state=open]:rotate-180"
                        aria-hidden="true"
                      />
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="vt-sketch-host vt-sketch-ink-border relative border-0 px-3 py-2">
                    <SketchLayer
                      shape="line"
                      at={0}
                      inset={2}
                      roughness={0.8}
                    />
                    {BASELINE_SCRIPT.lines.map((line) => (
                      <p
                        key={line}
                        className="m-0 my-1 text-[calc(13px*var(--vt-font-scale,1))] leading-[1.7] text-muted-foreground"
                      >
                        {line}
                      </p>
                    ))}
                  </CollapsibleContent>
                </Collapsible>

                <div className="flex flex-col gap-3">
                  <p className="m-0 mb-1 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                    自评（0 最差 / 100 最好，凭第一次听自己录音的直觉填）
                  </p>
                  {DIMS.map((d) => {
                    const labelId = 'dim-label-' + d.key;
                    return (
                      <fieldset
                        key={d.key}
                        aria-labelledby={labelId}
                        className="m-0 flex min-w-0 items-center gap-[10px] border-0 p-0"
                      >
                        <Label
                          id={labelId}
                          className="w-[76px] flex-none text-[calc(13px*var(--vt-font-scale,1))] font-normal text-foreground"
                        >
                          {d.label}
                        </Label>
                        <div className="min-w-0 flex-1">
                          <Slider
                            min={0}
                            max={100}
                            step={5}
                            value={[self[d.key]]}
                            aria-label={d.label}
                            onValueChange={(v) =>
                              setSelf((prev) => ({
                                ...prev,
                                [d.key]: v[0] ?? prev[d.key],
                              }))
                            }
                          />
                        </div>
                        <span className="vt-num w-8 flex-none text-right text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                          {self[d.key]}
                        </span>
                      </fieldset>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-4">
            <Card className="flex-1">
              <CardHeader>
                <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
                  音高与使用场景
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                      习惯说话音高（Hz，自动取刚录下的音频的实时音高中位数；测不到时为
                      0，不能提交）
                    </span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          className="vt-num inline-flex w-fit cursor-help items-center rounded-md border-0 bg-transparent px-2 py-1 text-[calc(18px*var(--vt-font-scale,1))] font-semibold text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                          {(f0 ?? 0) + ' Hz'}
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-[320px]">
                        {
                          '保存录音后自动回填：取刚录下的音频在录音期间实时音高的中位数，仅 60–400 Hz 视为有效，测不到时显示 0 Hz 且不能提交。有效时测量分按 (F0−100)/(250−100)×100 折算并夹在 0–100，音高维度 = 45% 测量分 + 55% 自评。'
                        }
                      </TooltipContent>
                    </Tooltip>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                      主要使用场景（多选，影响迁移练习的排期）
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-2">
                      {GOALS.map((g) => (
                        <div key={g} className="flex items-center gap-2">
                          <Checkbox
                            id={'goal-' + g}
                            checked={goals.includes(g)}
                            onCheckedChange={(checked) => {
                              setGoals((prev) => {
                                const next = checked
                                  ? [...prev, g]
                                  : prev.filter((x) => x !== g);
                                return GOALS.filter((x) => next.includes(x));
                              });
                            }}
                          />
                          <Label
                            htmlFor={'goal-' + g}
                            className="text-[calc(13px*var(--vt-font-scale,1))] font-normal text-foreground"
                          >
                            {g}
                          </Label>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor="assess-note"
                      className="text-[calc(12px*var(--vt-font-scale,1))] font-normal text-muted-foreground"
                    >
                      备注
                    </Label>
                    <Textarea
                      id="assess-note"
                      rows={3}
                      className="text-[calc(13px*var(--vt-font-scale,1))]"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          {/* 禁用按钮不派发指针事件：用可聚焦的包裹层承载悬停/聚焦提示 */}
                          <span
                            className="inline-flex rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                            tabIndex={canSubmit ? -1 : 0}
                          >
                            <Button onClick={submit} disabled={!canSubmit}>
                              提交并重排路线
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-[320px]">
                          {blockedReason ??
                            '提交后今天及以后的练习会按新分数重排'}
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    {canSubmit ? (
                      <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                        本次录音已绑定：{recording}
                      </p>
                    ) : null}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
              复评历史
            </CardTitle>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <Empty className="border-0 p-0 md:p-0">
                <EmptyHeader>
                  <EmptyDescription className="text-[calc(13px*var(--vt-font-scale,1))]">
                    还没有评估记录。
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <AssessmentHistoryTable history={history} />
            )}
          </CardContent>
        </Card>
      </SpringStagger>
    </div>
  );
}
