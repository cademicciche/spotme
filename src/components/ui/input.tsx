import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      className={cn(
        'block w-full rounded-lg border border-input bg-layer py-2.5 px-3.5 text-sm text-foreground shadow-2xs placeholder:text-muted-foreground-1 focus:border-primary-focus focus:ring-2 focus:ring-primary/20 focus:outline-hidden disabled:pointer-events-none disabled:opacity-50 mobile:h-[52px] mobile:rounded-2xl mobile:px-4 mobile:text-base',
        className
      )}
      ref={ref}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    className={cn(
      'block min-h-[88px] w-full rounded-lg border border-input bg-layer py-2.5 px-3.5 text-sm text-foreground shadow-2xs placeholder:text-muted-foreground-1 focus:border-primary-focus focus:ring-2 focus:ring-primary/20 focus:outline-hidden disabled:pointer-events-none disabled:opacity-50 mobile:min-h-[104px] mobile:rounded-xl mobile:px-4 mobile:py-3 mobile:text-base',
      className
    )}
    ref={ref}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn('block text-sm font-medium leading-snug text-foreground mobile:text-[15px]', className)}
    {...props}
  />
));
Label.displayName = 'Label';

export const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'block w-full rounded-lg border border-select-line bg-select py-2.5 ps-3.5 pe-9 text-sm text-foreground shadow-2xs focus:border-primary-focus focus:ring-2 focus:ring-primary/20 focus:outline-hidden disabled:pointer-events-none disabled:opacity-50 mobile:h-[52px] mobile:rounded-2xl mobile:ps-4 mobile:text-base',
      className
    )}
    {...props}
  />
));
NativeSelect.displayName = 'NativeSelect';
