import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { ReactNode } from 'react';

export interface RoundCompleteCardProps {
  round: number;
  onNext: () => void;
}

/** 第 100 天完成并复评后的完成态：可主动进入下一轮 100 天。 */
export function RoundCompleteCard({
  round,
  onNext,
}: Readonly<RoundCompleteCardProps>): ReactNode {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="vt-display text-[calc(20px*var(--vt-font-scale,1))] font-semibold text-foreground">
          100 天全部走完
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="m-0 text-[calc(14px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
          第 {round} 轮已完成：100
          个训练日全部走完，记录会全部保留。想继续的话随时进入下一轮：从第 1
          天重新开始，沿用当前分数，不强制重新基线。
        </p>
        <div>
          <Button onClick={onNext}>进入下一轮</Button>
        </div>
      </CardContent>
    </Card>
  );
}
