import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { cn, getInitials } from '@/lib/utils';
import { Button } from '@/components/ui/button';

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-surface', className)} />;
}

export function UserAvatar({
  name,
  avatarUrl,
  size = 'md',
  className,
}: {
  name: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    setFailedUrl(null);
  }, [avatarUrl]);

  const sizes = {
    sm: 'size-8 text-xs',
    md: 'size-10 text-sm',
    lg: 'size-14 text-base',
    xl: 'size-20 text-xl',
  };

  if (avatarUrl && failedUrl !== avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        onError={() => setFailedUrl(avatarUrl)}
        className={cn(
          'shrink-0 rounded-full border border-layer-line object-cover shadow-2xs',
          sizes[size],
          className
        )}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary/10 font-semibold text-primary',
        sizes[size],
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-line-3 bg-card px-6 py-10 text-center',
        className
      )}
    >
      {icon && (
        <div className="mb-3 inline-flex size-12 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary">
          {icon}
        </div>
      )}
      <h3 className="text-base font-bold text-foreground">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground-1">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Could not load data',
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-xl border border-red-500/25 bg-red-500/10 px-6 py-10 text-center"
    >
      <div className="mb-3 inline-flex size-11 items-center justify-center rounded-lg bg-red-500/15 text-destructive">
        <AlertTriangle className="size-5" />
      </div>
      <h3 className="text-base font-bold text-foreground">{title}</h3>
      {message && <p className="mt-1 max-w-md text-sm text-muted-foreground-1">{message}</p>}
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw className="size-4" /> Try again
        </Button>
      )}
    </div>
  );
}

export function Alert({
  variant = 'primary',
  icon,
  title,
  children,
  className,
}: {
  variant?: 'primary' | 'destructive' | 'warning' | 'success';
  icon?: ReactNode;
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const styles = {
    primary: 'border-primary/25 bg-primary/10 text-foreground',
    destructive: 'border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300',
    warning: 'border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200',
    success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
  };

  return (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-3 rounded-lg border p-4 text-sm',
        styles[variant],
        className
      )}
    >
      {icon && <div className="mt-0.5 shrink-0">{icon}</div>}
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-line-2 pb-5 sm:flex-row sm:items-center sm:justify-between mobile:mb-4 mobile:pb-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground mobile:text-[22px]">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground-1 mobile:text-[13px]">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 mobile:grid mobile:grid-cols-2 mobile:gap-2 mobile:[&>*:only-child]:col-span-2 mobile:[&>*:first-child:nth-last-child(3)]:col-span-2 mobile:[&>a]:w-full mobile:[&>button]:w-full mobile:[&>select]:w-full">
          {actions}
        </div>
      )}
    </div>
  );
}
