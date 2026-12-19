import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Coffee } from 'lucide-react';
import type { ReactNode } from 'react';

export interface RestDayCardProps {
  viewDate: string;
  firstDate: string;
  nextAfter: string | null;
  onDate: (d: string) => void;
}

export function RestDayCard({
  viewDate,
  firstDate,
  nextAfter,
  onDate,
}: Readonly<RestDayCardProps>): ReactNode {
  return (
    <Card>
      <CardContent>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span
            className="flex size-12 flex-none items-center justify-center rounded-full bg-accent/70 text-primary"
            aria-hidden="true"
          >
            <Coffee className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="vt-display m-0 text-[calc(20px*var(--vt-font-scale,1))] font-semibold text-foreground">
              休息日
            </h2>
            <p className="mt-1 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
              {viewDate < firstDate ? (
                <>
                  计划从 <b>{firstDate}</b> 开始（第一个训练日）。
                </>
              ) : (
                '这一天不是训练日。'
              )}
            </p>
          </div>
          {nextAfter ? (
            <Button onClick={() => onDate(nextAfter)}>
              跳到 {nextAfter} 的安排
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
