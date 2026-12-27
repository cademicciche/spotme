import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  BarChart2,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Dumbbell,
  RefreshCw,
  User,
  Users,
} from 'lucide-react';
import {
  ActivityChartCard,
  type ActivityChartPoint,
} from '@/components/dashboard/ActivityChartCard';
import {
  DashboardRightPanel,
  type GoalMetricRow,
  type MiniCalendarEvent,
} from '@/components/dashboard/DashboardRightPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, Skeleton, UserAvatar } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/AuthContext';
import { InviteClientDialog } from '@/features/invitations/InviteClientDialog';
import { useDeviceMode } from '@/hooks/useDeviceMode';
import { formatDateKeyInTz, formatTimeInTz } from '@/lib/timezone';
import { formatVolume } from '@/lib/units';
import {
  useAppointmentsStore,
  useClientInvitationsStore,
  usePlanAssignmentsStore,
  useTrainerClientsStore,
  useWorkoutSessionsStore,
} from '@/stores';
import { eachDayOfInterval, format, subDays } from 'date-fns';

const EMPTY_IDS: string[] = [];

export function TrainerDashboardPage() {
  const { profile } = useAuth();
  const { isMobile } = useDeviceMode();
  const [searchParams, setSearchParams] = useSearchParams();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [chartRangeDays, setChartRangeDays] = useState<10 | 14 | 30>(10);
  const [mobileTab, setMobileTab] = useState<'overview' | 'activity' | 'schedule'>('overview');

  const selectedClientId = searchParams.get('clientId');
  const unit = profile?.preferred_unit ?? 'lb';
  const tz = profile?.timezone ?? 'America/New_York';
  const trainerId = profile?.id ?? null;

  const activeClientsCount = useTrainerClientsStore((s) =>
    trainerId ? (s.activeCountByTrainerId[trainerId] ?? 0) : 0
  );
  const clientRelIds = useTrainerClientsStore((s) =>
    trainerId ? (s.idsByTrainerId[trainerId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const clientRelsById = useTrainerClientsStore((s) => s.byId);

  const pendingInvites = useClientInvitationsStore((s) =>
    trainerId ? (s.pendingCountByTrainerId[trainerId] ?? 0) : 0
  );

  const apptQueryKey = trainerId ? `trainer-dashboard-appts:${trainerId}` : '';
  const apptIds = useAppointmentsStore((s) =>
    apptQueryKey ? (s.idsByQueryKey[apptQueryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const apptsById = useAppointmentsStore((s) => s.byId);

  const recentWorkoutsKey = trainerId ? `trainer-recent-completed:${trainerId}` : '';
  const recentWorkoutIds = useWorkoutSessionsStore((s) =>
    recentWorkoutsKey ? (s.idsByQueryKey[recentWorkoutsKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const rangeSessionsKey = trainerId ? `trainer-dashboard-range:${trainerId}:${chartRangeDays}` : '';
  const rangeSessionIds = useWorkoutSessionsStore((s) =>
    rangeSessionsKey ? (s.idsByQueryKey[rangeSessionsKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const scheduledWorkoutsKey = trainerId ? `trainer-scheduled:${trainerId}` : '';
  const scheduledWorkoutIds = useWorkoutSessionsStore((s) =>
    scheduledWorkoutsKey ? (s.idsByQueryKey[scheduledWorkoutsKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const sessionsById = useWorkoutSessionsStore((s) => s.byId);

  const clientAssignmentIds = usePlanAssignmentsStore((s) =>
    selectedClientId ? (s.idsByClientId[selectedClientId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const assignmentsById = usePlanAssignmentsStore((s) => s.byId);

  const fetchClientsByTrainer = useTrainerClientsStore((s) => s.fetchByTrainer);
  const fetchActiveCountByTrainer = useTrainerClientsStore((s) => s.fetchActiveCountByTrainer);
  const fetchPendingCountByTrainer = useClientInvitationsStore((s) => s.fetchPendingCountByTrainer);
  const fetchAppointmentsByTrainer = useAppointmentsStore((s) => s.fetchByTrainer);
  const fetchTrainerRecentCompleted = useWorkoutSessionsStore(
    (s) => s.fetchTrainerRecentCompleted
  );
  const fetchTrainerInRange = useWorkoutSessionsStore((s) => s.fetchTrainerInRange);
  const fetchTrainerScheduled = useWorkoutSessionsStore((s) => s.fetchTrainerScheduled);
  const fetchAssignmentsByClient = usePlanAssignmentsStore((s) => s.fetchByClient);

  const loadDashboardData = useCallback(async () => {
    if (!trainerId) return;
    const thirtyDaysAgo = subDays(new Date(), 30).toISOString();
    const rangeSince = subDays(new Date(), chartRangeDays).toISOString();
    const sevenDaysAgo = subDays(new Date(), 7).toISOString();

    await Promise.all([
      fetchClientsByTrainer(trainerId),
      fetchActiveCountByTrainer(trainerId),
      fetchPendingCountByTrainer(trainerId),
      fetchAppointmentsByTrainer(trainerId, {
        queryKey: `trainer-dashboard-appts:${trainerId}`,
        sinceIso: thirtyDaysAgo,
        limit: 40,
      }),
      fetchTrainerRecentCompleted(trainerId, sevenDaysAgo, 12),
      fetchTrainerInRange(
        trainerId,
        rangeSince,
        `trainer-dashboard-range:${trainerId}:${chartRangeDays}`
      ),
      fetchTrainerScheduled(trainerId, 60),
    ]);
  }, [
    trainerId,
    chartRangeDays,
    fetchClientsByTrainer,
    fetchActiveCountByTrainer,
    fetchPendingCountByTrainer,
    fetchAppointmentsByTrainer,
    fetchTrainerRecentCompleted,
    fetchTrainerInRange,
    fetchTrainerScheduled,
  ]);

  useEffect(() => {
    if (!trainerId) return;
    let active = true;
    loadDashboardData()
      .catch(() => {})
      .finally(() => {
        if (active) setInitialLoading(false);
      });
    return () => {
      active = false;
    };
  }, [trainerId, loadDashboardData]);

  useEffect(() => {
    if (selectedClientId) {
      fetchAssignmentsByClient(selectedClientId).catch(() => {});
    }
  }, [selectedClientId, fetchAssignmentsByClient]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadDashboardData();
      if (selectedClientId) {
        await fetchAssignmentsByClient(selectedClientId);
      }
    } catch {
      // handled in stores
    } finally {
      setRefreshing(false);
    }
  };

  const activeClientRels = useMemo(
    () =>
      clientRelIds
        .map((id) => clientRelsById[id])
        .filter((r) => Boolean(r?.client) && r.status === 'active'),
    [clientRelIds, clientRelsById]
  );

  const selectedClientRel = useMemo(() => {
    if (!selectedClientId) return null;
    return (
      clientRelIds
        .map((id) => clientRelsById[id])
        .find((r) => r?.client_id === selectedClientId && Boolean(r.client)) ?? null
    );
  }, [selectedClientId, clientRelIds, clientRelsById]);

  const selectedClient = selectedClientRel?.client ?? null;

  const allAppointments = useMemo(
    () => apptIds.map((id) => apptsById[id]).filter((a) => Boolean(a)),
    [apptIds, apptsById]
  );

  const scopedAppointments = useMemo(
    () =>
      selectedClientId
        ? allAppointments.filter((a) => a.client_id === selectedClientId)
        : allAppointments,
    [allAppointments, selectedClientId]
  );

  const upcomingAppointments = useMemo(() => {
    const now = Date.now();
    return scopedAppointments.filter(
      (a) => a.status === 'scheduled' && new Date(a.starts_at).getTime() >= now
    );
  }, [scopedAppointments]);

  const allRecentCompleted = useMemo(
    () => recentWorkoutIds.map((id) => sessionsById[id]).filter((s) => Boolean(s)),
    [recentWorkoutIds, sessionsById]
  );

  const scopedRecentCompleted = useMemo(
    () =>
      selectedClientId
        ? allRecentCompleted.filter((s) => s.client_id === selectedClientId)
        : allRecentCompleted,
    [allRecentCompleted, selectedClientId]
  );

  const scopedRangeSessions = useMemo(() => {
    const list = rangeSessionIds.map((id) => sessionsById[id]).filter((s) => Boolean(s));
    return selectedClientId ? list.filter((s) => s.client_id === selectedClientId) : list;
  }, [rangeSessionIds, sessionsById, selectedClientId]);

  const scopedScheduledWorkouts = useMemo(() => {
    const list = scheduledWorkoutIds.map((id) => sessionsById[id]).filter((s) => Boolean(s));
    return selectedClientId ? list.filter((s) => s.client_id === selectedClientId) : list;
  }, [scheduledWorkoutIds, sessionsById, selectedClientId]);

  const selectedClientActivePlan = useMemo(
    () =>
      clientAssignmentIds
        .map((id) => assignmentsById[id])
        .find((a) => Boolean(a) && a.status === 'active') ?? null,
    [clientAssignmentIds, assignmentsById]
  );

  // Build 10-bucket chart series (matching Image 1's clean daily bar cadence)
  const chartData: ActivityChartPoint[] = useMemo(() => {
    const end = new Date();
    const start = subDays(end, chartRangeDays - 1);
    const allDays = eachDayOfInterval({ start, end });
    // Keep up to 10 visible bars for clean visual spacing
    const step = chartRangeDays > 10 ? Math.ceil(allDays.length / 10) : 1;
    const buckets: Array<{ startKey: string; endKey: string; label: string }> = [];
    for (let i = 0; i < allDays.length; i += step) {
      const sliceEnd = allDays[Math.min(i + step - 1, allDays.length - 1)];
      buckets.push({
        startKey: format(allDays[i], 'yyyy-MM-dd'),
        endKey: format(sliceEnd, 'yyyy-MM-dd'),
        label: format(allDays[i], 'd MMM'),
      });
    }

    return buckets.map((bucket) => {
      let workingSets = 0;
      let sessionsAndAppts = 0;

      for (const s of scopedRangeSessions) {
        const dtKey = formatDateKeyInTz(s.completed_at ?? s.created_at, tz);
        if (dtKey >= bucket.startKey && dtKey <= bucket.endKey) {
          workingSets += Number(s.total_working_sets || 0);
          if (s.status === 'completed') sessionsAndAppts += 1;
        }
      }
      for (const a of scopedAppointments) {
        const dtKey = formatDateKeyInTz(a.starts_at, tz);
        if (a.status !== 'cancelled' && dtKey >= bucket.startKey && dtKey <= bucket.endKey) {
          sessionsAndAppts += 1;
        }
      }

      return {
        label: bucket.label,
        secondary: workingSets,
        primary: sessionsAndAppts,
      };
    });
  }, [chartRangeDays, scopedRangeSessions, scopedAppointments, tz]);

  const totalRangeSets = useMemo(
    () => scopedRangeSessions.reduce((acc, s) => acc + Number(s.total_working_sets || 0), 0),
    [scopedRangeSessions]
  );
  const completedInRange = useMemo(
    () => scopedRangeSessions.filter((s) => s.status === 'completed').length,
    [scopedRangeSessions]
  );
  const adherenceRate = useMemo(() => {
    if (scopedRangeSessions.length === 0) return 0;
    return Math.round((completedInRange / scopedRangeSessions.length) * 100);
  }, [completedInRange, scopedRangeSessions.length]);

  const totalVolumeKg = useMemo(
    () => scopedRangeSessions.reduce((acc, s) => acc + Number(s.total_volume_kg || 0), 0),
    [scopedRangeSessions]
  );

  const prCountInRange = useMemo(
    () =>
      scopedRangeSessions.reduce(
        (sum, s) => sum + (s.workout_sets ?? []).filter((ws) => ws.is_pr).length,
        0
      ),
    [scopedRangeSessions]
  );

  // Calendar events for the right-most panel
  const calendarEvents: MiniCalendarEvent[] = useMemo(() => {
    const apptEvents: MiniCalendarEvent[] = scopedAppointments
      .filter((a) => a.status !== 'cancelled')
      .map((appt) => ({
        id: `appt-${appt.id}`,
        kind: 'appointment',
        title: appt.title,
        subtitle: appt.client?.full_name ?? appt.location ?? undefined,
        dateKey: formatDateKeyInTz(appt.starts_at, tz),
        timeLabel: formatTimeInTz(appt.starts_at, tz),
        avatarName: appt.client?.full_name ?? 'Client',
        avatarUrl: appt.client?.avatar_url,
        status: appt.status,
        to: `/trainer/calendar?clientId=${appt.client_id}`,
      }));

    const workoutEvents: MiniCalendarEvent[] = scopedScheduledWorkouts
      .filter((w) => Boolean(w.scheduled_date))
      .map((w) => ({
        id: `workout-${w.id}`,
        kind: 'workout',
        title: w.title,
        subtitle: w.client?.full_name ?? w.status.replace('_', ' '),
        dateKey: w.scheduled_date!,
        status: w.status,
        to: `/trainer/clients/${w.client_id}?session=${w.id}`,
      }));

    return [...apptEvents, ...workoutEvents];
  }, [scopedAppointments, scopedScheduledWorkouts, tz]);

  // Goals panel data (adapts to selected client vs studio overview)
  const { goalsTitle, goalScore, goalTrendLabel, statedGoalText, goalItems, goalsLinkTo } =
    useMemo(() => {
      if (selectedClient) {
        const weeklyWorkouts = scopedRecentCompleted.length;
        const targetWeekly = 3;
        const workoutLevel: 1 | 2 | 3 =
          weeklyWorkouts >= targetWeekly ? 3 : weeklyWorkouts >= 1 ? 2 : 1;
        const planLevel: 1 | 2 | 3 = selectedClientActivePlan ? 3 : 1;
        const sessionLevel: 1 | 2 | 3 = upcomingAppointments.length > 0 ? 3 : 2;
        const prLevel: 1 | 2 | 3 = prCountInRange > 0 ? 3 : 2;

        const score = Math.min(
          100,
          Math.round(
            (Math.min(1, weeklyWorkouts / targetWeekly) * 45 +
              (selectedClientActivePlan ? 30 : 0) +
              (upcomingAppointments.length > 0 ? 15 : 5) +
              (selectedClient.goals ? 10 : 0))
          )
        );

        const items: GoalMetricRow[] = [
          {
            id: 'client-weekly-workouts',
            label: 'Weekly workouts (7d)',
            value: `${weeklyWorkouts} / ${targetWeekly} completed`,
            level: workoutLevel,
            statusLabel: workoutLevel === 3 ? 'Good' : workoutLevel === 2 ? 'On track' : 'Low',
          },
          {
            id: 'client-active-plan',
            label: 'Active workout plan',
            value: selectedClientActivePlan?.workout_plans?.name ?? 'None assigned',
            level: planLevel,
            statusLabel: planLevel === 3 ? 'Active' : 'Assign',
          },
          {
            id: 'client-upcoming-sessions',
            label: 'Scheduled sessions',
            value:
              upcomingAppointments.length > 0
                ? `${upcomingAppointments.length} upcoming`
                : 'None booked',
            level: sessionLevel,
            statusLabel: sessionLevel === 3 ? 'Good' : 'Open',
          },
          {
            id: 'client-volume',
            label: `Logged volume (${chartRangeDays}d)`,
            value: formatVolume(totalVolumeKg, unit),
            level: totalVolumeKg > 0 ? 3 : 1,
            statusLabel: totalVolumeKg > 0 ? 'Good' : 'Pending',
          },
          {
            id: 'client-prs',
            label: `Personal records (${chartRangeDays}d)`,
            value: `${prCountInRange} hit`,
            level: prLevel,
            statusLabel: prCountInRange > 0 ? 'Strong' : 'Building',
          },
        ];

        return {
          goalsTitle: 'Current goals',
          goalScore: score,
          goalTrendLabel: adherenceRate > 0 ? `${adherenceRate}% adherence` : undefined,
          statedGoalText: selectedClient.goals || 'No personal training goal added yet.',
          goalItems: items,
          goalsLinkTo: `/trainer/clients/${selectedClient.id}`,
        };
      }

      // Studio-wide coaching goals
      const clientsWithGoals = activeClientRels.filter((r) => Boolean(r.client?.goals?.trim()));
      const weeklyTarget = Math.max(3, activeClientsCount * 2);
      const workouts7d = scopedRecentCompleted.length;
      const workoutRatio = Math.min(1, workouts7d / weeklyTarget);
      const bookingRatio = Math.min(
        1,
        upcomingAppointments.length / Math.max(1, activeClientsCount)
      );
      const score = Math.min(
        100,
        Math.round(
          workoutRatio * 50 +
            bookingRatio * 30 +
            (activeClientsCount > 0 ? 20 : 0)
        )
      );

      const items: GoalMetricRow[] = [
        {
          id: 'studio-workouts',
          label: 'Client workouts (7d)',
          value: `${workouts7d} / ${weeklyTarget} target`,
          level: workouts7d >= weeklyTarget ? 3 : workouts7d > 0 ? 2 : 1,
          statusLabel: workouts7d >= weeklyTarget ? 'Good' : workouts7d > 0 ? 'On track' : 'Quiet',
        },
        {
          id: 'studio-sessions',
          label: 'Upcoming sessions',
          value: `${upcomingAppointments.length} booked`,
          level: upcomingAppointments.length >= 2 ? 3 : upcomingAppointments.length === 1 ? 2 : 1,
          statusLabel: upcomingAppointments.length >= 2 ? 'Good' : upcomingAppointments.length === 1 ? 'Fair' : 'Open',
        },
        {
          id: 'studio-roster',
          label: 'Active roster',
          value: `${activeClientsCount} clients`,
          level: activeClientsCount > 0 ? 3 : 1,
          statusLabel: activeClientsCount > 0 ? 'Good' : 'Start',
        },
        {
          id: 'studio-invites',
          label: 'Pending invitations',
          value: `${pendingInvites} open`,
          level: pendingInvites === 0 ? 3 : 2,
          statusLabel: pendingInvites === 0 ? 'Clear' : 'Follow up',
        },
      ];

      // Surface up to 2 clients' stated goals directly in the goals panel
      for (const rel of clientsWithGoals.slice(0, 2)) {
        items.push({
          id: `client-goal-${rel.client_id}`,
          label: `${rel.client!.full_name}`,
          value: rel.client!.goals,
          level: 3,
          statusLabel: 'Active',
        });
      }

      const topGoalSummary =
        clientsWithGoals.length > 0
          ? `${clientsWithGoals.length} of ${activeClientRels.length} active clients have documented training goals.`
          : 'Add training goals to client profiles to track milestones here.';

      return {
        goalsTitle: 'Current goals',
        goalScore: score,
        goalTrendLabel: adherenceRate > 0 ? `${adherenceRate}% adherence` : undefined,
        statedGoalText: topGoalSummary,
        goalItems: items,
        goalsLinkTo: '/trainer/analytics',
      };
    }, [
      selectedClient,
      scopedRecentCompleted.length,
      selectedClientActivePlan,
      upcomingAppointments.length,
      prCountInRange,
      chartRangeDays,
      totalVolumeKg,
      unit,
      adherenceRate,
      activeClientRels,
      activeClientsCount,
      pendingInvites,
    ]);

  const isLoading =
    initialLoading &&
    allAppointments.length === 0 &&
    allRecentCompleted.length === 0 &&
    activeClientsCount === 0 &&
    pendingInvites === 0;

  // Dedicated oversized athletic mobile Trainer Home screen (desktop & tablet unchanged below)
  if (isMobile) {
    return (
      <div className="flex flex-col bg-card">
        {/* Top Full-Width Segmented Tab Switcher */}
        <div className="space-y-3 border-b border-line-2 bg-background-1/60 px-4 py-3">
          <div
            role="tablist"
            aria-label="Trainer dashboard views"
            className="grid grid-cols-3 rounded-2xl bg-surface p-1"
          >
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'activity', label: 'Activity' },
                { id: 'schedule', label: 'Schedule' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mobileTab === tab.id}
                onClick={() => setMobileTab(tab.id)}
                className={`min-h-12 rounded-xl text-[15px] font-bold transition-all cursor-pointer ${
                  mobileTab === tab.id
                    ? 'bg-layer text-foreground shadow-xs'
                    : 'text-muted-foreground-1'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Swipeable Client Scope Chips */}
          {activeClientRels.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className={`inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-bold transition-colors cursor-pointer ${
                  !selectedClient
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-line-2 bg-card text-foreground'
                }`}
              >
                All Clients
              </button>
              {activeClientRels.slice(0, 8).map((rel) => {
                const isSelected = selectedClient?.id === rel.client_id;
                return (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => setSearchParams({ clientId: rel.client_id })}
                    className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-line-2 bg-card text-foreground'
                    }`}
                  >
                    <UserAvatar
                      name={rel.client?.full_name ?? 'Client'}
                      avatarUrl={rel.client?.avatar_url}
                      size="sm"
                      className="size-6 text-[10px]"
                    />
                    <span className="max-w-[130px] truncate">{rel.client?.full_name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-4 p-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : mobileTab === 'overview' ? (
          <div className="space-y-6 px-4 py-5">
            {/* Oversized Athletic Hero Stat Pair */}
            <div className="grid grid-cols-2 gap-4 px-1">
              <div className="text-center">
                <p className="font-display text-4xl font-black italic tracking-tight tabular-nums text-foreground">
                  {selectedClient ? `${adherenceRate}%` : activeClientsCount}
                </p>
                <p className="mt-1.5 text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                  {selectedClient ? 'Workout Adherence' : 'Active Clients'}
                </p>
              </div>
              <div className="text-center">
                <p className="font-display text-4xl font-black italic tracking-tight tabular-nums text-primary">
                  {scopedRecentCompleted.length}
                </p>
                <p className="mt-1.5 text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                  Workouts (7 Days)
                </p>
              </div>
            </div>

            {/* Oversized Primary Actions */}
            <div className="grid grid-cols-2 gap-3">
              {selectedClient ? (
                <>
                  <Button size="lg" asChild className="w-full">
                    <Link to={`/trainer/calendar?clientId=${selectedClient.id}`}>
                      <CalendarIcon className="size-5" /> Book Session
                    </Link>
                  </Button>
                  <Button size="lg" variant="outline" asChild className="w-full">
                    <Link to={`/trainer/clients/${selectedClient.id}`}>
                      <User className="size-5" /> Profile
                    </Link>
                  </Button>
                </>
              ) : (
                <>
                  <Button size="lg" className="w-full" onClick={() => setInviteOpen(true)}>
                    <Users className="size-5" /> Invite Client
                  </Button>
                  <Button size="lg" variant="outline" asChild className="w-full">
                    <Link to="/trainer/plans/new">
                      <ClipboardList className="size-5" /> New Plan
                    </Link>
                  </Button>
                </>
              )}
            </div>

            {/* Upcoming Sessions Quick List */}
            {upcomingAppointments.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground-1">
                    Upcoming Sessions
                  </h2>
                  <Link
                    to="/trainer/calendar"
                    className="inline-flex min-h-10 items-center text-sm font-bold text-primary"
                  >
                    Calendar ›
                  </Link>
                </div>
                <div className="divide-y divide-line-2 overflow-hidden rounded-2xl border border-card-line bg-card">
                  {upcomingAppointments.slice(0, 3).map((appt) => (
                    <Link
                      key={appt.id}
                      to={`/trainer/calendar?clientId=${appt.client_id}`}
                      className="flex min-h-[80px] items-center justify-between gap-3.5 px-4 py-3 active:bg-layer-hover"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <UserAvatar
                          name={appt.client?.full_name ?? 'Client'}
                          avatarUrl={appt.client?.avatar_url}
                          size="lg"
                          className="size-13 rounded-2xl"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-[17px] font-bold text-foreground">
                            {appt.title}
                          </p>
                          <p className="mt-0.5 truncate text-sm text-muted-foreground-1">
                            {appt.client?.full_name} ·{' '}
                            {format(new Date(appt.starts_at), 'EEE, MMM d')} ›
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-display text-sm font-extrabold tabular-nums text-primary">
                        {formatTimeInTz(appt.starts_at, tz)}
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Oversized Recent Client Workouts List (Screenshot 2 right-panel style) */}
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground-1">
                  Recent Client Workouts
                </h2>
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={refreshing}
                  className="inline-flex min-h-10 items-center gap-1.5 text-sm font-bold text-primary cursor-pointer"
                >
                  <RefreshCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {scopedRecentCompleted.length === 0 ? (
                <EmptyState
                  icon={<CheckCircle2 className="size-6" />}
                  title="No completed workouts this week"
                  description="Assigned client workouts completed in the past 7 days will appear here."
                  className="py-8"
                />
              ) : (
                <div className="divide-y divide-line-2 overflow-hidden rounded-2xl border border-card-line bg-card">
                  {scopedRecentCompleted.slice(0, 8).map((session) => (
                    <Link
                      key={session.id}
                      to={`/trainer/clients/${session.client_id}?session=${session.id}`}
                      className="flex min-h-[84px] items-center justify-between gap-3.5 px-4 py-3.5 active:bg-layer-hover"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <UserAvatar
                          name={session.client?.full_name ?? 'Client'}
                          avatarUrl={session.client?.avatar_url}
                          size="lg"
                          className="size-14 rounded-2xl"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-[17px] font-bold text-foreground">
                            {session.title}
                          </p>
                          <p className="mt-0.5 truncate text-sm text-muted-foreground-1">
                            {session.client?.full_name ?? selectedClient?.full_name ?? 'Client'} ·{' '}
                            {session.total_working_sets} sets ›
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-display text-base font-extrabold tabular-nums text-primary">
                        {formatVolume(session.total_volume_kg, unit)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : mobileTab === 'activity' ? (
          <div className="space-y-5 py-4">
            <div className="grid grid-cols-2 gap-3 px-4">
              <Link
                to="/trainer/clients"
                className="rounded-2xl border border-card-line bg-background-1/60 p-4 text-center"
              >
                <p className="font-display text-3xl font-black italic tabular-nums text-foreground">
                  {activeClientsCount}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                  Active Clients
                </p>
              </Link>
              <Link
                to="/trainer/calendar"
                className="rounded-2xl border border-card-line bg-background-1/60 p-4 text-center"
              >
                <p className="font-display text-3xl font-black italic tabular-nums text-primary">
                  {upcomingAppointments.length}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                  Upcoming Sessions
                </p>
              </Link>
              <Link
                to="/trainer/analytics"
                className="rounded-2xl border border-card-line bg-background-1/60 p-4 text-center"
              >
                <p className="font-display text-3xl font-black italic tabular-nums text-foreground">
                  {totalRangeSets.toLocaleString()}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                  Working Sets ({chartRangeDays}d)
                </p>
              </Link>
              <Link
                to="/trainer/clients"
                className="rounded-2xl border border-card-line bg-background-1/60 p-4 text-center"
              >
                <p className="font-display text-3xl font-black italic tabular-nums text-foreground">
                  {pendingInvites}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                  Pending Invites
                </p>
              </Link>
            </div>

            <div className="border-y border-line-2">
              <ActivityChartCard
                selectorSlot={
                  <div className="flex items-center justify-between gap-2">
                    <select
                      aria-label="Chart range"
                      value={chartRangeDays}
                      onChange={(e) =>
                        setChartRangeDays(Number(e.target.value) as 10 | 14 | 30)
                      }
                      className="min-h-11 rounded-xl border border-line-2 bg-layer px-3 text-sm font-bold text-foreground cursor-pointer"
                    >
                      <option value={10}>Last 10 days</option>
                      <option value={14}>Last 14 days</option>
                      <option value={30}>Last 30 days</option>
                    </select>
                    <Link
                      to="/trainer/analytics"
                      className="inline-flex min-h-10 items-center text-sm font-bold text-primary"
                    >
                      Analytics ›
                    </Link>
                  </div>
                }
                leftMetric={{
                  value: String(completedInRange + upcomingAppointments.length),
                  trend: adherenceRate > 0 ? `${adherenceRate}%` : undefined,
                  label: 'Sessions & workouts',
                }}
                rightMetric={{
                  value: totalRangeSets.toLocaleString(),
                  label: 'Working sets logged',
                }}
                data={chartData}
                diverging
              />
            </div>
          </div>
        ) : (
          <DashboardRightPanel
            calendarTitle="Calendar"
            timezone={tz}
            events={calendarEvents}
            calendarLinkTo={
              selectedClient ? `/trainer/calendar?clientId=${selectedClient.id}` : '/trainer/calendar'
            }
            goalsTitle={goalsTitle}
            goalScore={goalScore}
            goalTrendLabel={goalTrendLabel}
            statedGoalText={statedGoalText}
            goalsLinkTo={goalsLinkTo}
            goalsLinkLabel={
              selectedClient ? `Open ${selectedClient.full_name} profile` : 'Open coaching analytics'
            }
            goalItems={goalItems}
            loading={isLoading}
          />
        )}

        <InviteClientDialog open={inviteOpen} onOpenChange={setInviteOpen} />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Top White Canvas Title Bar (matching Image 1) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-2 px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
            {selectedClient ? `${selectedClient.full_name}` : 'Dashboard'}
          </h1>
          {selectedClient && (
            <>
              <Badge variant="secondary" className="text-[11px]">
                Client dashboard
              </Badge>
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="text-xs font-medium text-muted-foreground-1 hover:text-primary hover:underline cursor-pointer"
              >
                All clients
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 mobile:w-full mobile:justify-between">
          <Link
            to={selectedClient ? `/trainer/clients/${selectedClient.id}` : '/trainer/plans/new'}
            className="text-xs font-medium text-muted-foreground-2 transition-colors hover:text-foreground mobile:inline-flex mobile:min-h-11 mobile:items-center mobile:text-sm"
          >
            {selectedClient ? 'Full client profile' : 'New workout plan'}
          </Link>

          {selectedClient ? (
            <Link
              to={`/trainer/calendar?clientId=${selectedClient.id}`}
              className="inline-flex items-center gap-1 rounded-full border border-[#EDD89A] bg-[#FDF8E6] px-3.5 py-1.5 text-xs font-medium text-[#9A6818] transition-colors hover:bg-[#FAF0D1] dark:border-[#DFB548]/35 dark:bg-[#DFB548]/12 dark:text-[#EBC86A] mobile:min-h-11 mobile:px-4 mobile:text-sm"
            >
              Book session <ChevronRight className="size-3.5" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              className="inline-flex items-center gap-1 rounded-full border border-[#EDD89A] bg-[#FDF8E6] px-3.5 py-1.5 text-xs font-medium text-[#9A6818] transition-colors hover:bg-[#FAF0D1] dark:border-[#DFB548]/35 dark:bg-[#DFB548]/12 dark:text-[#EBC86A] cursor-pointer mobile:min-h-11 mobile:px-4 mobile:text-sm"
            >
              Invite client <ChevronRight className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Two-Column Interior: Center Analytics + Feed | Right Calendar & Goals */}
      <div className="grid flex-1 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_336px]">
        {/* Left/Center Main Column */}
        <div className="flex min-w-0 flex-col">
          {/* Top Section: Chart & Summary Strip */}
          <div className="border-b border-line-2">
            {isLoading ? (
              <div className="space-y-4 p-6">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-56 w-full" />
              </div>
            ) : (
              <>
                <ActivityChartCard
                  selectorSlot={
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground-2">
                        <span className="sr-only">Activity timeframe</span>
                        <select
                          aria-label="Chart range"
                          value={chartRangeDays}
                          onChange={(e) =>
                            setChartRangeDays(Number(e.target.value) as 10 | 14 | 30)
                          }
                          className="rounded-md border-0 bg-transparent py-0.5 ps-0 pe-6 text-xs font-medium text-foreground focus:ring-0 cursor-pointer mobile:min-h-10 mobile:text-sm"
                        >
                          <option value={10}>Activity · Last 10 days</option>
                          <option value={14}>Activity · Last 14 days</option>
                          <option value={30}>Activity · Last 30 days</option>
                        </select>
                      </label>
                      <span className="text-[11px] text-muted-foreground-1">
                        {selectedClient ? selectedClient.full_name : 'All active clients'} · {tz}
                      </span>
                    </div>
                  }
                  leftMetric={{
                    value: String(completedInRange + upcomingAppointments.length),
                    trend: adherenceRate > 0 ? `${adherenceRate}%` : undefined,
                    label: 'Sessions & workouts',
                  }}
                  rightMetric={{
                    value: totalRangeSets.toLocaleString(),
                    trend: totalVolumeKg > 0 ? formatVolume(totalVolumeKg, unit) : undefined,
                    label: 'Working sets logged',
                  }}
                  data={chartData}
                  diverging
                  emptyMessage="As clients complete workouts and attend sessions, daily coaching activity appears here."
                />

                {/* Compact Metric Summary Row */}
                <div className="grid grid-cols-2 border-t border-line-2 sm:grid-cols-4">
                  <Link
                    to={selectedClient ? `/trainer/clients/${selectedClient.id}` : '/trainer/clients'}
                    className="border-b border-e border-line-2 px-5 py-3 transition-colors hover:bg-layer-hover sm:border-b-0"
                  >
                    <p className="text-[11px] font-medium text-muted-foreground-1">
                      {selectedClient ? 'Status' : 'Active clients'}
                    </p>
                    <p className="mt-0.5 text-lg font-bold capitalize text-foreground">
                      {selectedClient ? selectedClientRel?.status ?? 'active' : activeClientsCount}
                    </p>
                  </Link>
                  <Link
                    to={
                      selectedClient
                        ? `/trainer/calendar?clientId=${selectedClient.id}`
                        : '/trainer/calendar'
                    }
                    className="border-b border-line-2 px-5 py-3 transition-colors hover:bg-layer-hover sm:border-b-0 sm:border-e"
                  >
                    <p className="text-[11px] font-medium text-muted-foreground-1">
                      Upcoming sessions
                    </p>
                    <p className="mt-0.5 text-lg font-bold text-foreground">
                      {upcomingAppointments.length}
                    </p>
                  </Link>
                  <Link
                    to="/trainer/analytics"
                    className="border-e border-line-2 px-5 py-3 transition-colors hover:bg-layer-hover"
                  >
                    <p className="text-[11px] font-medium text-muted-foreground-1">
                      Workouts (7d)
                    </p>
                    <p className="mt-0.5 text-lg font-bold text-foreground">
                      {scopedRecentCompleted.length}
                    </p>
                  </Link>
                  <Link
                    to={selectedClient ? `/trainer/clients/${selectedClient.id}?tab=plans` : '/trainer/clients'}
                    className="px-5 py-3 transition-colors hover:bg-layer-hover"
                  >
                    <p className="text-[11px] font-medium text-muted-foreground-1">
                      {selectedClient ? 'Working volume' : 'Pending invites'}
                    </p>
                    <p className="mt-0.5 text-lg font-bold text-foreground">
                      {selectedClient ? formatVolume(totalVolumeKg, unit) : pendingInvites}
                    </p>
                  </Link>
                </div>
              </>
            )}
          </div>

          {/* Bottom Section: Client Focus Strip (Studio view) + Recent Workouts (matching Image 1 "Top posts") */}
          <div className="flex-1 p-5 sm:p-6">
            {/* Quick client-dashboard focus chips when viewing Studio Overview */}
            {!selectedClient && activeClientRels.length > 0 && (
              <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-line-2 bg-background-1/50 px-3.5 py-2.5 mobile:flex-nowrap mobile:overflow-x-auto mobile:py-2 no-scrollbar">
                <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted-foreground-1">
                  <Users className="size-3.5" /> Client view:
                </span>
                {activeClientRels.slice(0, 6).map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => setSearchParams({ clientId: rel.client_id })}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line-2 bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary cursor-pointer mobile:min-h-10 mobile:px-3"
                  >
                    <UserAvatar
                      name={rel.client?.full_name ?? 'Client'}
                      avatarUrl={rel.client?.avatar_url}
                      size="sm"
                      className="size-4 text-[9px]"
                    />
                    <span className="max-w-[120px] truncate">{rel.client?.full_name}</span>
                  </button>
                ))}
                {activeClientRels.length > 6 && (
                  <Link
                    to="/trainer/clients"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    +{activeClientRels.length - 6} more
                  </Link>
                )}
              </div>
            )}

            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Recent workouts</h2>
                <p className="text-xs text-muted-foreground-1">
                  {selectedClient
                    ? `Completed sessions logged by ${selectedClient.full_name}`
                    : 'Review prescribed vs actual performance across your clients'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line-2 bg-layer px-3 py-1.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-layer-hover disabled:opacity-50 cursor-pointer mobile:min-h-11 mobile:rounded-xl mobile:px-3.5 mobile:text-sm"
              >
                <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-32 w-full" />
                <Skeleton className="h-32 w-full" />
              </div>
            ) : scopedRecentCompleted.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="size-5" />}
                title="No completed workouts this week"
                description={
                  selectedClient
                    ? `${selectedClient.full_name} has not completed a logged workout in the past 7 days.`
                    : 'Assigned client workouts completed in the past 7 days will appear here.'
                }
                className="py-10"
              />
            ) : (
              <div className="divide-y divide-line-2">
                {scopedRecentCompleted.slice(0, 6).map((session) => (
                  <article
                    key={session.id}
                    className="flex flex-col gap-4 py-4 first:pt-1 sm:flex-row sm:items-stretch"
                  >
                    {/* Left Visual Tile (editorial accent tile mirroring Image 1's left thumbnail) */}
                    <Link
                      to={`/trainer/clients/${session.client_id}?session=${session.id}`}
                      className="flex shrink-0 flex-col justify-between rounded-xl border border-line-2 bg-gradient-to-br from-background-1 to-[#F6EFE2] p-3.5 transition-colors hover:border-primary/40 dark:from-surface dark:to-[#2C261E] sm:w-44"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <UserAvatar
                          name={session.client?.full_name ?? 'Client'}
                          avatarUrl={session.client?.avatar_url}
                          size="sm"
                        />
                        <Badge variant="success" className="text-[10px]">
                          Completed
                        </Badge>
                      </div>
                      <div className="mt-3">
                        <p className="text-[11px] font-medium text-muted-foreground-1">Volume</p>
                        <p className="text-base font-bold text-foreground">
                          {formatVolume(session.total_volume_kg, unit)}
                        </p>
                      </div>
                    </Link>

                    {/* Right Structured Metadata Grid matching Image 1 */}
                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                      <div>
                        <p className="text-[11px] text-muted-foreground-1">Workout title:</p>
                        <h3 className="truncate text-sm font-semibold text-foreground">
                          {session.title}
                        </h3>
                      </div>

                      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs sm:grid-cols-3">
                        <div>
                          <p className="text-[11px] text-muted-foreground-1">Client:</p>
                          <p className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
                            <User className="size-3.5 shrink-0 text-muted-foreground-1" />
                            <span className="truncate">
                              {session.client?.full_name ?? selectedClient?.full_name ?? 'Client'}
                            </span>
                          </p>
                        </div>

                        <div>
                          <p className="text-[11px] text-muted-foreground-1">Completed date:</p>
                          <p className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
                            <CalendarIcon className="size-3.5 shrink-0 text-muted-foreground-1" />
                            <span>
                              {session.completed_at
                                ? format(new Date(session.completed_at), 'MMM d, yyyy')
                                : 'Recently'}
                            </span>
                          </p>
                        </div>

                        <div>
                          <p className="text-[11px] text-muted-foreground-1">Working sets:</p>
                          <p className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
                            <Dumbbell className="size-3.5 shrink-0 text-muted-foreground-1" />
                            <span>{session.total_working_sets} sets</span>
                          </p>
                        </div>

                        <div>
                          <p className="text-[11px] text-muted-foreground-1">Total reps:</p>
                          <p className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
                            <Activity className="size-3.5 shrink-0 text-muted-foreground-1" />
                            <span>{session.total_reps} reps</span>
                          </p>
                        </div>

                        <div className="col-span-2 sm:col-span-2">
                          <p className="text-[11px] text-muted-foreground-1">Summary:</p>
                          <p className="mt-0.5 flex items-center gap-1.5 truncate font-medium text-foreground">
                            <ClipboardList className="size-3.5 shrink-0 text-muted-foreground-1" />
                            <span className="truncate">
                              {session.client_notes || 'Ready for trainer feedback & review'}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-line-1 pt-2.5">
                        <Link
                          to={`/trainer/clients/${session.client_id}?session=${session.id}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                          Review workout <ChevronRight className="size-3.5" />
                        </Link>
                        <div className="flex items-center gap-3">
                          {!selectedClient && (
                            <button
                              type="button"
                              onClick={() => setSearchParams({ clientId: session.client_id })}
                              className="text-xs font-medium text-muted-foreground-1 hover:text-foreground cursor-pointer"
                            >
                              Focus client
                            </button>
                          )}
                          <Link
                            to="/trainer/analytics"
                            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground-1 hover:text-foreground"
                          >
                            <BarChart2 className="size-3.5" /> Metrics
                          </Link>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right-Most Panel: Calendar & Current Goals */}
        <DashboardRightPanel
          calendarTitle={selectedClient ? `${selectedClient.full_name.split(' ')[0]}'s calendar` : 'Calendar'}
          timezone={tz}
          events={calendarEvents}
          calendarLinkTo={
            selectedClient ? `/trainer/calendar?clientId=${selectedClient.id}` : '/trainer/calendar'
          }
          goalsTitle={goalsTitle}
          goalScore={goalScore}
          goalTrendLabel={goalTrendLabel}
          statedGoalText={statedGoalText}
          goalsLinkTo={goalsLinkTo}
          goalsLinkLabel={selectedClient ? 'Open client profile' : 'Open coaching analytics'}
          goalItems={goalItems}
          loading={isLoading}
        />
      </div>

      <InviteClientDialog open={inviteOpen} onOpenChange={setInviteOpen} />
    </div>
  );
}
