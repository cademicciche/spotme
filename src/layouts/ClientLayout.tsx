import { useEffect } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Bell, Calendar, Dumbbell, Home, Moon, Sun, TrendingUp, User } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';
import { useNotificationsStore } from '@/stores';

const CLIENT_TABS = [
  { to: '/client', label: 'Home', icon: Home, end: true },
  { to: '/client/workouts', label: 'Workouts', icon: Dumbbell, end: false },
  { to: '/client/calendar', label: 'Calendar', icon: Calendar, end: false },
  { to: '/client/progress', label: 'Progress', icon: TrendingUp, end: false },
  { to: '/client/profile', label: 'Profile', icon: User, end: false },
] as const;

export function ClientLayout() {
  const { profile } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();

  const unreadCount = useNotificationsStore((s) => s.unreadCount);
  const fetchUnreadCount = useNotificationsStore((s) => s.fetchUnreadCount);

  useEffect(() => {
    const userId = profile?.id;
    if (!userId) return;
    fetchUnreadCount(userId).catch(() => {});
    const id = window.setInterval(() => {
      fetchUnreadCount(userId).catch(() => {});
    }, 30_000);
    return () => window.clearInterval(id);
  }, [profile?.id, fetchUnreadCount]);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-md safe-top">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/client" className="flex items-center gap-2">
            <BrandLogo variant="lockup" size="sm" />
          </Link>

          {/* Desktop Horizontal Nav */}
          <nav className="hidden items-center gap-1 md:flex" aria-label="Client navigation">
            {CLIENT_TABS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors',
                    isActive
                      ? 'bg-primary-soft text-primary'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  )
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={toggleTheme}
              aria-label="Toggle theme"
            >
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Link
              to="/client/notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl text-foreground hover:bg-muted"
              aria-label="Notifications"
            >
              <Bell className="h-4.5 w-4.5" />
              {unreadCount > 0 && (
                <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-5 sm:px-6 md:pb-10">
        <Outlet />
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile client navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-card/95 backdrop-blur-md md:hidden safe-bottom"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {CLIENT_TABS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-semibold transition-colors',
                  isActive ? 'text-primary' : 'text-muted-foreground'
                )
              }
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
