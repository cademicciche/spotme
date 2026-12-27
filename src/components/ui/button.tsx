import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-x-2 whitespace-nowrap rounded-lg text-sm font-medium border transition-all focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none disabled:opacity-50 cursor-pointer mobile:active:scale-[0.98]',
  {
    variants: {
      variant: {
        default:
          'bg-primary border-primary-line text-primary-foreground shadow-2xs hover:bg-primary-hover focus:bg-primary-focus active:bg-primary-active',
        secondary:
          'bg-surface border-surface-line text-surface-foreground hover:bg-surface-hover focus:bg-surface-focus active:bg-surface-active',
        outline:
          'bg-layer border-layer-line text-layer-foreground shadow-2xs hover:bg-layer-hover focus:bg-layer-focus active:bg-layer-active',
        ghost:
          'border-transparent text-foreground hover:bg-muted-hover focus:bg-muted-focus active:bg-muted-active',
        soft:
          'border-transparent bg-primary/10 text-primary hover:bg-primary/20 focus:bg-primary/20',
        destructive:
          'bg-destructive border-transparent text-destructive-foreground shadow-2xs hover:bg-destructive-hover focus:bg-destructive-focus',
      },
      size: {
        default: 'py-2.5 px-4 mobile:min-h-[52px] mobile:rounded-2xl mobile:px-5 mobile:text-base mobile:font-bold',
        sm: 'py-1.5 px-3 text-xs mobile:min-h-12 mobile:rounded-xl mobile:px-4 mobile:text-[15px] mobile:font-semibold',
        lg: 'py-3 px-5 text-sm font-semibold mobile:min-h-14 mobile:rounded-2xl mobile:px-6 mobile:text-base mobile:font-extrabold',
        icon: 'size-10 p-0 mobile:size-12 mobile:rounded-2xl',
        'icon-sm': 'size-8.5 p-0 mobile:size-12 mobile:rounded-2xl',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, children, ...props }, ref) => {
    const classes = cn(buttonVariants({ variant, size }), className);

    if (asChild && React.isValidElement<Record<string, unknown>>(children)) {
      const childClassName =
        typeof children.props.className === 'string' ? children.props.className : undefined;
      return React.cloneElement(children, {
        ...props,
        className: cn(classes, childClassName),
      });
    }

    return (
      <button type={props.type ?? 'button'} className={classes} ref={ref} {...props}>
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';
