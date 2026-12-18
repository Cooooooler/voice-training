import { Button, Card, Typography } from 'antd';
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
      <Typography.Text type="secondary">
        {viewDate < firstDate ? (
          <>
            计划从 <b>{firstDate}</b> 开始（第一个训练日）。
          </>
        ) : (
          '这一天不是训练日。'
        )}
      </Typography.Text>
      {nextAfter ? (
        <div className="mt-[10px]">
          <Button type="primary" onClick={() => onDate(nextAfter)}>
            跳到 {nextAfter} 的安排
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
