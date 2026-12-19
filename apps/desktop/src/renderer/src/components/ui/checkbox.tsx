import { SketchLayer, sketchCheckPath } from '@/components/ui/sketch';
import { cn } from '@/lib/utils';
import { Checkbox as CheckboxPrimitive } from 'radix-ui';
import * as React from 'react';

const CHECK_PATH = sketchCheckPath(12, 12);

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'vt-sketch-host vt-sketch-ink-border peer size-4 shrink-0 cursor-pointer rounded-[4px] border-0 bg-transparent outline-none focus-visible:ring-0 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-0 data-[state=checked]:border-primary data-[state=checked]:text-primary-foreground',
        className,
      )}
      {...props}
    >
      <SketchLayer shape="rect" radius={3} roughness={0.8} inset={0.75} wash />
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current"
      >
        <svg
          aria-hidden="true"
          focusable="false"
          className="vt-sketch-check-svg size-3.5"
          viewBox="0 0 12 12"
        >
          <path className="vt-sketch-check" d={CHECK_PATH} />
        </svg>
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
