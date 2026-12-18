import type { PlanDay, PlanWeek } from '@vt/shared';
import { Card, Typography, theme } from 'antd';
import type { ReactNode } from 'react';

export interface WeekBannerProps {
  day: PlanDay;
  week: PlanWeek;
}

export function WeekBanner({
  day,
  week,
}: Readonly<WeekBannerProps>): ReactNode {
  const { token } = theme.useToken();
  return (
    <Card
      variant="outlined"
      style={{ borderLeft: '3px solid ' + token.colorPrimary }}
    >
      <Typography.Text strong>
        第 {day.weekIndex} 周 · {week.phase}
      </Typography.Text>
      <div
        className="mt-1"
        style={{ fontSize: 13, color: token.colorTextSecondary }}
      >
        {week.why}
      </div>
      {day.replanned ? (
        <div
          className="mt-1"
          style={{ fontSize: 12, color: token.colorTextTertiary }}
        >
          （本日练习在你最近一次复评后按新分数重排过）
        </div>
      ) : null}
    </Card>
  );
}
