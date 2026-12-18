import { DOW, isDone, parseISO } from '@vt/core';
import type { PlanDay, VTState } from '@vt/shared';
import { Button, Typography, theme } from 'antd';
import type { ReactNode } from 'react';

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
  const { token } = theme.useToken();
  const doneN = day
    ? day.items.filter((it) => isDone(state, day.date, it.id)).length
    : 0;
  const totalMin = day ? day.items.reduce((a, b) => a + b.min, 0) : 0;
  return (
    <div className="flex items-center gap-[10px]">
      <Button
        title="前一天"
        disabled={!prevDate}
        onClick={prevDate ? () => onDate(prevDate) : undefined}
      >
        ‹
      </Button>
      <div className="flex-1 text-center">
        <Typography.Text strong style={{ fontSize: 16 }}>
          {viewDate} {DOW[parseISO(viewDate).getDay()]}
          {viewDate === today ? ' · 今天' : ''}
        </Typography.Text>
        <div style={{ fontSize: 12, color: token.colorTextSecondary }}>
          {day
            ? doneN + '/' + day.items.length + ' 项 · 约 ' + totalMin + ' 分钟'
            : '休息日'}
        </div>
      </div>
      <Button
        title="后一天"
        disabled={!nextDate}
        onClick={nextDate ? () => onDate(nextDate) : undefined}
      >
        ›
      </Button>
    </div>
  );
}
