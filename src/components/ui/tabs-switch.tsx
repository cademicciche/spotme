import * as React from 'react';
import { cn } from '@/lib/utils';

interface TabsContextValue {
  value: string;
  setValue: (next: string) => void;
  baseId: string;
}

const TabsContext = React.createContext<TabsContextValue | null>(null);

function useTabsContext() {
  const ctx = React.useContext(TabsContext);
  if (!ctx) throw new Error('Tabs components must be rendered inside <Tabs>');
  return ctx;
}

export interface TabsProps extends React.HTMLAttributes<HTMLDivElement> {
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
}

export function Tabs({
  defaultValue = '',
  value: controlledValue,
  onValueChange,
  className,
  children,
  ...props
}: TabsProps) {
  const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue);
  const isControlled = controlledValue !== undefined;
  const value = isControlled ? controlledValue : uncontrolledValue;
  const baseId = React.useId();

  const setValue = React.useCallback(
    (next: string) => {
      if (!isControlled) setUncontrolledValue(next);
      onValueChange?.(next);
    },
    [isControlled, onValueChange]
  );

  return (
    <TabsContext.Provider value={{ value, setValue, baseId }}>
      <div className={cn('w-full', className)} {...props}>
        {children}
      </div>
    </TabsContext.Provider>
  );
}

export function TabsList({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="tablist"
      aria-orientation="horizontal"
      className={cn(
        'inline-flex items-center gap-x-1 rounded-lg bg-surface p-1 text-muted-foreground-1 mobile:flex mobile:w-full mobile:flex-nowrap mobile:overflow-x-auto mobile:rounded-xl mobile:p-1.5 no-scrollbar',
        className
      )}
      {...props}
    />
  );
}

export interface TabsTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
}

export function TabsTrigger({ value, className, onClick, ...props }: TabsTriggerProps) {
  const { value: activeValue, setValue, baseId } = useTabsContext();
  const isActive = activeValue === value;

  return (
    <button
      type="button"
      role="tab"
      id={`${baseId}-tab-${value}`}
      aria-selected={isActive}
      aria-controls={`${baseId}-panel-${value}`}
      data-state={isActive ? 'active' : 'inactive'}
      onClick={(e) => {
        onClick?.(e);
        setValue(value);
      }}
      className={cn(
        'inline-flex items-center justify-center gap-x-2 whitespace-nowrap rounded-md px-3.5 py-2 text-sm font-medium transition-all focus:outline-hidden cursor-pointer mobile:min-h-12 mobile:flex-1 mobile:rounded-xl mobile:px-4 mobile:py-3 mobile:text-[15px] mobile:font-bold',
        isActive
          ? 'bg-layer text-primary shadow-2xs font-semibold'
          : 'text-muted-foreground-1 hover:text-foreground',
        className
      )}
      {...props}
    />
  );
}

export interface TabsContentProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string;
}

export function TabsContent({ value, className, ...props }: TabsContentProps) {
  const { value: activeValue, baseId } = useTabsContext();
  if (activeValue !== value) return null;

  return (
    <div
      role="tabpanel"
      id={`${baseId}-panel-${value}`}
      aria-labelledby={`${baseId}-tab-${value}`}
      className={cn('mt-4 focus:outline-hidden', className)}
      {...props}
    />
  );
}

export interface SwitchProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}

export function Switch({
  checked = false,
  onCheckedChange,
  disabled,
  className,
  id,
  'aria-label': ariaLabel,
  ...props
}: SwitchProps) {
  const autoId = React.useId();
  const inputId = id ?? autoId;

  return (
    <label
      htmlFor={inputId}
      className={cn(
        'relative inline-block h-6 w-11 shrink-0 cursor-pointer mobile:h-7 mobile:w-13',
        disabled && 'pointer-events-none opacity-50',
        className
      )}
    >
      <input
        id={inputId}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onCheckedChange?.(e.target.checked)}
        className="peer sr-only"
        {...props}
      />
      <span className="absolute inset-0 rounded-full bg-surface-1 transition-colors duration-200 ease-in-out peer-checked:bg-primary-checked peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40 peer-focus-visible:ring-offset-2" />
      <span className="absolute start-0.5 top-1/2 size-5 -translate-y-1/2 rounded-full bg-switch shadow-xs transition-transform duration-200 ease-in-out peer-checked:translate-x-full mobile:size-6" />
    </label>
  );
}
