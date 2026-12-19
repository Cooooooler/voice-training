import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm';
import { clearDay, markAll } from '@/lib/store';
import type { PlanDay } from '@vt/shared';
import type { ReactNode } from 'react';

export function DayActions({ day }: Readonly<{ day: PlanDay }>): ReactNode {
  return (
    <div className="flex gap-2">
      <Button variant="outline" onClick={() => markAll(day)}>
        全部完成
      </Button>
      <Button
        variant="outline"
        className="text-destructive hover:text-destructive"
        onClick={() =>
          confirmDialog({
            title: '清空本日打卡',
            description: '清空 ' + day.date + ' 的打卡？',
            confirmLabel: '清空',
            cancelLabel: '取消',
            destructive: true,
            onConfirm: () => clearDay(day.date),
          })
        }
      >
        清空本日
      </Button>
    </div>
  );
}
