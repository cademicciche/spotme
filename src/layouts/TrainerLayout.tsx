import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Dumbbell,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Moon,
  MoreHorizontal,
  PanelLeft,
  PanelLeftClose,
  PlusCircle,
  Search,
  Settings,
  Smartphone,
  Sun,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { MobileBottomNav, type MobileNavTab } from '@/components/MobileBottomNav';
import { PwaInstallBanner, PwaInstallDialog } from '@/components/pwa/PwaInstallGuide';
import {
  CommandSearchDialog,
  type CommandSearchItem,
} from '@/components/dashboard/CommandSearchDialog';
import {
  TopbarBreadcrumbSelector,
  type BreadcrumbSelectorAction,
  type BreadcrumbSelectorOption,
} from '@/components/dashboard/TopbarBreadcrumbSelector';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { UserAvatar } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/AuthContext';
import { InviteClientDialog } from '@/features/invitations/InviteClientDialog';
import { useDeviceMode } from '@/hooks/useDeviceMode';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';
import { useNotificationsStore, useTrainerClientsStore } from '@/stores';

const EMPTY_IDS: string[] = [];

const SIDEBAR_GROUPS = [
  {
    label: 'Home',
    items: [{ to: '/trainer', label: 'Dashboard', end: true }],
  },
  {
    label: 'Coaching',
    items: [
      { to: '/trainer/clients', label: 'Clients', end: false },
      { to: '/trainer/calendar', label: 'Calendar', end: false },
      { to: '/trainer/analytics', label: 'Analytics', end: false },
    ],
  },
  {
    label: 'Programming',
    items: [
      { to: '/trainer/plans', label: 'Plans', end: true },
      { to: '/trainer/plans/new', label: 'Create Plan', end: true },
      { to: '/trainer/exercises', label: 'Exercise Library', end: false },
    ],
  },
] as const;

const TRAINER_MORE_ITEMS = [
  { to: '/trainer/exercises', label: 'Exercise Library', icon: Dumbbell },
  { to: '/trainer/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/trainer/notifications', label: 'Notifications', icon: Bell },
  { to: '/trainer/settings', label: 'Settings', icon: Settings },
] as const;

function getTrainerMobileBackMeta(pathname: string): { label: string; to: string } | null {
  if (/^\/trainer\/clients\/[^/]+/.test(pathname)) {
    return { label: 'Client Details', to: '/trainer/clients' };
  }
  if (/^\/trainer\/plans\/[^/]+/.test(pathname)) {
    return { label: 'Plan Builder', to: '/trainer/plans' };
  }
  return null;
}

export function TrainerLayout() {
  const { profile, signOut } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { isMobile } = useDeviceMode();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ clientId?: string }>();
  const [searchParams] = useSearchParams();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const trainerId = profile?.id ?? null;
  const unreadCount = useNotificationsStore((s) => s.unreadCount);
  const fetchUnreadCount = useNotificationsStore((s) => s.fetchUnreadCount);

  const clientRelIds = useTrainerClientsStore((s) =>
    trainerId ? (s.idsByTrainerId[trainerId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const clientRelsById = useTrainerClientsStore((s) => s.byId);
  const fetchClientsByTrainer = useTrainerClientsStore((s) => s.fetchByTrainer);

  useEffect(() => {
    if (!trainerId) return;
    fetchUnreadCount(trainerId).catch(() => {});
    fetchClientsByTrainer(trainerId).catch(() => {});
    const id = window.setInterval(() => {
      fetchUnreadCount(trainerId).catch(() => {});
    }, 30_000);
    return () => window.clearInterval(id);
  }, [trainerId, fetchUnreadCount, fetchClientsByTrainer]);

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

  const clients = useMemo(
    () =>
      clientRelIds
        .map((id) => clientRelsById[id])
        .filter((r) => Boolean(r?.client) && r.status !== 'ended'),
    [clientRelIds, clientRelsById]
  );

  // Determine if the trainer is currently viewing a client-specific dashboard / route
  const queryClientId = searchParams.get('clientId');
  const activeClientId = params.clientId ?? queryClientId ?? null;
  const isClientDetailRoute = Boolean(params.clientId);
  const isDashboardHome = location.pathname === '/trainer' || location.pathname === '/trainer/';

  const activeClientRel = useMemo(
    () =>
      activeClientId
        ? clients.find((c) => c.client_id === activeClientId) ??
          Object.values(clientRelsById).find(
            (r) => r.client_id === activeClientId && Boolean(r.client)
          ) ??
          null
        : null,
    [activeClientId, clients, clientRelsById]
  );

  const clientOptions: BreadcrumbSelectorOption[] = useMemo(() => {
    const list = clients.map((rel) => ({
      id: rel.client_id,
      label: rel.client?.full_name ?? 'Client',
      sublabel: rel.status === 'paused' ? 'Paused' : undefined,
      avatarUrl: rel.client?.avatar_url,
    }));

    if (
      activeClientRel &&
      !list.some((item) => item.id === activeClientRel.client_id)
    ) {
      list.unshift({
        id: activeClientRel.client_id,
        label: activeClientRel.client?.full_name ?? 'Client',
        sublabel: activeClientRel.status !== 'active' ? activeClientRel.status : undefined,
        avatarUrl: activeClientRel.client?.avatar_url,
      });
    }
    return list;
  }, [clients, activeClientRel]);

  const activeClientOption: BreadcrumbSelectorOption | null = useMemo(() => {
    if (!activeClientId) return null;
    const match = clientOptions.find((o) => o.id === activeClientId);
    if (match) return match;
    return {
      id: activeClientId,
      label: activeClientRel?.client?.full_name ?? 'Client',
      avatarUrl: activeClientRel?.client?.avatar_url,
    };
  }, [activeClientId, clientOptions, activeClientRel]);

  const clientSelectorActions: BreadcrumbSelectorAction[] = useMemo(
    () => [
      {
        id: 'all-clients',
        label: 'All clients overview',
        icon: <LayoutGrid className="size-4" />,
        onSelect: () => navigate('/trainer'),
      },
      {
        id: 'invite-client',
        label: 'Invite client',
        icon: <PlusCircle className="size-4" />,
        onSelect: () => setInviteOpen(true),
      },
      {
        id: 'manage-clients',
        label: 'Manage clients',
        icon: <Settings className="size-4" />,
        onSelect: () => navigate('/trainer/clients'),
      },
    ],
    [navigate]
  );

  const handleSelectClient = (nextClientId: string) => {
    if (isClientDetailRoute) {
      const currentTab = searchParams.get('tab');
      navigate(
        currentTab
          ? `/trainer/clients/${nextClientId}?tab=${currentTab}`
          : `/trainer/clients/${nextClientId}`
      );
    } else if (location.pathname.startsWith('/trainer/calendar')) {
      navigate(`/trainer/calendar?clientId=${nextClientId}`);
    } else {
      navigate(`/trainer?clientId=${nextClientId}`);
    }
  };

  // Secondary context selector (Image 3 style) when focused on a specific client
  const clientViewOptions: BreadcrumbSelectorOption[] = useMemo(
    () => [
      { id: 'dashboard', label: 'Dashboard' },
      { id: 'workouts', label: 'Workouts' },
      { id: 'plans', label: 'Assigned Plans' },
      { id: 'appointments', label: 'Appointments' },
      { id: 'notes', label: 'Private Notes' },
    ],
    []
  );

  const activeClientViewId = useMemo(() => {
    if (isDashboardHome) return 'dashboard';
    if (location.pathname.startsWith('/trainer/calendar')) return 'appointments';
    if (isClientDetailRoute) {
      const tab = searchParams.get('tab');
      if (tab === 'plans' || tab === 'appointments' || tab === 'notes' || tab === 'workouts') {
        return tab;
      }
      return 'workouts';
    }
    return 'dashboard';
  }, [isDashboardHome, isClientDetailRoute, location.pathname, searchParams]);

  const activeClientViewOption =
    clientViewOptions.find((v) => v.id === activeClientViewId) ?? clientViewOptions[0];

  const handleSelectClientView = (viewId: string) => {
    if (!activeClientId) return;
    if (viewId === 'dashboard') {
      navigate(`/trainer?clientId=${activeClientId}`);
    } else {
      navigate(`/trainer/clients/${activeClientId}?tab=${viewId}`);
    }
  };

  useEffect(() => {
    setMoreSheetOpen(false);
  }, [location.pathname]);

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    setMoreSheetOpen(false);
    await signOut();
    navigate('/login', { replace: true });
  };

  const searchItems: CommandSearchItem[] = useMemo(() => {
    const pageItems: CommandSearchItem[] = [
      {
        id: 'nav-dashboard',
        label: 'Dashboard',
        description: 'Studio coaching overview',
        group: 'Navigation',
        icon: <LayoutDashboard className="size-3.5" />,
        onSelect: () => navigate('/trainer'),
      },
      {
        id: 'nav-clients',
        label: 'Clients',
        description: 'Roster and invitations',
        group: 'Navigation',
        icon: <Users className="size-3.5" />,
        onSelect: () => navigate('/trainer/clients'),
      },
      {
        id: 'nav-calendar',
        label: 'Calendar',
        description: 'Schedule and availability',
        group: 'Navigation',
        icon: <Calendar className="size-3.5" />,
        onSelect: () => navigate('/trainer/calendar'),
      },
      {
        id: 'nav-plans',
        label: 'Workout Plans',
        description: 'Programs and templates',
        group: 'Navigation',
        icon: <ClipboardList className="size-3.5" />,
        onSelect: () => navigate('/trainer/plans'),
      },
      {
        id: 'nav-exercises',
        label: 'Exercise Library',
        description: 'Movements and cues',
        group: 'Navigation',
        icon: <Dumbbell className="size-3.5" />,
        onSelect: () => navigate('/trainer/exercises'),
      },
      {
        id: 'nav-analytics',
        label: 'Analytics',
        description: 'Adherence and volume',
        group: 'Navigation',
        icon: <BarChart3 className="size-3.5" />,
        onSelect: () => navigate('/trainer/analytics'),
      },
      {
        id: 'action-invite',
        label: 'Invite Client',
        description: 'Send a new coaching invite link',
        group: 'Actions',
        icon: <UserPlus className="size-3.5" />,
        onSelect: () => setInviteOpen(true),
      },
    ];

    const clientSearchItems: CommandSearchItem[] = clients.map((rel) => ({
      id: `client-${rel.client_id}`,
      label: rel.client?.full_name ?? 'Client',
      description: rel.client?.goals || rel.client?.email || 'Open client dashboard',
      group: 'Clients',
      icon: <Users className="size-3.5" />,
      onSelect: () => navigate(`/trainer?clientId=${rel.client_id}`),
    }));

    return [...clientSearchItems, ...pageItems];
  }, [clients, navigate]);

  const renderSidebarBody = (onNavigate?: () => void) => (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Search Trigger matching Image 1 */}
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

      {/* Grouped Navigation Sections matching Image 1 */}
      <nav
        aria-label="Trainer navigation"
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

      {/* Bottom Utility Links matching Image 1 footer */}
      <div className="border-t border-sidebar-divider px-3 py-3">
        <ul className="space-y-0.5">
          <li>
            <NavLink
              to="/trainer/notifications"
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
              to="/trainer/settings"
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
              Settings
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
    const isLoggingWorkout = location.pathname.startsWith('/trainer/workouts/log/');
    const isMoreRoute = TRAINER_MORE_ITEMS.some((item) =>
      location.pathname.startsWith(item.to)
    );
    const backMeta = getTrainerMobileBackMeta(location.pathname);

    const mobileTabs: MobileNavTab[] = [
      { type: 'link', to: '/trainer', label: 'Home', icon: LayoutDashboard, end: true },
      { type: 'link', to: '/trainer/clients', label: 'Clients', icon: Users },
      { type: 'link', to: '/trainer/plans', label: 'Plans', icon: ClipboardList },
      { type: 'link', to: '/trainer/calendar', label: 'Calendar', icon: Calendar },
      {
        type: 'button',
        id: 'trainer-more',
        label: 'More',
        icon: MoreHorizontal,
        isActive: isMoreRoute || moreSheetOpen,
        badgeCount: unreadCount,
        onClick: () => setMoreSheetOpen(true),
      },
    ];

    return (
      <div className="flex min-h-dvh flex-col bg-background-1 text-foreground">
        {/* Compact Mobile Top Frame Bar matching the updated editorial header */}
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
                to="/trainer"
                aria-label="SpotMe Trainer Home"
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
                aria-label="Toggle dark mode"
                className="inline-flex size-12 items-center justify-center rounded-2xl text-muted-foreground-2 active:bg-sidebar-nav-active active:text-foreground cursor-pointer"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="size-5.5" />
                ) : (
                  <Moon className="size-5.5" />
                )}
              </button>
              <Link
                to="/trainer/notifications"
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

          {/* Conditional Client Context Bar when viewing a specific client */}
          {activeClientOption && (
            <div className="flex items-center gap-1 border-t border-line-2 bg-navbar px-3 py-1">
              <TopbarBreadcrumbSelector
                heading="Clients"
                ariaLabel="Select client"
                activeOption={activeClientOption}
                options={clientOptions}
                onSelect={handleSelectClient}
                showMonogram
                actions={clientSelectorActions}
              />
              <span className="select-none text-sm text-line-4" aria-hidden="true">
                /
              </span>
              <TopbarBreadcrumbSelector
                heading="Views"
                ariaLabel="Select client view"
                activeOption={activeClientViewOption}
                options={clientViewOptions}
                onSelect={handleSelectClientView}
                actions={[
                  {
                    id: 'schedule-client-session',
                    label: 'Schedule session',
                    icon: <PlusCircle className="size-4" />,
                    onSelect: () => navigate(`/trainer/calendar?clientId=${activeClientId}`),
                  },
                ]}
              />
            </div>
          )}
        </header>
        )}

        {/* Dismissible Mobile PWA Install Banner */}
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

        {/* Mobile Bottom Tab Navigation */}
        {!isLoggingWorkout && (
          <MobileBottomNav ariaLabel="Mobile trainer navigation" tabs={mobileTabs} />
        )}

        {/* "More" Bottom Sheet */}
        <Dialog open={moreSheetOpen} onOpenChange={setMoreSheetOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Coaching Menu</DialogTitle>
              <DialogDescription>
                Additional trainer tools and account controls
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {/* Profile Summary + Quick Invite */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line-2 bg-background-1/70 p-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar
                    name={profile?.full_name ?? 'Trainer'}
                    avatarUrl={profile?.avatar_url}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">
                      {profile?.full_name ?? 'Trainer'}
                    </p>
                    <p className="truncate text-xs text-muted-foreground-1">
                      {profile?.email || 'Trainer'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    setInviteOpen(true);
                  }}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-[#EDD89A] bg-[#FDF8E6] px-3.5 text-xs font-semibold text-[#9A6818] active:bg-[#FAF0D1] dark:border-[#DFB548]/35 dark:bg-[#DFB548]/12 dark:text-[#EBC86A] cursor-pointer"
                >
                  <UserPlus className="size-3.5" />
                  Invite
                </button>
              </div>

              {/* Navigation Links */}
              <nav className="space-y-1.5" aria-label="More trainer navigation">
                {TRAINER_MORE_ITEMS.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setMoreSheetOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-[52px] items-center justify-between rounded-xl border px-4 py-3 text-[15px] font-medium transition-colors active:scale-[0.99]',
                        isActive
                          ? 'border-primary/25 bg-primary/10 font-semibold text-primary'
                          : 'border-line-2 bg-card text-foreground active:bg-layer-hover'
                      )
                    }
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="size-5 shrink-0" />
                      {label}
                    </span>
                    <span className="flex items-center gap-2">
                      {label === 'Notifications' && unreadCount > 0 && (
                        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-2 text-xs font-bold text-primary-foreground">
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      )}
                      <ChevronRight className="size-4 text-muted-foreground-1" />
                    </span>
                  </NavLink>
                ))}
              </nav>

              {/* Install App Trigger */}
              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  setInstallGuideOpen(true);
                }}
                className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-primary/25 bg-primary/8 px-4 py-3 text-[15px] font-semibold text-primary transition-colors active:scale-[0.99] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Smartphone className="size-5 shrink-0" />
                  Install SpotMe App (iOS &amp; Android)
                </span>
                <ChevronRight className="size-4" />
              </button>

              {/* Quick Account Actions */}
              <div className="grid grid-cols-2 gap-2.5 border-t border-overlay-divider pt-3">
                <Button variant="outline" onClick={toggleTheme}>
                  {resolvedTheme === 'dark' ? (
                    <>
                      <Sun className="size-4" /> Light Mode
                    </>
                  ) : (
                    <>
                      <Moon className="size-4" /> Dark Mode
                    </>
                  )}
                </Button>
                <Button
                  variant="outline"
                  onClick={handleSignOut}
                  className="text-destructive hover:text-destructive"
                >
                  <LogOut className="size-4" /> Sign out
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <CommandSearchDialog
          open={searchOpen}
          onOpenChange={setSearchOpen}
          items={searchItems}
          placeholder="Search clients, plans, or pages..."
        />
        <InviteClientDialog open={inviteOpen} onOpenChange={setInviteOpen} />
        <PwaInstallDialog open={installGuideOpen} onOpenChange={setInstallGuideOpen} />
      </div>
    );
  }

  // Existing Desktop & Tablet Layout (unchanged)
  return (
    <div className="flex min-h-dvh flex-col bg-background-1 text-foreground">
      {/* Slim Full-Width Top Frame Bar matching Image 1, 2, 3 */}
      <header className="sticky top-0 z-30 flex h-13 shrink-0 items-center justify-between gap-x-3 bg-navbar px-3 sm:px-4">
        {/* Left: Brand Icon, Sidebar Toggle, Conditional Client Breadcrumb Selectors */}
        <div className="flex min-w-0 items-center gap-x-1.5">
          <Link
            to="/trainer"
            aria-label="SpotMe Trainer Home"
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

          {/* Displayed ONLY when the trainer dashboard/view is for a specific client */}
          {activeClientOption && (
            <>
              <span className="select-none px-0.5 text-sm text-line-4" aria-hidden="true">
                /
              </span>
              <TopbarBreadcrumbSelector
                heading="Clients"
                ariaLabel="Select client"
                activeOption={activeClientOption}
                options={clientOptions}
                onSelect={handleSelectClient}
                showMonogram
                actions={clientSelectorActions}
              />

              <span
                className="hidden select-none px-0.5 text-sm text-line-4 sm:inline"
                aria-hidden="true"
              >
                /
              </span>
              <TopbarBreadcrumbSelector
                heading="Views"
                ariaLabel="Select client view"
                activeOption={activeClientViewOption}
                options={clientViewOptions}
                onSelect={handleSelectClientView}
                actions={[
                  {
                    id: 'schedule-client-session',
                    label: 'Schedule session',
                    icon: <PlusCircle className="size-4" />,
                    onSelect: () => navigate(`/trainer/calendar?clientId=${activeClientId}`),
                  },
                ]}
                className="hidden sm:inline-flex"
              />
            </>
          )}
        </div>

        {/* Right: Quick Action Pill, Utility Links, Theme, Notifications, Profile Avatar */}
        <div className="flex shrink-0 items-center gap-x-1.5 sm:gap-x-2">
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="hidden items-center gap-x-1.5 rounded-lg border border-line-2 bg-sidebar-nav-active/75 px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-sidebar-nav-active sm:inline-flex cursor-pointer"
          >
            <UserPlus className="size-3.5 text-primary" />
            <span>Invite client</span>
          </button>

          <Link
            to="/trainer/plans"
            className="hidden rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground-2 transition-colors hover:bg-sidebar-nav-active/60 hover:text-foreground md:inline-flex"
          >
            Plans
          </Link>
          <Link
            to="/trainer/calendar"
            className="hidden rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground-2 transition-colors hover:bg-sidebar-nav-active/60 hover:text-foreground md:inline-flex"
          >
            Calendar
          </Link>

          <span className="hidden h-4 w-px bg-line-2 sm:inline-block" aria-hidden="true" />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle dark mode"
            className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground-2 transition-colors hover:bg-sidebar-nav-active/70 hover:text-foreground cursor-pointer"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </button>

          <Link
            to="/trainer/notifications"
            aria-label="Notifications"
            className="relative inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground-2 transition-colors hover:bg-sidebar-nav-active/70 hover:text-foreground"
          >
            <Bell className="size-4" />
            {unreadCount > 0 && (
              <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-primary" />
            )}
          </Link>

          {/* User Avatar Menu */}
          <div ref={accountMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setAccountMenuOpen((o) => !o)}
              aria-label="Account menu"
              aria-expanded={accountMenuOpen}
              className="inline-flex items-center rounded-full p-0.5 transition-opacity hover:opacity-90 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer"
            >
              <UserAvatar
                name={profile?.full_name ?? 'Trainer'}
                avatarUrl={profile?.avatar_url}
                size="sm"
                className="size-7.5 text-[11px]"
              />
            </button>

            {accountMenuOpen && (
              <div className="absolute end-0 top-full z-50 mt-1.5 w-56 rounded-xl border border-dropdown-line bg-dropdown py-1.5 shadow-lg">
                <div className="border-b border-dropdown-divider px-3.5 py-2">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {profile?.full_name ?? 'Trainer'}
                  </p>
                  <p className="truncate text-xs text-muted-foreground-1">{profile?.email}</p>
                </div>
                <div className="py-1">
                  <Link
                    to="/trainer/settings"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-x-2.5 px-3.5 py-2 text-sm text-dropdown-item-foreground hover:bg-dropdown-item-hover"
                  >
                    <Settings className="size-4 text-muted-foreground-1" />
                    Settings &amp; Profile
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

      {/* Main App Body: Collapsible Left Sidebar + Rounded White Canvas */}
      <div className="flex min-h-0 flex-1">
        {/* Desktop Collapsible Sidebar */}
        {!sidebarCollapsed && (
          <aside
            aria-label="Sidebar"
            className="sticky top-13 hidden h-[calc(100dvh-3.25rem)] w-56 shrink-0 bg-sidebar lg:flex lg:flex-col"
          >
            {renderSidebarBody()}
          </aside>
        )}

        {/* Mobile Offcanvas Sidebar */}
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

        {/* Main Rounded White Content Container */}
        <div
          className={cn(
            'flex min-w-0 flex-1 flex-col lg:pb-2.5 lg:pe-2.5',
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
              <div className="mx-auto w-full max-w-6xl">
                <Outlet />
              </div>
            )}
          </main>
        </div>
      </div>

      <CommandSearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        items={searchItems}
        placeholder="Search clients, plans, or pages..."
      />
      <InviteClientDialog open={inviteOpen} onOpenChange={setInviteOpen} />
    </div>
  );
}
