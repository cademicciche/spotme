import type { ComponentType } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';

export interface MobileNavLinkTab {
  type: 'link';
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  end?: boolean;
  badgeCount?: number;
}

export interface MobileNavButtonTab {
  type: 'button';
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  isActive: boolean;
  badgeCount?: number;
  onClick: () => void;
}

export type MobileNavTab = MobileNavLinkTab | MobileNavButtonTab;

interface MobileBottomNavProps {
  ariaLabel: string;
  tabs: MobileNavTab[];
}

export function MobileBottomNav({ ariaLabel, tabs }: MobileBottomNavProps) {
  return (
    <nav
      aria-label={ariaLabel}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-navbar-line bg-card/95 backdrop-blur-lg shadow-[0_-4px_20px_rgba(23,22,20,0.06)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.35)] safe-bottom"
    >
      <div
        className="mx-auto grid max-w-lg px-1 pt-1"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      >
        {tabs.map((tab) => {
          if (tab.type === 'button') {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={tab.onClick}
                aria-current={tab.isActive ? 'page' : undefined}
                className={cn(
                  'group flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-xs font-bold transition-all active:scale-95 cursor-pointer',
                  tab.isActive ? 'text-primary' : 'text-muted-foreground-1'
                )}
              >
                <span
                  className={cn(
                    'relative flex h-8 w-14 items-center justify-center rounded-full transition-colors',
                    tab.isActive ? 'bg-primary/14 text-primary' : 'group-active:bg-surface'
                  )}
                >
                  <Icon className="size-6" />
                  {tab.badgeCount != null && tab.badgeCount > 0 && (
                    <span
                      aria-label={`${tab.badgeCount} unread`}
                      className="absolute end-2 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground"
                    >
                      {tab.badgeCount > 9 ? '9+' : tab.badgeCount}
                    </span>
                  )}
                </span>
                <span className="leading-none">{tab.label}</span>
              </button>
            );
          }

          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                cn(
                  'group flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-xs font-bold transition-all active:scale-95',
                  isActive ? 'text-primary' : 'text-muted-foreground-1'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      'relative flex h-8 w-14 items-center justify-center rounded-full transition-colors',
                      isActive ? 'bg-primary/14 text-primary' : 'group-active:bg-surface'
                    )}
                  >
                    <Icon className="size-6" />
                    {tab.badgeCount != null && tab.badgeCount > 0 && (
                      <span
                        aria-label={`${tab.badgeCount} unread`}
                        className="absolute end-2 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground"
                      >
                        {tab.badgeCount > 9 ? '9+' : tab.badgeCount}
                      </span>
                    )}
                  </span>
                  <span className="leading-none">{tab.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
