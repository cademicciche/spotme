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
    <div className="flex min-h-dvh flex-col bg-background-1 text-foreground">
      {/* Preline Sticky Header Navbar */}
      <header className="sticky top-0 z-30 border-b border-navbar-line bg-navbar/95 backdrop-blur-md safe-top">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/client" className="flex items-center gap-x-2 focus:outline-hidden">
            <BrandLogo variant="lockup" size="sm" />
          </Link>

          {/* Desktop Horizontal Nav */}
          <nav className="hidden items-center gap-x-1 md:flex" aria-label="Client navigation">
            {CLIENT_TABS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-x-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus:outline-hidden',
                    isActive
                      ? 'bg-navbar-nav-active font-semibold text-primary'
                      : 'text-navbar-nav-foreground hover:bg-navbar-nav-hover hover:text-foreground'
                  )
                }
              >
                <Icon className="size-4" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-x-1.5">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={toggleTheme}
              aria-label="Toggle theme"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="size-4" />
              ) : (
                <Moon className="size-4" />
              )}
            </Button>
            <Link
              to="/client/notifications"
              className="relative inline-flex size-8.5 items-center justify-center rounded-lg text-foreground hover:bg-navbar-nav-hover"
              aria-label="Notifications"
            >
              <Bell className="size-4" />
              {unreadCount > 0 && (
                <span className="absolute end-1 top-1 inline-flex size-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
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
        className="fixed inset-x-0 bottom-0 z-40 border-t border-navbar-line bg-navbar/95 backdrop-blur-md md:hidden safe-bottom"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {CLIENT_TABS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors',
                  isActive ? 'font-semibold text-primary' : 'text-navbar-nav-foreground'
                )
              }
            >
              <Icon className="size-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
