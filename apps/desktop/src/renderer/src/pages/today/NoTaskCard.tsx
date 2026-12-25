import { Card, CardContent } from '@/components/ui/card';
import { parseISO } from '@vt/core/curriculum';
import { DOW } from '@vt/core/selectors';
import type { ReactNode } from 'react';

export interface NoTaskCardProps {
  /** 下一次训练；今天没有课、pending 落在将来时传入 */
  next?: { dayIndex: number; date: string };
}

/** 今天没有可做的训练：有下一次训练时说明哪天才开始，否则给旧兜底文案；不展示任何练习内容。 */
export function NoTaskCard({ next }: Readonly<NoTaskCardProps>): ReactNode {
  if (!next) {
    return (
      <Card>
        <CardContent className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
          今天不安排练习，给声音留一点空白。
        </CardContent>
      </Card>
    );
  }
  const weekday = DOW[parseISO(next.date).getDay()];
  return (
    <Card>
      <CardContent className="flex flex-col gap-1">
        <h2 className="vt-display m-0 text-[calc(18px*var(--vt-font-scale,1))] font-semibold text-foreground">
          今天没有安排练习
        </h2>
        <p className="m-0 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
          {`第 ${next.dayIndex} 天将在 ${next.date} ${weekday} 开始，到那天再练，今天先休息。`}
        </p>
      </CardContent>
    </Card>
  );
}
