import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-primary-soft text-primary',
        solid: 'bg-primary text-primary-foreground',
        secondary: 'bg-muted text-foreground',
        outline: 'border border-border text-muted-foreground',
        success: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400',
        warning: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
        destructive: 'bg-red-500/12 text-red-700 dark:text-red-400',
        navy: 'bg-navy-900 text-white dark:bg-slate-200 dark:text-navy-900',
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
