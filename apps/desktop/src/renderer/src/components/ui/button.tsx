import { SketchLayer } from '@/components/ui/sketch';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import * as React from 'react';

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          'vt-sketch-host vt-sketch-solid vt-sketch-fill-primary text-primary-foreground hover:text-primary-foreground',
        destructive:
          'vt-sketch-host vt-sketch-solid vt-sketch-fill-destructive text-white hover:text-white',
        outline:
          'vt-sketch-host vt-sketch-hover vt-sketch-ink-border bg-background text-foreground hover:bg-transparent',
        secondary:
          'vt-sketch-host vt-sketch-hover vt-sketch-fill-secondary vt-sketch-ink-border bg-secondary text-secondary-foreground',
        ghost:
          'vt-sketch-host vt-sketch-hover vt-sketch-ink-muted bg-transparent text-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-4 py-2 has-[>svg]:px-3',
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: 'h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5',
        lg: 'h-10 rounded-md px-6 has-[>svg]:px-4',
        icon: 'size-9',
        'icon-xs': "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'size-8',
        'icon-lg': 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  children,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : 'button';

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }), 'vt-press')}
      {...props}
    >
      {!asChild && variant !== 'link' ? (
        <SketchLayer
          shape="rect"
          radius={8}
          roughness={variant === 'ghost' ? 0.75 : 1}
          interactive
          wash
        />
      ) : null}
      {children}
    </Comp>
  );
}

export { Button, buttonVariants };
