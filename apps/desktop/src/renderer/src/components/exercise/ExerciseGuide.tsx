import { cn } from '@/lib/cn';
import type { Exercise } from '@vt/shared';
import { Alert, Collapse, theme } from 'antd';
import type { ComponentProps, ReactNode } from 'react';

export type ExerciseStepsProps = Omit<ComponentProps<'ol'>, 'children'> & {
  steps: string[];
};

/** 做法步骤列表，保持原生有序列表语义 */
export function ExerciseSteps({
  steps,
  className,
  ...props
}: Readonly<ExerciseStepsProps>): ReactNode {
  return (
    <ol {...props} className={cn('m-0 pl-5', className)}>
      {steps.map((s) => (
        <li key={s} className="mb-[2px]">
          {s}
        </li>
      ))}
    </ol>
  );
}

export type ExerciseCheckpointProps = Omit<
  ComponentProps<'div'>,
  'children'
> & {
  check: string;
};

/** 检查点提示块 */
export function ExerciseCheckpoint({
  check,
  className,
  style,
  ...props
}: Readonly<ExerciseCheckpointProps>): ReactNode {
  const { token } = theme.useToken();
  return (
    <div
      {...props}
      className={cn('mt-2 px-[10px] py-[6px]', className)}
      style={{
        borderRadius: 8,
        background: token.colorFillQuaternary,
        color: token.colorTextSecondary,
        fontSize: 13,
        ...style,
      }}
    >
      检查点：{check}
    </div>
  );
}

export type ExerciseGuideProps = {
  ex: Exercise;
};

/** 可展开的做法区：步骤、检查点，以及保持可见的注意事项 */
export function ExerciseGuide({ ex }: Readonly<ExerciseGuideProps>): ReactNode {
  return (
    <Collapse
      ghost
      size="small"
      items={[
        {
          key: 'how',
          label: '做法（' + ex.steps.length + ' 步）',
          children: (
            <div>
              <ExerciseSteps steps={ex.steps} />
              <ExerciseCheckpoint check={ex.check} />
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
  );
}
