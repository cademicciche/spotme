import { useId } from 'react';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  variant?: 'icon' | 'wordmark' | 'lockup';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Set true when rendering on a dark background surface so the navy/white wordmark stays legible */
  onDarkSurface?: boolean;
  /** Plays a one-time entrance animation on the logo icon when mounted on initial load */
  animateIcon?: boolean;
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
function AnimatedBrandIcon({ className }: { className?: string }) {
  const clipId = useId().replace(/:/g, '');

  return (
    <svg
      viewBox="0 0 100 100"
      role="img"
      aria-label="SpotMe icon"
      className={cn('shrink-0 rounded-[22%] select-none', className)}
    >
      <defs>
        <clipPath id={`spotme-icon-clip-${clipId}`}>
          <rect width="100" height="100" rx="22" />
        </clipPath>
      </defs>
      <rect width="100" height="100" rx="22" fill="#E7480E" />
      <g clipPath={`url(#spotme-icon-clip-${clipId})`}>
        {/* Barbell (eyes) drops in from the top of the logo */}
        <g className="spotme-barbell-drop">
          <rect x="12.8" y="37.6" width="74.4" height="4.8" rx="2.4" fill="#FFFFFF" />
          <rect x="22.7" y="25.4" width="8.1" height="29.4" rx="2.4" fill="#FFFFFF" />
          <rect x="32.6" y="30.2" width="4.7" height="19.6" rx="1.6" fill="#FFFFFF" />
          <rect x="62.7" y="30.2" width="4.7" height="19.6" rx="1.6" fill="#FFFFFF" />
          <rect x="69.2" y="25.4" width="8.1" height="29.4" rx="2.4" fill="#FFFFFF" />
        </g>
        {/* Smile arc draws after the barbell lands */}
        <path
          d="M 30 61.6 Q 50 81.2 70 61.6"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="5.5"
          strokeLinecap="round"
          pathLength={1}
          className="spotme-smile-draw"
        />
      </g>
    </svg>
  );
}

export function BrandLogo({
  variant = 'wordmark',
  size = 'md',
  onDarkSurface = false,
  animateIcon = false,
  className,
}: BrandLogoProps) {
  if (variant === 'icon') {
    if (animateIcon) {
      return <AnimatedBrandIcon className={cn(iconSizes[size], className)} />;
    }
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
        {animateIcon ? (
          <AnimatedBrandIcon className={iconSizes[size]} />
        ) : (
          <img
            src="/branding/splash-logo.webp"
            alt="SpotMe icon"
            className={cn('shrink-0 rounded-[22%] object-cover', iconSizes[size])}
          />
        )}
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
