import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { SpringProgress } from '@/components/ui/SpringMotion';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { DOW, isDone, parseISO } from '@vt/core';
import type { PlanDay, VTState } from '@vt/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ViewTransition, type ReactNode } from 'react';

export interface DateNavProps {
  state: VTState;
  viewDate: string;
  today: string;
  day: PlanDay | null;
  prevDate: string | null;
  nextDate: string | null;
  onDate: (d: string) => void;
}

export function DateNav({
  state,
  viewDate,
  today,
  day,
  prevDate,
  nextDate,
  onDate,
}: Readonly<DateNavProps>): ReactNode {
  const doneN = day
    ? day.items.filter((it) => isDone(state, day.date, it.id)).length
    : 0;
  const totalMin = day ? day.items.reduce((a, b) => a + b.min, 0) : 0;
  const weekday = DOW[parseISO(viewDate).getDay()];
  const dayNumber = String(parseISO(viewDate).getDate()).padStart(2, '0');
  const isToday = viewDate === today;
  let percent = 0;
  if (day && day.items.length > 0) {
    percent = Math.round((doneN / day.items.length) * 100);
  }

  return (
    <Card className="py-4">
      <CardContent className="px-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <ViewTransition
            key={viewDate}
            name="today-date-number"
            share="text-morph"
          >
            <div
              className="vt-display vt-num text-[calc(52px*var(--vt-font-scale,1))] leading-none text-foreground"
              aria-hidden="true"
            >
              {dayNumber}
            </div>
          </ViewTransition>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="text-[calc(15px*var(--vt-font-scale,1))] font-medium text-foreground">
              {viewDate} {weekday}
              {isToday ? ' · 今天' : ''}
            </div>
            <div className="vt-num text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
              {day
                ? doneN +
                  '/' +
                  day.items.length +
                  ' 项 · 约 ' +
                  totalMin +
                  ' 分钟'
                : '未安排练习'}
            </div>
            {day ? (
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
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="前一天"
                    disabled={!prevDate}
                    onClick={prevDate ? () => onDate(prevDate) : undefined}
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
                    disabled={!nextDate}
                    onClick={nextDate ? () => onDate(nextDate) : undefined}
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
