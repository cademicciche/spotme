import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-x-1.5 rounded-full py-0.5 px-2.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-primary/10 text-primary',
        solid: 'bg-primary text-primary-foreground',
        secondary: 'bg-surface text-surface-foreground',
        outline: 'border border-layer-line bg-layer text-muted-foreground-2 shadow-2xs',
        success: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
        warning: 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
        destructive: 'bg-red-500/12 text-red-700 dark:bg-red-500/15 dark:text-red-400',
        navy: 'bg-inverse text-foreground-inverse',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
