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
import { SketchLayer } from '@/components/ui/sketch';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { saveProfile, vtStore } from '@/lib/store';
import { useStore } from '@tanstack/react-store';
import { DOW, parseISO, toISO, todayISO } from '@vt/core';
import { useMemoizedFn } from 'ahooks';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { CalendarIcon, Download, FolderOpen, RefreshCw } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { COLOR_CARD, useTheme, type ThemeMode } from '../theme';

const FALLBACK_DAYS = [1, 2, 3, 4, 5];

const THEME_OPTIONS: { label: string; value: ThemeMode }[] = [
  { label: '浅色', value: 'light' },
  { label: '深色', value: 'dark' },
  { label: '跟随系统', value: 'system' },
];

function clampMinutes(value: number): number {
  return Math.max(10, Math.min(40, Number(value) || 20));
}

export default function SettingsPage(): ReactNode {
  // 导出功能要把整份 state 序列化，加上 profile/plan 两片，逐片拼装不如整体订阅，也顺带保证导出快照一致
  const state = useStore(vtStore);
  const today = todayISO();
  const { resolvedTheme: mode, mode: themeMode, setMode } = useTheme();
  const startId = useId();
  const minutesId = useId();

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
            <CardTitle className="vt-display text-[16px]">训练设置</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-[14px]">
              <div className="flex flex-col gap-[6px]">
                <Label
                  htmlFor={startId}
                  className="text-[12px] font-medium text-muted-foreground"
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
                <Label className="text-[12px] font-medium text-muted-foreground">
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
                <p className="m-0 text-[12px] text-muted-foreground">
                  至少保留一天；日程会按训练日重排。
                </p>
              </div>

              <div className="flex flex-col gap-[6px]">
                <Label
                  htmlFor={minutesId}
                  className="text-[12px] font-medium text-muted-foreground"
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
              <p className="m-0 text-[12px] text-muted-foreground">
                「重建未完成」保留已打卡的历史，只重排今天及以后的练习。
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-4 py-5">
          <CardHeader>
            <CardTitle className="vt-display text-[16px]">数据</CardTitle>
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
              <p className="m-0 text-[12px] text-muted-foreground">
                data/state.json
                是全部打卡与评估记录，明文可读，建议定期备份或放进 git。
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-4 py-5">
          <CardHeader>
            <CardTitle className="vt-display text-[16px]">外观</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-[10px]">
              <div className="flex flex-wrap items-center gap-3">
                <Label
                  id={startId + '-theme'}
                  className="text-[12px] font-medium text-muted-foreground"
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
                <span className="text-[12px] text-muted-foreground">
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
                <span className="text-[12px] text-muted-foreground">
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
              <div className="flex items-center gap-2">
                <RefreshCw
                  aria-hidden="true"
                  className="size-3.5 text-muted-foreground"
                />
                <span className="text-[12px] text-muted-foreground">
                  与右上角开关读写同一个本地偏好。
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </SpringStagger>
    </>
  );
}
