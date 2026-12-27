import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Calendar,
  ChevronLeft,
  Dumbbell,
  Home,
  LogOut,
  Moon,
  PanelLeft,
  PanelLeftClose,
  Search,
  Settings,
  Sun,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { MobileBottomNav, type MobileNavTab } from '@/components/MobileBottomNav';
import { PwaInstallBanner, PwaInstallDialog } from '@/components/pwa/PwaInstallGuide';
import {
  CommandSearchDialog,
  type CommandSearchItem,
} from '@/components/dashboard/CommandSearchDialog';
import { UserAvatar } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/AuthContext';
import { useDeviceMode } from '@/hooks/useDeviceMode';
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

const SIDEBAR_GROUPS = [
  {
    label: 'Home',
    items: [{ to: '/client', label: 'Dashboard', end: true }],
  },
  {
    label: 'Training',
    items: [
      { to: '/client/workouts', label: 'Workouts', end: false },
      { to: '/client/calendar', label: 'Calendar', end: false },
      { to: '/client/progress', label: 'Progress', end: false },
    ],
  },
] as const;

function getClientMobileBackMeta(pathname: string): { label: string; to: string } | null {
  if (/^\/client\/workouts\/history\/[^/]+/.test(pathname)) {
    return { label: 'Workout Summary', to: '/client/workouts' };
  }
  if (pathname === '/client/notifications') {
    return { label: 'Notifications', to: '/client' };
  }
  return null;
}

export function ClientLayout() {
  const { profile, signOut } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { isMobile } = useDeviceMode();
  const location = useLocation();
  const navigate = useNavigate();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [accountMenuOpen]);

  const isDashboardHome = location.pathname === '/client' || location.pathname === '/client/';

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    await signOut();
    navigate('/login', { replace: true });
  };

  const searchItems: CommandSearchItem[] = useMemo(
    () => [
      {
        id: 'client-home',
        label: 'Dashboard',
        description: 'Today’s workout, calendar, and goals',
        group: 'Navigation',
        icon: <Home className="size-3.5" />,
        onSelect: () => navigate('/client'),
      },
      {
        id: 'client-workouts',
        label: 'Workouts',
        description: 'Assigned plan and history',
        group: 'Navigation',
        icon: <Dumbbell className="size-3.5" />,
        onSelect: () => navigate('/client/workouts'),
      },
      {
        id: 'client-calendar',
        label: 'Calendar',
        description: 'Book and manage sessions',
        group: 'Navigation',
        icon: <Calendar className="size-3.5" />,
        onSelect: () => navigate('/client/calendar'),
      },
      {
        id: 'client-progress',
        label: 'Progress',
        description: 'Volume, strength progression, and PRs',
        group: 'Navigation',
        icon: <TrendingUp className="size-3.5" />,
        onSelect: () => navigate('/client/progress'),
      },
      {
        id: 'client-profile',
        label: 'Profile & Goals',
        description: 'Update goals, units, and preferences',
        group: 'Account',
        icon: <User className="size-3.5" />,
        onSelect: () => navigate('/client/profile'),
      },
    ],
    [navigate]
  );

  const renderSidebarBody = (onNavigate?: () => void) => (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="px-3 pb-3 pt-1">
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            setSearchOpen(true);
          }}
          className="flex w-full items-center justify-between gap-x-2 rounded-lg border border-line-2 bg-layer px-3 py-1.5 text-sm text-muted-foreground-1 shadow-2xs transition-colors hover:border-line-3 hover:text-foreground cursor-pointer"
        >
          <span className="flex items-center gap-x-2 truncate">
            <Search className="size-3.5 shrink-0 opacity-70" />
            <span>Search</span>
          </span>
          <kbd className="rounded border border-line-2 bg-background-1 px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted-foreground-1">
            ⌘ K
          </kbd>
        </button>
      </div>

      <nav
        aria-label="Client navigation"
        className="hs-scrollbar flex-1 overflow-y-auto px-3 pb-4"
      >
        {SIDEBAR_GROUPS.map((group, groupIdx) => (
          <div
            key={group.label}
            className={cn(
              groupIdx > 0 && 'mt-4 border-t border-sidebar-divider pt-4'
            )}
          >
            <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground-1">
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm transition-colors focus:outline-hidden',
                        isActive
                          ? 'bg-sidebar-nav-active font-medium text-foreground'
                          : 'text-sidebar-nav-foreground hover:bg-sidebar-nav-hover hover:text-foreground'
                      )
                    }
                  >
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-sidebar-divider px-3 py-3">
        <ul className="space-y-0.5">
          <li>
            <NavLink
              to="/client/notifications"
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm transition-colors',
                  isActive
                    ? 'bg-sidebar-nav-active font-medium text-foreground'
                    : 'text-sidebar-nav-foreground hover:bg-sidebar-nav-hover hover:text-foreground'
                )
              }
            >
              <span className="flex items-center gap-x-2">
                <Bell className="size-3.5 shrink-0" />
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="inline-flex items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold leading-none text-primary-foreground">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </NavLink>
          </li>
          <li>
            <NavLink
              to="/client/profile"
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-x-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors',
                  isActive
                    ? 'bg-sidebar-nav-active font-medium text-foreground'
                    : 'text-sidebar-nav-foreground hover:bg-sidebar-nav-hover hover:text-foreground'
                )
              }
            >
              <Settings className="size-3.5 shrink-0" />
              Profile &amp; Goals
            </NavLink>
          </li>
          <li>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex w-full items-center gap-x-2 rounded-lg px-2.5 py-1.5 text-sm text-sidebar-nav-foreground transition-colors hover:bg-sidebar-nav-hover hover:text-destructive cursor-pointer"
            >
              <LogOut className="size-3.5 shrink-0" />
              Sign out
            </button>
          </li>
        </ul>
      </div>
    </div>
  );

  // Dedicated Mobile Phone Shell matching the SpotMe Warm Stone / Terracotta Preline design
  if (isMobile) {
    const isLoggingWorkout = location.pathname.startsWith('/client/workouts/log/');
    const backMeta = getClientMobileBackMeta(location.pathname);

    const mobileTabs: MobileNavTab[] = CLIENT_TABS.map((tab) => ({
      type: 'link',
      to: tab.to,
      label: tab.label,
      icon: tab.icon,
      end: tab.end,
    }));

    return (
      <div className="flex min-h-dvh flex-col bg-background-1 text-foreground">
        {/* Compact Mobile Top Frame Bar (hidden during full-screen active workout logging) */}
        {!isLoggingWorkout && (
          <header className="sticky top-0 z-30 border-b border-navbar-line bg-navbar/95 backdrop-blur-md safe-top">
            <div className="flex h-16 items-center justify-between gap-2 px-3.5">
              {backMeta ? (
                <div className="flex min-w-0 items-center gap-1.5">
                  <Link
                    to={backMeta.to}
                    aria-label="Go back"
                    className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl text-foreground active:bg-sidebar-nav-active"
                  >
                    <ChevronLeft className="size-6" />
                  </Link>
                  <span className="truncate font-display text-lg font-extrabold tracking-tight text-foreground">
                    {backMeta.label}
                  </span>
                </div>
              ) : (
                <Link
                  to="/client"
                  aria-label="SpotMe Client Home"
                  className="inline-flex shrink-0 items-center gap-x-2.5 rounded-xl px-1 focus:outline-hidden"
                >
                  <BrandLogo
                    variant="icon"
                    size="md"
                    animateIcon
                    className="size-9 rounded-xl"
                  />
                  <span className="font-display text-lg font-extrabold tracking-tight text-foreground">
                    Spot<span className="text-primary">Me</span>
                  </span>
                </Link>
              )}

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Search"
                  className="inline-flex size-12 items-center justify-center rounded-2xl text-muted-foreground-2 active:bg-sidebar-nav-active active:text-foreground cursor-pointer"
                >
                  <Search className="size-5.5" />
                </button>
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  className="inline-flex size-12 items-center justify-center rounded-2xl text-muted-foreground-2 active:bg-sidebar-nav-active active:text-foreground cursor-pointer"
                >
                  {resolvedTheme === 'dark' ? (
                    <Sun className="size-5.5" />
                  ) : (
                    <Moon className="size-5.5" />
                  )}
                </button>
                <Link
                  to="/client/notifications"
                  aria-label="Notifications"
                  className="relative inline-flex size-12 items-center justify-center rounded-2xl text-muted-foreground-2 active:bg-sidebar-nav-active active:text-foreground"
                >
                  <Bell className="size-5.5" />
                  {unreadCount > 0 && (
                    <span className="absolute end-1.5 top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </Link>
              </div>
            </div>
          </header>
        )}

        {/* Dismissible Mobile PWA Install Banner (hidden during active workout logging) */}
        {!isLoggingWorkout && (
          <PwaInstallBanner onOpenGuide={() => setInstallGuideOpen(true)} />
        )}

        {/* Main Content Canvas */}
        <main
          className={cn(
            'flex-1 bg-card',
            isLoggingWorkout
              ? 'px-0 pt-0 pb-[calc(7rem+env(safe-area-inset-bottom))]'
              : isDashboardHome
                ? 'overflow-hidden pb-[calc(6.5rem+env(safe-area-inset-bottom))]'
                : 'px-4 pt-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))]'
          )}
        >
          <Outlet />
        </main>

        {/* Mobile Bottom Tab Navigation (hidden during active workout logging to prevent accidental taps) */}
        {!isLoggingWorkout && (
          <MobileBottomNav ariaLabel="Mobile client navigation" tabs={mobileTabs} />
        )}

        <CommandSearchDialog
          open={searchOpen}
          onOpenChange={setSearchOpen}
          items={searchItems}
          placeholder="Search workouts, calendar, or progress..."
        />
        <PwaInstallDialog open={installGuideOpen} onOpenChange={setInstallGuideOpen} />
      </div>
    );
  }

  // Existing Desktop & Tablet Layout (unchanged)
  return (
    <div className="flex min-h-dvh flex-col bg-background-1 text-foreground">
      {/* Slim Full-Width Top Frame Bar */}
      <header className="sticky top-0 z-30 flex h-13 shrink-0 items-center justify-between gap-x-3 bg-navbar px-3 sm:px-4 safe-top">
        <div className="flex items-center gap-x-1.5">
          <Link
            to="/client"
            aria-label="SpotMe Client Home"
            className="inline-flex shrink-0 items-center gap-x-2 rounded-lg pe-1 focus:outline-hidden"
          >
            <BrandLogo
              variant="icon"
              size="sm"
              animateIcon
              className="size-7.5 rounded-lg"
            />
            <span className="font-display text-[15px] font-extrabold tracking-tight text-foreground">
              Spot<span className="text-primary">Me</span>
            </span>
          </Link>

          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 1024) {
                setMobileMenuOpen(true);
              } else {
                setSidebarCollapsed((c) => !c);
              }
            }}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Toggle sidebar'}
            className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground-2 transition-colors hover:bg-sidebar-nav-active/70 hover:text-foreground cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelLeft className="size-4" />
            ) : (
              <PanelLeftClose className="size-4" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-x-1.5 sm:gap-x-2">
          <Link
            to="/client/workouts"
            className="hidden rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground-2 transition-colors hover:bg-sidebar-nav-active/60 hover:text-foreground md:inline-flex"
          >
            Workouts
          </Link>
          <Link
            to="/client/progress"
            className="hidden rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground-2 transition-colors hover:bg-sidebar-nav-active/60 hover:text-foreground md:inline-flex"
          >
            Progress
          </Link>

          <span className="hidden h-4 w-px bg-line-2 md:inline-block" aria-hidden="true" />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground-2 transition-colors hover:bg-sidebar-nav-active/70 hover:text-foreground cursor-pointer"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </button>

          <Link
            to="/client/notifications"
            aria-label="Notifications"
            className="relative inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground-2 transition-colors hover:bg-sidebar-nav-active/70 hover:text-foreground"
          >
            <Bell className="size-4" />
            {unreadCount > 0 && (
              <span className="absolute end-1 top-1 inline-flex size-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </Link>

          <div ref={accountMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setAccountMenuOpen((o) => !o)}
              aria-label="Account menu"
              aria-expanded={accountMenuOpen}
              className="inline-flex items-center rounded-full p-0.5 transition-opacity hover:opacity-90 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer"
            >
              <UserAvatar
                name={profile?.full_name ?? 'Client'}
                avatarUrl={profile?.avatar_url}
                size="sm"
                className="size-7.5 text-[11px]"
              />
            </button>

            {accountMenuOpen && (
              <div className="absolute end-0 top-full z-50 mt-1.5 w-56 rounded-xl border border-dropdown-line bg-dropdown py-1.5 shadow-lg">
                <div className="border-b border-dropdown-divider px-3.5 py-2">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {profile?.full_name ?? 'Client'}
                  </p>
                  <p className="truncate text-xs text-muted-foreground-1">{profile?.email}</p>
                </div>
                <div className="py-1">
                  <Link
                    to="/client/profile"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-x-2.5 px-3.5 py-2 text-sm text-dropdown-item-foreground hover:bg-dropdown-item-hover"
                  >
                    <User className="size-4 text-muted-foreground-1" />
                    Profile &amp; Goals
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-x-2.5 px-3.5 py-2 text-left text-sm text-dropdown-item-foreground hover:bg-dropdown-item-hover hover:text-destructive cursor-pointer"
                  >
                    <LogOut className="size-4 text-muted-foreground-1" />
                    Sign out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex min-h-0 flex-1">
        {!sidebarCollapsed && (
          <aside
            aria-label="Sidebar"
            className="sticky top-13 hidden h-[calc(100dvh-3.25rem)] w-56 shrink-0 bg-sidebar lg:flex lg:flex-col"
          >
            {renderSidebarBody()}
          </aside>
        )}

        {mobileMenuOpen && (
          <div
            className="hs-overlay open fixed inset-0 z-70 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex w-68 max-w-[82vw] flex-col border-e border-sidebar-line bg-sidebar shadow-xl">
              <div className="flex h-13 items-center justify-between px-4">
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
              {renderSidebarBody(() => setMobileMenuOpen(false))}
            </div>
          </div>
        )}

        <div
          className={cn(
            'flex min-w-0 flex-1 flex-col pb-16 md:pb-0 lg:pb-2.5 lg:pe-2.5',
            sidebarCollapsed && 'lg:ps-2.5'
          )}
        >
          <main
            className={cn(
              'flex-1 border-t border-card-line bg-card shadow-2xs lg:rounded-2xl lg:border',
              isDashboardHome ? 'overflow-hidden' : 'px-4 py-6 sm:px-6 lg:px-8'
            )}
          >
            {isDashboardHome ? (
              <Outlet />
            ) : (
              <div className="mx-auto w-full max-w-5xl">
                <Outlet />
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile client navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-navbar-line bg-card/95 backdrop-blur-md md:hidden safe-bottom"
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
                  isActive ? 'font-semibold text-primary' : 'text-muted-foreground-1'
                )
              }
            >
              <Icon className="size-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      <CommandSearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        items={searchItems}
        placeholder="Search workouts, calendar, or progress..."
      />
    </div>
  );
}
