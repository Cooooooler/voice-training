import { Card, CardContent } from '@/components/ui/card';
import type { ReactNode } from 'react';

/** 连续练习已满 6 天：今天强制休息（不练习、不算未完成）。 */
export function ForcedRestCard(): ReactNode {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1">
        <h2 className="vt-display m-0 text-[calc(18px*var(--vt-font-scale,1))] font-semibold text-foreground">
          连续练习 6 天了，今天必须休息
        </h2>
        <p className="m-0 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
          明天再来；连续无休容易伤声带。今天不练习，也不计入未完成。
        </p>
      </CardContent>
    </Card>
  );
}
