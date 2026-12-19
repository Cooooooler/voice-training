import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/cn';
import type { Exercise } from '@vt/shared';
import { ChevronDown, CircleAlert } from 'lucide-react';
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
    <ol
      {...props}
      className={cn(
        'm-0 flex list-disc flex-col gap-[2px] pl-5 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed',
        className,
      )}
    >
      {steps.map((s) => (
        <li key={s}>{s}</li>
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
  return (
    <div
      {...props}
      className={cn(
        'mt-2 rounded-lg bg-muted px-[10px] py-[6px] text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground',
        className,
      )}
      style={style}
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
    <Collapsible className="mt-[2px]">
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="group h-7 gap-1 px-1.5 text-[calc(13px*var(--vt-font-scale,1))] font-normal text-muted-foreground hover:text-foreground"
        >
          <span>做法（{ex.steps.length} 步）</span>
          <ChevronDown
            data-icon="inline-end"
            className="transition-transform duration-(--vt-dur-state) ease-out group-data-[state=open]:rotate-180"
            aria-hidden="true"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-2">
        <ExerciseSteps steps={ex.steps} />
        <ExerciseCheckpoint check={ex.check} />
        {ex.caution ? (
          <Alert
            variant="destructive"
            className="mt-2 px-3 py-2 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed"
          >
            <CircleAlert className="size-4" aria-hidden="true" />
            <AlertDescription className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-destructive">
              {'注意：' + ex.caution}
            </AlertDescription>
          </Alert>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
