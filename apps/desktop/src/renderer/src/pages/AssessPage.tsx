import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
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
import { cn } from '@/lib/cn';
import { submitAssessment, vtStore } from '@/lib/store';
import { AssessmentHistorySection } from '@/pages/assess/AssessmentHistorySection';
import { AssessRecorder, type AssessTake } from '@/pages/assess/AssessRecorder';
import { stamp } from '@/pages/record/helpers';
import { useSelector } from '@tanstack/react-store';
import { BASELINE_SCRIPT } from '@vt/core/baseline';
import {
  DIMS,
  deriveScores,
  findDay,
  recordingMeta,
} from '@vt/core/curriculum';
import {
  baselineAssessments,
  currentDay,
  dayDone,
  reviewAssessments,
  reviewedOn,
  roundFinished,
  todayISO,
} from '@vt/core/selectors';
import type { Assessment, ScoreKey, Scores, VTState } from '@vt/shared';
import { ChevronDown } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

const GOALS = [
  '日常对话',
  '工作/会议',
  '客服电话',
  '公共场所',
  '线上出镜',
  '完全过渡',
];

const PRACTICE_FIRST_HINT = '请先完成今天的全部练习，再回来录音、提交复评。';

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

function historyRows<T extends Assessment>(assessments: T[]): T[] {
  return assessments.slice().reverse();
}

interface AssessGate {
  formDisabled: boolean;
  /** 练习没完成、本轮已结束，或还没录音时，自评 / 场景 / 备注都不可操作 */
  fieldsDisabled: boolean;
  finishedBlocked: boolean;
  canSubmit: boolean;
  hint: string;
  blockedReason: string | null;
  scored: Record<ScoreKey, number>;
}

const PLAN_HINT =
  '提交后会自动保存本次录音并绑定评估，并按新分数生成下一天的练习';
const FIRST_HINT =
  '第一次进来先做基线：录一段固定文本 → 填 5 个自评 → 提交后自动保存录音，生成 100 天训练日路线。基线当天就进入第 1 天；完成当天练习并提交复评后，才记作完成一天并进入下一天。';

/** 提交按钮禁用时的原因（tooltip 文案）；可以提交时返回 null */
function blockedReasonOf(
  finishedBlocked: boolean,
  practicePending: boolean,
  dayReady: boolean,
  take: AssessTake | null,
  goals: string[],
): string | null {
  if (finishedBlocked) return '本轮已完成，可在今日页进入下一轮';
  if (practicePending) return PRACTICE_FIRST_HINT;
  if (!dayReady) return '先完成今天的全部练习，才能提交复评';
  if (take === null) {
    return '还不能提交：请先完成一段录音；提交后会自动保存并绑定这次评估。';
  }
  if (take.median === null) {
    return '还不能提交：这段录音没测到有效音高（需 60–400 Hz）。请重新录一段、正常说话，测出音高后再提交。';
  }
  if (goals.length === 0) {
    return '还不能提交：请至少选择一个主要使用场景（影响迁移练习的排期）。';
  }
  return null;
}

/** 复评表单的门禁与提示：今天练习没勾完（含已复评日被取消勾选）时整表禁用 */
function assessGate(
  state: VTState,
  today: string,
  f0: number | null,
  take: AssessTake | null,
  self: Record<ScoreKey, number>,
  goals: string[],
): AssessGate {
  const plan = state.plan;
  const submittedToday = plan !== null && reviewedOn(state, today);
  const pending = currentDay(state);
  const pendingDone =
    pending !== null &&
    !pending.locked &&
    pending.date <= today &&
    dayDone(state, pending);
  const finishedBlocked =
    plan !== null && !submittedToday && roundFinished(state);
  const todayDay = findDay(plan, today);
  const todayIncomplete =
    todayDay !== null && todayDay.locked && !dayDone(state, todayDay);
  const practicePending =
    plan !== null &&
    !roundFinished(state) &&
    (todayIncomplete ||
      (!submittedToday &&
        pending !== null &&
        !pending.locked &&
        pending.date <= today &&
        !dayDone(state, pending)));
  const dayReady = plan === null || submittedToday || pendingDone;
  const measuredPitch =
    f0 === null ? 0 : (deriveScores({}, { f0Median: f0 }).pitchMeasured ?? 0);
  const scored = { ...self, pitch: measuredPitch };
  const hasTake = take !== null && take.median !== null;
  // 表单先决条件：练习已完成、本轮未结束、并且已经录好一段有效录音
  const fieldsDisabled = practicePending || finishedBlocked || take === null;
  const canSubmit =
    hasTake &&
    goals.length > 0 &&
    !finishedBlocked &&
    dayReady &&
    !practicePending;
  const blockedReason = blockedReasonOf(
    finishedBlocked,
    practicePending,
    dayReady,
    take,
    goals,
  );
  let hint = plan ? PLAN_HINT : FIRST_HINT;
  if (practicePending) hint = PRACTICE_FIRST_HINT;
  return {
    formDisabled: practicePending,
    fieldsDisabled,
    finishedBlocked,
    canSubmit,
    hint,
    blockedReason,
    scored,
  };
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
  // 复评页待提交的录音片段；提交时才自动入库并绑定这次评估
  const [take, setTake] = useState<AssessTake | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [resetKey, setResetKey] = useState(0);
  // 录音按钮行与卡片标题同一行：portal 进 CardHeader 里的这个容器
  const [controlsEl, setControlsEl] = useState<HTMLDivElement | null>(null);
  const today = todayISO();
  const plan = state.plan;
  const gate = assessGate(state, today, f0, take, self, goals);
  const {
    formDisabled,
    fieldsDisabled,
    canSubmit,
    hint,
    blockedReason,
    scored,
  } = gate;
  const submittedToday = plan !== null && reviewedOn(state, today);

  const baselines = historyRows(baselineAssessments(state.assessments));
  const reviews = historyRows(reviewAssessments(state.assessments));

  const submit = async (): Promise<void> => {
    if (submittingRef.current || formDisabled) return;
    // 按钮禁用时不会走到这里；判空只为把片段与音高收窄成非空
    if (take === null || take.median === null || goals.length === 0) return;
    submittingRef.current = true;
    setSubmitting(true);
    let rel: string | null = null;
    try {
      const data = new Uint8Array(await take.blob.arrayBuffer());
      // 基线固定落到「基线录音/基线录音.webm」；复评按训练日编号归档（同日复评仍归档到当天）
      let saved;
      if (plan) {
        const dayIndex =
          (findDay(plan, today) ?? currentDay(state))?.dayIndex ?? 0;
        const { round, week, tag } = recordingMeta(plan, today, dayIndex);
        const name = tag + '-复评-' + stamp(new Date());
        saved = await window.vt.rec.save({ round, week, name, data });
      } else {
        saved = await window.vt.rec.saveBaseline({ data });
      }
      if (!saved.ok) {
        toast.error('录音保存失败：' + saved.error);
        return;
      }
      rel = saved.rel;
      const res = submitAssessment({
        self: scored,
        f0: take.median,
        goals,
        note,
        recording: rel,
      });
      if (res.first) {
        toast.success(
          '路线已生成：基线当天就进入第 1 天；完成当天练习并提交复评后，今天算完成第 1 天，明天进入第 2 天',
        );
      } else if (submittedToday) {
        toast.success('已覆盖当天复评记录，下一天的练习已按新分数重新生成');
      } else {
        toast.success('复评已提交，下一天的练习已按新分数生成');
      }
    } catch (e) {
      // 评估没写进去：丢弃刚写进暂存区的录音（两阶段写入，正式录音库不会出现孤儿）
      if (rel) await window.vt.rec.discard(rel).catch(() => undefined);
      toast.error(e instanceof Error ? e.message : String(e));
      return;
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
    setSelf({ ...DEFAULTS });
    setF0(null);
    setNote('');
    // 本次片段已随提交入库并绑定评估；清掉待录音区，下一次评估重新录
    setTake(null);
    setResetKey((k) => k + 1);
  };

  return (
    <div>
      <PageHeader
        title={plan === null ? '基线' : '复评'}
        subTitle={
          state.plan
            ? '第 ' + (state.assessments.length + 1) + ' 次评估'
            : '首次基线'
        }
      />
      <SpringStagger className="flex flex-col gap-4">
        <Alert variant={formDisabled ? 'destructive' : 'default'}>
          <AlertDescription
            className={cn(
              'text-[calc(13px*var(--vt-font-scale,1))]',
              formDisabled ? 'text-destructive' : 'text-foreground',
            )}
          >
            {hint}
          </AlertDescription>
        </Alert>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
                基线录音与自评
              </CardTitle>
              <div ref={setControlsEl} className="flex items-center" />
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-5">
                <AssessRecorder
                  key={resetKey}
                  onF0={(hz) => setF0(hz)}
                  onTakeChange={setTake}
                  controlsContainer={controlsEl}
                  disabled={formDisabled}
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
                    {
                      '自评（其余四项 0 最差 / 100 最好，凭第一次听自己录音的直觉填）；音高由录音自动测得，不能手调'
                    }
                  </p>
                  {DIMS.map((d) => {
                    const labelId = 'dim-label-' + d.key;
                    const readOnly = d.key === 'pitch';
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
                            value={[scored[d.key]]}
                            aria-label={d.label}
                            disabled={readOnly || fieldsDisabled}
                            {...(readOnly || fieldsDisabled
                              ? {}
                              : {
                                  onValueChange: (v: number[]) =>
                                    setSelf((prev) => ({
                                      ...prev,
                                      [d.key]: v[0] ?? prev[d.key],
                                    })),
                                })}
                          />
                        </div>
                        <span className="vt-num w-8 flex-none text-right text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                          {scored[d.key]}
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
                          '音高分由录音测量得到：按 (F0−100)/(250−100)×100 折算并夹到 0–100，只能通过重新录音改变，不能手调'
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
                            disabled={fieldsDisabled}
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
                      disabled={fieldsDisabled}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex justify-end">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          {/* 禁用按钮不派发指针事件：用可聚焦的包裹层承载悬停/聚焦提示 */}
                          <span
                            className="inline-flex rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                            tabIndex={canSubmit ? -1 : 0}
                          >
                            <Button
                              onClick={() => void submit()}
                              disabled={
                                !canSubmit || submitting || formDisabled
                              }
                            >
                              {plan === null ? '提交基线' : '提交复评'}
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-[320px]">
                          {blockedReason ??
                            (submittedToday
                              ? '今天已提交过，再次提交会覆盖当天记录并重新生成下一天'
                              : '提交后会自动保存本次录音并绑定评估，并按新分数生成下一天的练习')}
                        </TooltipContent>
                      </Tooltip>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <AssessmentHistorySection baselines={baselines} reviews={reviews} />
      </SpringStagger>
    </div>
  );
}
