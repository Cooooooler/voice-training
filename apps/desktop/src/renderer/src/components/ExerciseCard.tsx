import { CATS } from '@vt/core';
import type { Exercise } from '@vt/shared';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Collapse,
  Typography,
  theme,
} from 'antd';
import type { ReactNode } from 'react';
import { useCountdown } from '../hooks/useCountdown';
import { catColor, useTheme } from '../theme';

export interface ExerciseCardProps {
  ex: Exercise;
  /** 排程给这一项的分钟数（PlanDay.items[].min，可能与练习自带的 min 不同） */
  minutes: number;
  done: boolean;
  /** 这张卡是当前正在计时的那一张 */
  timing: boolean;
  onDoneChange: (done: boolean) => void;
  /** 开始 / 取消 / 收起「完成」都走这一个口子，由父级保证互斥 */
  onTimerToggle: () => void;
  onTimerFinish: () => void;
}

function timerLabel(
  finished: boolean,
  timing: boolean,
  display: string,
): string {
  if (finished) return '完成';
  if (timing) return display;
  return '计时';
}

export default function ExerciseCard({
  ex,
  minutes,
  done,
  timing,
  onDoneChange,
  onTimerToggle,
  onTimerFinish,
}: Readonly<ExerciseCardProps>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const dot = catColor(ex.cat, mode);
  const { display, finished } = useCountdown({
    minutes,
    active: timing,
    onFinish: onTimerFinish,
  });
  const label = timerLabel(finished, timing, display);

  return (
    <Card
      variant="outlined"
      style={{
        opacity: done && !timing ? 0.62 : 1,
        background: done ? token.colorFillQuaternary : token.colorBgContainer,
      }}
    >
      <div className="flex items-start gap-3">
        <Checkbox
          checked={done}
          onChange={(e) => onDoneChange(e.target.checked)}
          style={{ marginTop: 3 }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="h-2 w-2 flex-none"
              style={{ borderRadius: '50%', background: dot }}
            />
            <Typography.Text
              strong
              style={{ color: done ? token.colorTextSecondary : undefined }}
            >
              {ex.title}
            </Typography.Text>
            <span
              className="px-[6px]"
              style={{
                fontSize: 11,
                lineHeight: '18px',
                borderRadius: 999,
                border: '1px solid ' + token.colorBorderSecondary,
                color: token.colorTextSecondary,
              }}
            >
              {minutes}′
            </span>
            <span style={{ fontSize: 12, color: dot }}>
              {CATS[ex.cat].name}
            </span>
          </div>
          <Typography.Paragraph
            type="secondary"
            style={{ margin: '4px 0 2px', fontSize: 13 }}
          >
            {ex.why}
          </Typography.Paragraph>
          <Collapse
            ghost
            size="small"
            items={[
              {
                key: 'how',
                label: '做法（' + ex.steps.length + ' 步）',
                children: (
                  <div>
                    <ol className="m-0 pl-5">
                      {ex.steps.map((s) => (
                        <li key={s} className="mb-[2px]">
                          {s}
                        </li>
                      ))}
                    </ol>
                    <div
                      className="mt-2 px-[10px] py-[6px]"
                      style={{
                        borderRadius: 8,
                        background: token.colorFillQuaternary,
                        color: token.colorTextSecondary,
                        fontSize: 13,
                      }}
                    >
                      检查点：{ex.check}
                    </div>
                    {ex.caution ? (
                      <Alert
                        type="warning"
                        showIcon
                        style={{ marginTop: 8 }}
                        message={'注意：' + ex.caution}
                      />
                    ) : null}
                  </div>
                ),
              },
            ]}
          />
        </div>
        <Button
          size="small"
          type={timing ? 'primary' : 'default'}
          onClick={onTimerToggle}
          style={{ minWidth: 62, fontVariantNumeric: 'tabular-nums' }}
        >
          {label}
        </Button>
      </div>
    </Card>
  );
}
