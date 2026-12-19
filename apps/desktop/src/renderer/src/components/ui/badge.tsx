import { SketchLayer } from '@/components/ui/sketch';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import * as React from 'react';

const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1 rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      variant: {
        default:
          'vt-sketch-host vt-sketch-solid vt-sketch-fill-primary border-transparent bg-primary text-primary-foreground',
        secondary:
          'vt-sketch-host vt-sketch-fill-secondary vt-sketch-ink-border border-transparent bg-secondary text-secondary-foreground',
        destructive:
          'vt-sketch-host vt-sketch-solid vt-sketch-fill-destructive border-transparent bg-destructive text-white',
        outline:
          'vt-sketch-host vt-sketch-ink-border border-transparent text-foreground',
        ghost:
          'vt-sketch-host vt-sketch-ink-muted border-transparent text-muted-foreground',
        link: 'text-primary underline-offset-4 [a&]:hover:underline',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

function Badge({
  className,
  variant = 'default',
  asChild = false,
  children,
  ...props
}: React.ComponentProps<'span'> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span';

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    >
      {!asChild && variant !== 'link' ? (
        <SketchLayer
          shape="rect"
          radius={999}
          roughness={0.85}
          inset={1}
          wash
        />
      ) : null}
      {children}
    </Comp>
  );
}

export { Badge, badgeVariants };
