import { Card, CardContent } from '@/components/ui/card';
import type { PlanDay, PlanWeek } from '@vt/shared';
import type { ReactNode } from 'react';

export interface WeekBannerProps {
  day: PlanDay;
  week: PlanWeek;
}

export function WeekBanner({
  day,
  week,
}: Readonly<WeekBannerProps>): ReactNode {
  return (
    <Card className="border-border bg-muted/60 py-4">
      <CardContent className="flex flex-col gap-1">
        <div className="text-[12px] font-medium tracking-wide text-muted-foreground">
          第 {day.weekIndex} 周 · {week.phase}
        </div>
        <div className="text-[14px] leading-relaxed text-foreground">
          {week.why}
        </div>
        {day.replanned ? (
          <div className="text-[12px] text-muted-foreground">
            （本日练习在你最近一次复评后按新分数重排过）
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
