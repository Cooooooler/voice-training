import type { Exercise } from '@vt/shared';
import { Card, Checkbox, Typography, theme } from 'antd';
import type { ReactNode } from 'react';
import { useCountdown } from '../hooks/useCountdown';
import { ExerciseGuide } from './exercise/ExerciseGuide';
import { ExerciseMeta } from './exercise/ExerciseMeta';
import { ExerciseTimerButton } from './exercise/ExerciseTimerButton';

export { ExerciseGuide } from './exercise/ExerciseGuide';
export { ExerciseMeta } from './exercise/ExerciseMeta';
export { ExerciseTimerButton } from './exercise/ExerciseTimerButton';

type CardState = 'idle' | 'done' | 'timing';

function cardState(timing: boolean, done: boolean): CardState {
  if (timing) return 'timing';
  if (done) return 'done';
  return 'idle';
}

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
  const { display, finished } = useCountdown({
    minutes,
    active: timing,
    onFinish: onTimerFinish,
  });
  const state = cardState(timing, done);

  return (
    <Card
      variant="outlined"
      style={{
        opacity: done && !timing ? 0.62 : 1,
        background: done ? token.colorFillQuaternary : token.colorBgContainer,
      }}
    >
      <div className="flex items-start gap-3" data-state={state}>
        <Checkbox
          checked={done}
          onChange={(e) => onDoneChange(e.target.checked)}
          aria-label={'完成：' + ex.title}
          style={{ marginTop: 3 }}
        />
        <div className="min-w-0 flex-1">
          <ExerciseMeta ex={ex} minutes={minutes} done={done} />
          <Typography.Paragraph
            type="secondary"
            style={{ margin: '4px 0 2px', fontSize: 13 }}
          >
            {ex.why}
          </Typography.Paragraph>
          <ExerciseGuide ex={ex} />
        </div>
        <ExerciseTimerButton
          timing={timing}
          finished={finished}
          display={display}
          onToggle={onTimerToggle}
        />
      </div>
    </Card>
  );
}
