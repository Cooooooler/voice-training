import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';

export interface ReviewEntryProps {
  /** 当天练习项是否全部勾完；未勾完时复评入口禁用并说明原因 */
  allDone: boolean;
}

/** 当前待完成日的复评入口：全部勾完后可用，点击去 /assess。 */
export function ReviewEntry({
  allDone,
}: Readonly<ReviewEntryProps>): ReactNode {
  const navigate = useNavigate();
  return (
    <Card className="py-4">
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[calc(14px*var(--vt-font-scale,1))] font-medium text-foreground">
            {allDone
              ? '当天练习已全部勾完，可以去做复评了。'
              : '复评在全部勾完后解锁。'}
          </div>
          <div className="text-[calc(12px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
            复评只重排下一天；第 100 天复评后本轮完成。
          </div>
        </div>
        <Button
          disabled={!allDone}
          onClick={() => void navigate({ to: '/assess' })}
        >
          去做复评
        </Button>
      </CardContent>
    </Card>
  );
}
