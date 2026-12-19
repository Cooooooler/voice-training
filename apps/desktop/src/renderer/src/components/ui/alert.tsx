import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { SketchLayer } from '@/components/ui/sketch';

const alertVariants = cva(
  'vt-sketch-host relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border-0 px-4 py-3 text-sm has-[>svg:not(.vt-sketch-svg)]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg:not(.vt-sketch-svg)]:gap-x-3 [&>svg:not(.vt-sketch-svg)]:size-4 [&>svg:not(.vt-sketch-svg)]:translate-y-0.5 [&>svg:not(.vt-sketch-svg)]:text-current',
  {
    variants: {
      variant: {
        default: 'vt-sketch-ink-border bg-card text-card-foreground',
        destructive:
          'vt-sketch-ink-danger bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 [&>svg:not(.vt-sketch-svg)]:text-current',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

function Alert({
  className,
  variant,
  children,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      <SketchLayer shape="rect" radius={8} roughness={1.05} inset={1.5} />
      {children}
    </div>
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        'col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight',
        className,
      )}
      {...props}
    />
  );
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        'col-start-2 grid justify-items-start gap-1 text-sm text-muted-foreground [&_p]:leading-relaxed',
        className,
      )}
      {...props}
    />
  );
}

export { Alert, AlertDescription, AlertTitle };
