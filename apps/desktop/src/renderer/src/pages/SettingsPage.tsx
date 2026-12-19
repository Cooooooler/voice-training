import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { confirmDialog } from '@/components/ui/confirm';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/PageHeader';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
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
import { DOW, parseISO, toISO, todayISO } from '@vt/core';
import { useMemoizedFn } from 'ahooks';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { CalendarIcon, Download, FolderOpen, RotateCcw } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

const FALLBACK_DAYS = [1, 2, 3, 4, 5];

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

export default function SettingsPage(): ReactNode {
  // 导出功能要把整份 state 序列化，加上 profile/plan 两片，逐片拼装不如整体订阅，也顺带保证导出快照一致
  const state = useSelector(vtStore);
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
  const startId = useId();
  const minutesId = useId();
  const bodyFontLabelId = useId();
  const titleFontLabelId = useId();
  const baseFontSizeLabelId = useId();

  const profile = state.profile;
  const profileKey =
    (profile.startDate || '') +
    '|' +
    String(profile.minutes || 20) +
    '|' +
    (profile.trainingDays ?? []).join(',');

  const [start, setStart] = useState<string>(
    () => profile.startDate || todayISO(),
  );
  const [startOpen, setStartOpen] = useState(false);
  const [days, setDays] = useState<number[]>(
    profile.trainingDays?.length ? profile.trainingDays.slice() : FALLBACK_DAYS,
  );
  const [minutes, setMinutes] = useState<number>(profile.minutes || 20);
  /** 已经同步进表单的 profile 快照；外部改了 profile 才重置表单 */
  const [appliedKey, setAppliedKey] = useState(profileKey);

  if (appliedKey !== profileKey) {
    setAppliedKey(profileKey);
    setStart(profile.startDate || todayISO());
    setDays(
      profile.trainingDays?.length
        ? profile.trainingDays.slice()
        : FALLBACK_DAYS,
    );
    setMinutes(profile.minutes || 20);
  }

  const save = useMemoizedFn((rebuildAll: boolean): void => {
    const min = clampMinutes(minutes);
    const patch = {
      startDate: start || todayISO(),
      trainingDays: days.slice(),
      minutes: min,
    };
    if (!state.plan) {
      saveProfile(patch, 'keep');
      toast.warning('还没有路线，先去「复评」做基线');
      return;
    }
    saveProfile(patch, rebuildAll ? 'rebuildAll' : 'rebuildUpcoming');
    toast.success(
      rebuildAll
        ? '已按当前分数重建全部日程（打卡记录保留）'
        : '已保留历史，重排今天及以后的练习',
    );
  });

  const rebuildAll = useMemoizedFn((): void => {
    confirmDialog({
      title: '按当前分数重建全部日程',
      description:
        '按当前分数重建全部 12 周日程？已打卡记录会保留，但历史练习内容会变。',
      confirmLabel: '重建',
      cancelLabel: '取消',
      destructive: true,
      onConfirm: () => save(true),
    });
  });

  const exportAll = useMemoizedFn(async (): Promise<void> => {
    const res = await window.vt.data.exportJson(
      JSON.stringify(state, null, 2),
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
        '将删除全部训练进度（打卡、评估、路线与个人训练设置）以及录音库里的所有录音，且无法恢复。建议先导出备份。',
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
  const startDate = parseISO(start);
  const startLabel = format(startDate, 'yyyy-MM-dd');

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
                <Label
                  htmlFor={startId}
                  className="text-[calc(12px*var(--vt-font-scale,1))] font-medium text-muted-foreground"
                >
                  开始日期
                </Label>
                <Popover open={startOpen} onOpenChange={setStartOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      id={startId}
                      variant="outline"
                      aria-label={'开始日期 ' + startLabel}
                      className="vt-num w-[200px] justify-between font-normal"
                    >
                      {startLabel}
                      <CalendarIcon
                        data-icon="inline-end"
                        aria-hidden="true"
                        className="size-4 opacity-60"
                      />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-auto p-0">
                    <Calendar
                      mode="single"
                      selected={startDate}
                      defaultMonth={startDate}
                      locale={zhCN}
                      weekStartsOn={1}
                      captionLayout="dropdown"
                      labels={{
                        labelMonthDropdown: () => '选择月份',
                        labelYearDropdown: () => '选择年份',
                        labelPrevious: () => '上个月',
                        labelNext: () => '下个月',
                      }}
                      onSelect={(day) => {
                        if (!day) return;
                        setStart(toISO(day));
                        setStartOpen(false);
                      }}
                    />
                  </PopoverContent>
                </Popover>
              </div>

              <div className="flex flex-col gap-[6px]">
                <Label className="text-[calc(12px*var(--vt-font-scale,1))] font-medium text-muted-foreground">
                  训练日
                </Label>
                <ToggleGroup
                  type="multiple"
                  spacing={1}
                  aria-label="训练日"
                  value={days.map(String)}
                  onValueChange={(next) => {
                    const nextDays = next.map(Number).sort((a, b) => a - b);
                    if (nextDays.length === 0) return;
                    setDays(nextDays);
                  }}
                  className="vt-sketch-host vt-sketch-ink-input relative grid w-full max-w-[420px] grid-cols-7 rounded-xl border-0 bg-muted/40 p-1"
                >
                  <SketchLayer
                    shape="rect"
                    radius={10}
                    roughness={1}
                    inset={1.25}
                  />
                  {DOW.map((name, d) => (
                    <ToggleGroupItem
                      key={name}
                      value={String(d)}
                      className="h-9 w-full rounded-lg px-0 font-normal text-muted-foreground transition-[color,background-color,box-shadow] duration-(--vt-dur-state) ease-out hover:bg-background hover:text-foreground data-[state=on]:bg-primary data-[state=on]:font-medium data-[state=on]:text-primary-foreground data-[state=on]:shadow-sm data-[state=on]:hover:bg-primary"
                    >
                      {name}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                  至少保留一天；日程会按训练日重排。
                </p>
              </div>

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

              <div className="flex flex-wrap gap-[10px]">
                <Button onClick={() => save(false)}>
                  保存并重建未完成的日程
                </Button>
                <Button variant="outline" onClick={rebuildAll}>
                  按当前分数重建全部日程
                </Button>
              </div>
              <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                「重建未完成」保留已打卡的历史，只重排今天及以后的练习。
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
                  id={startId + '-theme'}
                  className="text-[calc(12px*var(--vt-font-scale,1))] font-medium text-muted-foreground"
                >
                  主题偏好
                </Label>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  aria-labelledby={startId + '-theme'}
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
