import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { confirmDialog } from '@/components/ui/confirm';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/PageHeader';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SketchLayer } from '@/components/ui/sketch';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { toast } from '@/components/ui/toast';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  resetAllData as resetStoreAllData,
  saveProfile,
  vtStore,
} from '@/lib/store';
import {
  COLOR_CARD,
  FONT_CHOICES,
  FONT_OPTIONS,
  fontStack,
  isFontChoice,
  systemFontChoice,
  systemFontFamily,
  useTheme,
  type FontChoice,
  type ThemeMode,
} from '@/theme';
import { useSelector } from '@tanstack/react-store';
import { nextMonday, parseISO } from '@vt/core/curriculum';
import { DOW, todayISO } from '@vt/core/selectors';
import { useMemoizedFn } from 'ahooks';
import { Download, FolderOpen, RotateCcw } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

const REST_DAY_OPTIONS = [1, 2, 3, 4, 5, 6];
const DEFAULT_REST_DAYS = 2;

const THEME_OPTIONS: { label: string; value: ThemeMode }[] = [
  { label: '浅色', value: 'light' },
  { label: '深色', value: 'dark' },
  { label: '跟随系统', value: 'system' },
];

const BASE_FONT_SIZE_OPTIONS: { label: string; value: number }[] = [
  { label: '小 13', value: 13 },
  { label: '标准 14', value: 14 },
  { label: '大 15', value: 15 },
  { label: '特大 16', value: 16 },
];

/** 系统字体组：当前选中的本机字体若已不在列表里（卸载/改名），仍保留一项以免下拉显示空白 */
function systemFontItems(
  systemFonts: readonly string[],
  current: FontChoice,
): string[] {
  const selected = systemFontFamily(current);
  if (selected && !systemFonts.includes(selected)) {
    return [selected, ...systemFonts];
  }
  return [...systemFonts];
}

function clampMinutes(value: number): number {
  return Math.max(10, Math.min(40, Number(value) || 20));
}

/** 展示用日期：YYYY年M月D日 周X */
function formatDay(iso: string): string {
  const d = parseISO(iso);
  return (
    d.getFullYear() +
    '年' +
    (d.getMonth() + 1) +
    '月' +
    d.getDate() +
    '日 ' +
    DOW[d.getDay()]
  );
}

function pickRestDays(profile: {
  restDays?: number;
  pendingRestDays?: number;
}): number {
  const v = profile.pendingRestDays ?? profile.restDays ?? DEFAULT_REST_DAYS;
  return Math.max(1, Math.min(6, Math.round(v) || DEFAULT_REST_DAYS));
}

export default function SettingsPage(): ReactNode {
  // 只订阅表单依赖的 profile；保存/导出需要的最新整份状态在回调里现读
  const profile = useSelector(vtStore, (s) => s.profile);
  const today = todayISO();
  const {
    resolvedTheme: mode,
    mode: themeMode,
    setMode,
    bodyFont,
    setBodyFont,
    titleFont,
    setTitleFont,
    baseFontSize,
    setBaseFontSize,
    systemFonts,
    systemFontsError,
    refreshSystemFonts,
  } = useTheme();
  const themeLabelId = useId();
  const minutesId = useId();
  const bodyFontLabelId = useId();
  const titleFontLabelId = useId();
  const baseFontSizeLabelId = useId();

  const profileKey =
    String(profile.restDays ?? '') +
    '|' +
    String(profile.pendingRestDays ?? '') +
    '|' +
    String(profile.pendingMinutes ?? '') +
    '|' +
    String(profile.minutes ?? '');

  const [restDays, setRestDays] = useState<number>(() => pickRestDays(profile));
  const [minutes, setMinutes] = useState<number>(
    () => profile.pendingMinutes ?? profile.minutes ?? 20,
  );
  /** 已经同步进表单的 profile 快照；外部改了 profile 才重置表单 */
  const [appliedKey, setAppliedKey] = useState(profileKey);

  if (appliedKey !== profileKey) {
    setAppliedKey(profileKey);
    setRestDays(pickRestDays(profile));
    setMinutes(profile.pendingMinutes ?? profile.minutes ?? 20);
  }

  // 表单当前值 vs 已存的生效/待生效值：完全一致就没有可保存的改动
  const savedRest = pickRestDays(profile);
  const savedMinutes = profile.pendingMinutes ?? profile.minutes ?? 20;
  const formRest = Math.max(1, Math.min(6, Math.round(restDays)));
  const formMinutes = clampMinutes(minutes);
  const dirty = formRest !== savedRest || formMinutes !== savedMinutes;

  const save = useMemoizedFn((): void => {
    if (!dirty) return;
    const min = formMinutes;
    const rest = formRest;
    const patch = { restDays: rest, minutes: min };
    if (!vtStore.state.plan) {
      saveProfile(patch);
      toast.success('已保存，做基线后生效');
      return;
    }
    saveProfile(patch);
    toast.success(
      '已保存，将于 ' + formatDay(nextMonday(today)) + ' 生效（下周一开始）',
    );
  });

  const exportAll = useMemoizedFn(async (): Promise<void> => {
    const res = await window.vt.data.exportJson(
      JSON.stringify(vtStore.state, null, 2),
      'voice-training-' + today + '.json',
    );
    if (res.ok) toast.success('已导出到 ' + res.path);
    else if (res.error === '已取消') toast.info('已取消导出');
    else toast.error('导出失败：' + res.error);
  });

  const openDataFolder = useMemoizedFn(async (): Promise<void> => {
    const res = await window.vt.data.openFolder();
    if (res.ok) toast.success('已打开 ' + res.dir);
    else toast.error('打开失败：' + res.error);
  });

  const openRecFolder = useMemoizedFn(async (): Promise<void> => {
    const res = await window.vt.rec.openFolder();
    if (res.ok) toast.success('已打开 ' + res.dir);
    else toast.error('打开失败：' + res.error);
  });

  const resetAll = useMemoizedFn((): void => {
    confirmDialog({
      title: '初始化所有数据',
      description:
        '将删除全部训练进度（打卡、评估、路线与个人训练设置）以及录音页里的所有录音，且无法恢复。建议先导出备份。',
      confirmLabel: '清空并重新开始',
      cancelLabel: '取消',
      destructive: true,
      onConfirm: async () => {
        try {
          await resetStoreAllData();
          toast.success('已初始化所有数据，可以重新开始基线了');
        } catch (e) {
          toast.error(
            '初始化失败：' + (e instanceof Error ? e.message : String(e)),
          );
        }
      },
    });
  });

  const palette = COLOR_CARD[mode];
  const effectiveFrom = nextMonday(today);
  const pendingActive = Boolean(
    profile.pendingFrom && today < profile.pendingFrom,
  );
  const pendingFrom = profile.pendingFrom ?? '';
  const activeRest = profile.restDays ?? DEFAULT_REST_DAYS;
  const activeMinutes = profile.minutes ?? 20;
  const nextRest = profile.pendingRestDays ?? activeRest;
  const nextMinutes = profile.pendingMinutes ?? activeMinutes;

  return (
    <>
      <PageHeader
        title="设置"
        subTitle="训练设置 · 数据全部在本机"
        extra={
          <Button variant="outline" onClick={() => void exportAll()}>
            <Download
              data-icon="inline-start"
              aria-hidden="true"
              className="size-4"
            />
            导出全部数据（JSON）
          </Button>
        }
      />
      <SpringStagger className="flex flex-col gap-4">
        <Card className="gap-4 py-5">
          <CardHeader>
            <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
              训练设置
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-[14px]">
              <div className="flex flex-col gap-[6px]">
                <Label className="text-[calc(12px*var(--vt-font-scale,1))] font-medium text-muted-foreground">
                  每周休息几天（1-6）
                </Label>
                {/* 固定行高：警告出现/消失时卡片高度不跳 */}
                <div className="flex min-h-12 flex-wrap items-center justify-between gap-3">
                  <ToggleGroup
                    type="single"
                    spacing={0}
                    variant="outline"
                    aria-label="每周休息几天"
                    value={String(restDays)}
                    onValueChange={(next) => {
                      if (!next) return;
                      setRestDays(Number(next));
                    }}
                    className="w-full max-w-[300px]"
                  >
                    {REST_DAY_OPTIONS.map((n) => (
                      <ToggleGroupItem
                        key={n}
                        value={String(n)}
                        aria-label={n + ' 天'}
                        className="vt-num h-9 flex-1 rounded-lg px-0 font-normal text-muted-foreground data-[state=on]:bg-primary data-[state=on]:font-medium data-[state=on]:text-primary-foreground data-[state=on]:shadow-sm"
                      >
                        {n}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  {restDays > 3 ? (
                    <Alert variant="destructive" className="w-fit">
                      <AlertDescription className="text-[calc(12px*var(--vt-font-scale,1))]">
                        每周休息超过 3 天，训练间隔偏长，效果可能打折扣。
                      </AlertDescription>
                    </Alert>
                  ) : null}
                </div>
                <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                  每周至少休息 1 天。一周内没完成练习的天数超过这个数，本轮 100
                  天计划就失败；休息日也可以继续练，练了照样计入 100 天。
                </p>
                <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                  连续练习满 6 天会强制休息一天。
                </p>
              </div>

              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-[6px]">
                  <Label
                    htmlFor={minutesId}
                    className="text-[calc(12px*var(--vt-font-scale,1))] font-medium text-muted-foreground"
                  >
                    每次时长（分钟，10-40）
                  </Label>
                  <Input
                    id={minutesId}
                    type="text"
                    inputMode="decimal"
                    role="spinbutton"
                    aria-valuemin={10}
                    aria-valuemax={40}
                    aria-valuenow={minutes}
                    value={minutes}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const next = Number(raw);
                      setMinutes(
                        raw.trim() === '' || !Number.isFinite(next) ? 20 : next,
                      );
                    }}
                    onBlur={() => setMinutes((prev) => clampMinutes(prev))}
                    className="w-[120px]"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      {/* 禁用按钮不派发指针事件：用可聚焦的包裹层承载悬停/聚焦提示 */}
                      <span
                        className="inline-flex rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                        tabIndex={dirty ? -1 : 0}
                      >
                        <Button onClick={() => save()} disabled={!dirty}>
                          保存训练设置
                        </Button>
                      </span>
                    </TooltipTrigger>
                    {dirty ? null : (
                      <TooltipContent side="top">没有改动</TooltipContent>
                    )}
                  </Tooltip>
                </div>
              </div>

              {pendingActive ? (
                <div className="flex flex-col gap-[2px]">
                  <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                    当前：每周休息 {activeRest} 天 · 每次 {activeMinutes} 分钟
                  </p>
                  <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                    将于 {formatDay(pendingFrom)} 起改为 休息 {nextRest} 天 ·{' '}
                    {nextMinutes} 分钟
                  </p>
                </div>
              ) : null}

              <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                设置保存后下周一（{formatDay(effectiveFrom)}
                ）起生效；已生成/已完成的训练日与当周余量不变。
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-4 py-5">
          <CardHeader>
            <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
              数据
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-[10px]">
                <Button variant="outline" onClick={() => void openDataFolder()}>
                  <FolderOpen
                    data-icon="inline-start"
                    aria-hidden="true"
                    className="size-4"
                  />
                  打开 data 目录
                </Button>
                <Button variant="outline" onClick={() => void openRecFolder()}>
                  <FolderOpen
                    data-icon="inline-start"
                    aria-hidden="true"
                    className="size-4"
                  />
                  打开 recordings 目录
                </Button>
              </div>
              <div className="flex flex-wrap gap-[10px]">
                <Button
                  variant="outline"
                  className="text-destructive hover:text-destructive"
                  onClick={resetAll}
                >
                  <RotateCcw
                    data-icon="inline-start"
                    aria-hidden="true"
                    className="size-4"
                  />
                  初始化所有数据
                </Button>
              </div>
              <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                全部打卡与评估记录存放在本地 SQLite 数据库
                data/voice-training.db
                中，可用上方「导出全部数据（JSON）」备份。
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-4 py-5">
          <CardHeader>
            <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
              外观
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-[10px]">
              <div className="flex flex-wrap items-center gap-3">
                <Label
                  id={themeLabelId}
                  className="text-[calc(12px*var(--vt-font-scale,1))] font-medium text-muted-foreground"
                >
                  主题偏好
                </Label>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  aria-labelledby={themeLabelId}
                  value={themeMode}
                  onValueChange={(next) => {
                    if (next) setMode(next as ThemeMode);
                  }}
                >
                  {THEME_OPTIONS.map((option) => (
                    <ToggleGroupItem key={option.value} value={option.value}>
                      {option.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <span className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                  当前：{mode === 'dark' ? '深色' : '浅色'}
                </span>
              </div>
              <div
                className="flex flex-wrap items-center gap-2"
                aria-label="当前主题色卡"
              >
                {Object.entries(palette).map(([name, color]) => (
                  <Tooltip key={name}>
                    <TooltipTrigger asChild>
                      <span
                        aria-hidden="true"
                        className="vt-sketch-host vt-sketch-ink-border relative inline-flex size-6 cursor-default touch-none items-center justify-center rounded-md outline-none select-none"
                      >
                        <SketchLayer
                          shape="rect"
                          radius={4}
                          roughness={0.7}
                          inset={0.5}
                        />
                        <span
                          className="size-4 rounded-[2px]"
                          style={{ background: color }}
                        />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                      {name + ' ' + color}
                    </TooltipContent>
                  </Tooltip>
                ))}
                <span className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                  {mode === 'dark' ? '深色' : '浅色'}色卡 ·{' '}
                  {Object.keys(palette).length} 色
                </span>
                <span className="sr-only">
                  主题色卡：
                  {Object.entries(palette)
                    .map(([name, color]) => name + ' ' + color)
                    .join('、')}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Label
                  id={bodyFontLabelId}
                  className="text-[calc(12px*var(--vt-font-scale,1))] font-medium text-muted-foreground"
                >
                  正文字体
                </Label>
                <Select
                  value={bodyFont}
                  onValueChange={(next) => {
                    if (isFontChoice(next)) setBodyFont(next);
                  }}
                  onOpenChange={(open) => {
                    if (open) refreshSystemFonts();
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    className="w-[180px]"
                    aria-labelledby={bodyFontLabelId}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-[320px]">
                    <SelectGroup>
                      <SelectLabel>内置字体</SelectLabel>
                      {FONT_CHOICES.map((choice) => (
                        <SelectItem key={choice} value={choice}>
                          {FONT_OPTIONS[choice].label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                    <SelectGroup>
                      <SelectLabel>本机字体</SelectLabel>
                      {systemFontItems(systemFonts, bodyFont).length === 0 ? (
                        <div className="px-2 py-1.5 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                          {systemFontsError ?? '正在读取本机字体…'}
                        </div>
                      ) : (
                        systemFontItems(systemFonts, bodyFont).map((family) => (
                          <SelectItem
                            key={family}
                            value={systemFontChoice(family)}
                            style={{
                              fontFamily: fontStack(systemFontChoice(family)),
                            }}
                          >
                            {family}
                          </SelectItem>
                        ))
                      )}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Label
                  id={titleFontLabelId}
                  className="text-[calc(12px*var(--vt-font-scale,1))] font-medium text-muted-foreground"
                >
                  标题字体
                </Label>
                <Select
                  value={titleFont}
                  onValueChange={(next) => {
                    if (isFontChoice(next)) setTitleFont(next);
                  }}
                  onOpenChange={(open) => {
                    if (open) refreshSystemFonts();
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    className="w-[180px]"
                    aria-labelledby={titleFontLabelId}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-[320px]">
                    <SelectGroup>
                      <SelectLabel>内置字体</SelectLabel>
                      {FONT_CHOICES.map((choice) => (
                        <SelectItem key={choice} value={choice}>
                          {FONT_OPTIONS[choice].label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                    <SelectGroup>
                      <SelectLabel>本机字体</SelectLabel>
                      {systemFontItems(systemFonts, titleFont).length === 0 ? (
                        <div className="px-2 py-1.5 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                          {systemFontsError ?? '正在读取本机字体…'}
                        </div>
                      ) : (
                        systemFontItems(systemFonts, titleFont).map(
                          (family) => (
                            <SelectItem
                              key={family}
                              value={systemFontChoice(family)}
                              style={{
                                fontFamily: fontStack(systemFontChoice(family)),
                              }}
                            >
                              {family}
                            </SelectItem>
                          ),
                        )
                      )}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Label
                  id={baseFontSizeLabelId}
                  className="text-[calc(12px*var(--vt-font-scale,1))] font-medium text-muted-foreground"
                >
                  基准字号
                </Label>
                <Select
                  value={String(baseFontSize)}
                  onValueChange={(next) => {
                    const size = Number(next);
                    if (BASE_FONT_SIZE_OPTIONS.some((o) => o.value === size)) {
                      setBaseFontSize(size);
                    }
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    className="w-[150px]"
                    aria-labelledby={baseFontSizeLabelId}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {BASE_FONT_SIZE_OPTIONS.map((option) => (
                        <SelectItem
                          key={option.value}
                          value={String(option.value)}
                        >
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
              <p className="m-0 flex flex-wrap items-baseline gap-3 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                <span style={{ fontFamily: fontStack(bodyFont) }}>
                  正文示例：今天也要温和发声
                </span>
                <span style={{ fontFamily: fontStack(titleFont) }}>
                  标题示例：嗓音训练
                </span>
              </p>
              <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                读数与图表刻度固定 Maple Mono CN；字体均随应用本地提供。
              </p>
            </div>
          </CardContent>
        </Card>
      </SpringStagger>
    </>
  );
}
