import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { SpringProgress } from '@/components/ui/SpringMotion';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { parseISO } from '@vt/core/curriculum';
import { DOW, isDone, pad2 } from '@vt/core/selectors';
import type { PlanDay, VTState } from '@vt/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ViewTransition, type ReactNode } from 'react';

export interface DateNavProps {
  state: VTState;
  day: PlanDay;
  today: string;
  prevDate: string | null;
  nextDate: string | null;
  /** 计时录音 / 保存中：禁止切换日期，避免录音被切日丢弃 */
  disabled?: boolean;
  onDate: (d: string) => void;
}

export function DateNav({
  state,
  day,
  today,
  prevDate,
  nextDate,
  disabled = false,
  onDate,
}: Readonly<DateNavProps>): ReactNode {
  const doneN = day.items.filter((it) => isDone(state, day.date, it.id)).length;
  const totalMin = day.items.reduce((a, b) => a + b.min, 0);
  const weekday = DOW[parseISO(day.date).getDay()];
  const isToday = day.date === today;
  let percent = 0;
  if (day.items.length > 0) {
    percent = Math.round((doneN / day.items.length) * 100);
  }

  return (
    <Card className="py-4">
      <CardContent className="px-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <ViewTransition
            key={day.date}
            name="today-date-number"
            share="text-morph"
          >
            <div
              className="vt-display vt-num text-[calc(52px*var(--vt-font-scale,1))] leading-none text-foreground"
              aria-hidden="true"
            >
              {pad2(day.dayIndex)}
            </div>
          </ViewTransition>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="text-[calc(15px*var(--vt-font-scale,1))] font-medium text-foreground">
              {day.date} {weekday}
              {isToday ? ' · 今天' : ''}
            </div>
            <div className="vt-num text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
              {doneN +
                '/' +
                day.items.length +
                ' 项 · 约 ' +
                totalMin +
                ' 分钟'}
            </div>
            <div className="mt-1">
              <div aria-hidden="true">
                <SpringProgress
                  value={percent}
                  className="h-1.5 bg-primary/15"
                  style={{ overflow: 'hidden' }}
                />
              </div>
              <progress
                className="sr-only"
                aria-label="本日完成进度"
                value={percent}
                max={100}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="前一天"
                    disabled={disabled || !prevDate}
                    onClick={
                      prevDate && !disabled ? () => onDate(prevDate) : undefined
                    }
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom">前一天</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="后一天"
                    disabled={disabled || !nextDate}
                    onClick={
                      nextDate && !disabled ? () => onDate(nextDate) : undefined
                    }
                  >
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom">后一天</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
