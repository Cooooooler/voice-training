import { clearDay, markAll } from '@/lib/store';
import type { PlanDay } from '@vt/shared';
import { App, Button } from 'antd';
import type { ReactNode } from 'react';

export function DayActions({ day }: Readonly<{ day: PlanDay }>): ReactNode {
  const { modal } = App.useApp();
  return (
    <div className="flex gap-2">
      <Button onClick={() => markAll(day)}>全部完成</Button>
      <Button
        danger
        onClick={() =>
          modal.confirm({
            title: '清空本日打卡',
            content: '清空 ' + day.date + ' 的打卡？',
            okText: '清空',
            cancelText: '取消',
            okButtonProps: { danger: true },
            onOk: () => clearDay(day.date),
          })
        }
      >
        清空本日
      </Button>
    </div>
  );
}
