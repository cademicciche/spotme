import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Calendar,
  ClipboardList,
  Dumbbell,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/hooks/useTheme';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/trainer', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/trainer/clients', label: 'Clients', icon: Users, end: false },
  { to: '/trainer/plans', label: 'Plans', icon: ClipboardList, end: false },
  { to: '/trainer/exercises', label: 'Exercise Library', icon: Dumbbell, end: false },
  { to: '/trainer/calendar', label: 'Calendar', icon: Calendar, end: false },
  { to: '/trainer/analytics', label: 'Analytics', icon: BarChart3, end: false },
  { to: '/trainer/notifications', label: 'Notifications', icon: Bell, end: false },
  { to: '/trainer/settings', label: 'Settings', icon: Settings, end: false },
] as const;

export function TrainerLayout() {
  const { profile, signOut } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { data: unreadCount = 0 } = useQuery({
    queryKey: ['unread-notifications-count', profile?.id],
    enabled: Boolean(profile?.id),
    refetchInterval: 30_000,
    queryFn: async () => {
      const { count } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', profile!.id)
        .is('read_at', null);
      return count ?? 0;
    },
  });

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const renderNavLinks = (onSelect?: () => void) => (
    <nav
      className="hs-scrollbar flex flex-1 flex-col gap-y-1 overflow-y-auto px-3 py-4"
      aria-label="Trainer navigation"
    >
      <ul className="flex flex-col space-y-1">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              onClick={onSelect}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between gap-x-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus:outline-hidden',
                  isActive
                    ? 'bg-sidebar-nav-active font-semibold text-primary'
                    : 'text-sidebar-nav-foreground hover:bg-sidebar-nav-hover hover:text-foreground focus:bg-sidebar-nav-focus'
                )
              }
            >
              <span className="flex items-center gap-x-3">
                <Icon className="size-4 shrink-0" />
                {label}
              </span>
              {label === 'Notifications' && unreadCount > 0 && (
                <span className="inline-flex items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold leading-none text-primary-foreground">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );

  return (
    <div className="flex min-h-dvh bg-background-1 text-foreground">
      {/* Preline Desktop Application Sidebar */}
      <aside
        aria-label="Sidebar"
        className="sticky top-0 hidden h-dvh w-64 shrink-0 border-e border-sidebar-line bg-sidebar lg:flex lg:flex-col"
      >
        <div className="flex h-16 items-center border-b border-sidebar-divider px-5">
          <Link to="/trainer" className="focus:outline-hidden">
            <BrandLogo variant="lockup" size="sm" />
          </Link>
        </div>

        {renderNavLinks()}

        <div className="border-t border-sidebar-divider p-3">
          <div className="flex items-center gap-x-3 rounded-lg px-2 py-2">
            <UserAvatar
              name={profile?.full_name ?? 'Trainer'}
              avatarUrl={profile?.avatar_url}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">{profile?.full_name}</p>
              <p className="truncate text-xs text-muted-foreground-1">Trainer</p>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="size-4" />
              ) : (
                <Moon className="size-4" />
              )}
            </Button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleSignOut}
            className="mt-1 w-full justify-start text-muted-foreground-1 hover:text-destructive"
          >
            <LogOut className="size-4" /> Sign out
          </Button>
        </div>
      </aside>

      {/* Preline Mobile Offcanvas Sidebar */}
      {mobileMenuOpen && (
        <div
          className="hs-overlay open fixed inset-0 z-70 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-72 max-w-[82vw] flex-col border-e border-sidebar-line bg-sidebar shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-sidebar-divider px-4">
              <BrandLogo variant="lockup" size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex size-8 items-center justify-center rounded-full bg-surface text-surface-foreground hover:bg-surface-hover cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            {renderNavLinks(() => setMobileMenuOpen(false))}
            <div className="border-t border-sidebar-divider p-4">
              <Button
                variant="outline"
                size="sm"
                onClick={handleSignOut}
                className="w-full justify-center"
              >
                <LogOut className="size-4" /> Sign out
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Preline Mobile Top Navbar */}
        <header className="sticky top-0 z-30 flex h-15 items-center justify-between border-b border-navbar-line bg-navbar/95 px-4 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-x-2.5">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="size-4" />
            </Button>
            <Link to="/trainer">
              <BrandLogo variant="lockup" size="sm" />
            </Link>
          </div>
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
              to="/trainer/notifications"
              className="relative inline-flex size-8.5 items-center justify-center rounded-lg text-foreground hover:bg-navbar-nav-hover"
              aria-label="Notifications"
            >
              <Bell className="size-4" />
              {unreadCount > 0 && (
                <span className="absolute end-1.5 top-1.5 flex size-2 rounded-full bg-primary" />
              )}
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
