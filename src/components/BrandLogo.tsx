import { cn } from '@/lib/utils';

interface BrandLogoProps {
  variant?: 'icon' | 'wordmark' | 'lockup';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Set true when rendering on a dark background surface so the navy/white wordmark stays legible */
  onDarkSurface?: boolean;
  className?: string;
}

const iconSizes = {
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-12 w-12',
  xl: 'h-16 w-16',
};

const wordmarkHeights = {
  sm: 'h-5',
  md: 'h-6',
  lg: 'h-8',
  xl: 'h-10',
};

/**
 * Official SpotMe branding component using the supplied brand assets:
 * - /branding/splash-logo.webp (orange rounded-square smiling dumbbell icon)
 * - /branding/splash-wordmark.webp (navy "Spot" + orange "Me" wordmark on white background)
 *
 * Because splash-wordmark.webp has a solid white background and navy lettering,
 * dark mode or dark surfaces automatically wrap it in a crisp white pill container.
 */
export function BrandLogo({
  variant = 'wordmark',
  size = 'md',
  onDarkSurface = false,
  className,
}: BrandLogoProps) {
  if (variant === 'icon') {
    return (
      <img
        src="/branding/splash-logo.webp"
        alt="SpotMe icon"
        className={cn(
          'shrink-0 rounded-[22%] object-cover select-none',
          iconSizes[size],
          className
        )}
      />
    );
  }

  if (variant === 'lockup') {
    return (
      <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
        <img
          src="/branding/splash-logo.webp"
          alt="SpotMe icon"
          className={cn('shrink-0 rounded-[22%] object-cover', iconSizes[size])}
        />
        <span
          className={cn(
            'inline-flex items-center rounded-lg px-2 py-1 transition-colors',
            onDarkSurface ? 'bg-white shadow-xs' : 'bg-white dark:bg-white'
          )}
        >
          <img
            src="/branding/splash-wordmark.webp"
            alt="SpotMe"
            className={cn('w-auto object-contain', wordmarkHeights[size])}
          />
        </span>
      </div>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-lg px-2 py-1 select-none',
        onDarkSurface ? 'bg-white shadow-xs' : 'bg-white dark:bg-white',
        className
      )}
    >
      <img
        src="/branding/splash-wordmark.webp"
        alt="SpotMe"
        className={cn('w-auto object-contain', wordmarkHeights[size])}
      />
    </span>
  );
}
