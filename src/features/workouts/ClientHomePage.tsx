import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart2,
  Calendar as CalendarIcon,
  ChevronRight,
  ClipboardList,
  Dumbbell,
  MessageSquare,
  Play,
  RefreshCw,
  Trophy,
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
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/AuthContext';
import { formatDateKeyInTz, formatDateTimeInTz, formatTimeInTz } from '@/lib/timezone';
import { formatVolume, formatWeight } from '@/lib/units';
import { WEEKDAY_NAMES } from '@/lib/utils';
import {
  useAppointmentsStore,
  usePlanAssignmentsStore,
  useWorkoutFeedbackStore,
  useWorkoutPlansStore,
  useWorkoutSessionsStore,
} from '@/stores';
import type { PlanDay } from '@/types/database';
import { eachDayOfInterval, format, startOfWeek, subDays } from 'date-fns';
import { toast } from 'sonner';

const EMPTY_IDS: string[] = [];
const EMPTY_DAYS: PlanDay[] = [];

export function ClientHomePage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const unit = profile?.preferred_unit ?? 'lb';
  const tz = profile?.timezone ?? 'America/New_York';
  const clientId = profile?.id ?? null;
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const sessionQueryKey = clientId ? `client-home:${clientId}` : '';
  const sessionIds = useWorkoutSessionsStore((s) =>
    sessionQueryKey ? (s.idsByQueryKey[sessionQueryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const sessionsById = useWorkoutSessionsStore((s) => s.byId);
  const recentPRs = useWorkoutSessionsStore((s) => s.recentPrSets);
  const startingSession = useWorkoutSessionsStore((s) => s.saving);
  const fetchSessionsByClient = useWorkoutSessionsStore((s) => s.fetchByClient);
  const fetchRecentPrSets = useWorkoutSessionsStore((s) => s.fetchRecentPrSets);
  const startWorkoutSession = useWorkoutSessionsStore((s) => s.startWorkoutSession);

  const assignmentIds = usePlanAssignmentsStore((s) =>
    clientId ? (s.idsByClientId[clientId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const assignmentsById = usePlanAssignmentsStore((s) => s.byId);
  const fetchAssignmentsByClient = usePlanAssignmentsStore((s) => s.fetchByClient);

  const daysByVersionId = useWorkoutPlansStore((s) => s.daysByVersionId);

  const apptQueryKey = clientId ? `client-home-calendar:${clientId}` : '';
  const apptIds = useAppointmentsStore((s) =>
    apptQueryKey ? (s.idsByQueryKey[apptQueryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const apptsById = useAppointmentsStore((s) => s.byId);
  const fetchAppointmentsByClient = useAppointmentsStore((s) => s.fetchByClient);

  const feedbackIds = useWorkoutFeedbackStore((s) =>
    clientId ? (s.idsByClientId[clientId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const feedbackById = useWorkoutFeedbackStore((s) => s.byId);
  const fetchFeedbackByClient = useWorkoutFeedbackStore((s) => s.fetchByClient);

  const loadClientData = useCallback(async () => {
    if (!clientId) return;
    await Promise.all([
      fetchSessionsByClient(clientId, {
        queryKey: `client-home:${clientId}`,
        limit: 40,
      }),
      fetchAssignmentsByClient(clientId, { includeDays: true }),
      fetchAppointmentsByClient(clientId, {
        queryKey: `client-home-calendar:${clientId}`,
        ascending: true,
        limit: 30,
      }),
      fetchFeedbackByClient(clientId, 4),
      fetchRecentPrSets(4),
    ]);
  }, [
    clientId,
    fetchSessionsByClient,
    fetchAssignmentsByClient,
    fetchAppointmentsByClient,
    fetchFeedbackByClient,
    fetchRecentPrSets,
  ]);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    loadClientData()
      .catch(() => {})
      .finally(() => {
        if (active) setInitialLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clientId, loadClientData]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadClientData();
    } catch {
      // handled in stores
    } finally {
      setRefreshing(false);
    }
  };

  const homeData = useMemo(() => {
    const sessions = sessionIds.map((id) => sessionsById[id]).filter((s) => Boolean(s));
    const inProgress =
      sessions
        .filter((s) => s.status === 'in_progress')
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0] ?? null;

    const completedSessions = sessions.filter((s) => s.status === 'completed');
    const weekStartMs = startOfWeek(new Date(), { weekStartsOn: 1 }).getTime();
    const weeklyCompletedCount = completedSessions.filter(
      (s) => s.completed_at != null && new Date(s.completed_at).getTime() >= weekStartMs
    ).length;

    const activeAssignment =
      assignmentIds
        .map((id) => assignmentsById[id])
        .find((a) => Boolean(a) && a.status === 'active') ?? null;

    const planDays = activeAssignment
      ? (daysByVersionId[activeAssignment.plan_version_id] ?? EMPTY_DAYS)
      : EMPTY_DAYS;

    const todayDow = new Date().getDay();
    const todaysDay =
      planDays.find((d) => d.day_of_week === todayDow && !d.is_rest_day) ??
      planDays.find((d) => !d.is_rest_day) ??
      null;

    const appointments = apptIds.map((id) => apptsById[id]).filter((a) => Boolean(a));
    const nowMs = Date.now();
    const upcomingAppointments = appointments.filter(
      (a) => a.status === 'scheduled' && new Date(a.starts_at).getTime() >= nowMs
    );
    const nextAppointment = upcomingAppointments[0] ?? null;

    const recentFeedback = feedbackIds
      .slice(0, 4)
      .map((id) => feedbackById[id])
      .filter((f) => Boolean(f));

    return {
      sessions,
      completedSessions,
      inProgress,
      activeAssignment,
      planDays,
      todaysDay,
      appointments,
      upcomingAppointments,
      nextAppointment,
      weeklyCompletedCount,
      recentFeedback,
      recentPRs,
    };
  }, [
    sessionIds,
    sessionsById,
    assignmentIds,
    assignmentsById,
    daysByVersionId,
    apptIds,
    apptsById,
    feedbackIds,
    feedbackById,
    recentPRs,
  ]);

  const handleStartSession = async (assignmentId: string, dayId: string) => {
    try {
      const sessionId = await startWorkoutSession({
        plan_assignment_id: assignmentId,
        plan_day_id: dayId,
        scheduled_date: format(new Date(), 'yyyy-MM-dd'),
      });
      navigate(`/client/workouts/log/${sessionId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start workout');
    }
  };

  const d = homeData;
  const isLoading =
    initialLoading &&
    !d.inProgress &&
    !d.activeAssignment &&
    !d.nextAppointment &&
    d.recentFeedback.length === 0;

  const targetWeeklySessions = Math.max(
    1,
    d.planDays.filter((day) => !day.is_rest_day && day.week_number === 1).length || 3
  );
  const weeklyPct = Math.min(
    100,
    Math.round((d.weeklyCompletedCount / targetWeeklySessions) * 100)
  );

  // 10-day training chart matching Image 1's aesthetic
  const chartData: ActivityChartPoint[] = useMemo(() => {
    const end = new Date();
    const start = subDays(end, 9);
    const days = eachDayOfInterval({ start, end });

    return days.map((day) => {
      const key = format(day, 'yyyy-MM-dd');
      let workingSets = 0;
      let completedCount = 0;

      for (const s of d.sessions) {
        const dtKey = formatDateKeyInTz(s.completed_at ?? s.created_at, tz);
        if (dtKey === key) {
          workingSets += Number(s.total_working_sets || 0);
          if (s.status === 'completed') completedCount += 1;
        }
      }

      return {
        label: format(day, 'd MMM'),
        secondary: workingSets,
        primary: completedCount,
      };
    });
  }, [d.sessions, tz]);

  const totalRecentSets = useMemo(
    () => d.completedSessions.slice(0, 10).reduce((acc, s) => acc + Number(s.total_working_sets || 0), 0),
    [d.completedSessions]
  );
  const totalRecentVolumeKg = useMemo(
    () => d.completedSessions.slice(0, 10).reduce((acc, s) => acc + Number(s.total_volume_kg || 0), 0),
    [d.completedSessions]
  );

  // Calendar events for the right-most panel
  const calendarEvents: MiniCalendarEvent[] = useMemo(() => {
    const apptEvents: MiniCalendarEvent[] = d.appointments
      .filter((a) => a.status !== 'cancelled')
      .map((appt) => ({
        id: `appt-${appt.id}`,
        kind: 'appointment',
        title: appt.title,
        subtitle: appt.trainer?.full_name ?? appt.location ?? undefined,
        dateKey: formatDateKeyInTz(appt.starts_at, tz),
        timeLabel: formatTimeInTz(appt.starts_at, tz),
        avatarName: appt.trainer?.full_name ?? 'Coach',
        avatarUrl: appt.trainer?.avatar_url,
        status: appt.status,
        to: '/client/calendar',
      }));

    const workoutEvents: MiniCalendarEvent[] = d.sessions
      .filter((s) => Boolean(s.scheduled_date || s.completed_at))
      .slice(0, 20)
      .map((s) => ({
        id: `workout-${s.id}`,
        kind: 'workout',
        title: s.title,
        subtitle: s.status === 'completed' ? `${s.total_working_sets} sets` : s.status.replace('_', ' '),
        dateKey: s.scheduled_date ?? formatDateKeyInTz(s.completed_at ?? s.created_at, tz),
        status: s.status,
        to:
          s.status === 'in_progress'
            ? `/client/workouts/log/${s.id}`
            : `/client/workouts/history/${s.id}`,
      }));

    return [...apptEvents, ...workoutEvents];
  }, [d.appointments, d.sessions, tz]);

  // Current goals rows for the right-most panel
  const goalItems: GoalMetricRow[] = useMemo(() => {
    const weeklyLevel: 1 | 2 | 3 =
      weeklyPct >= 100 ? 3 : weeklyPct >= 50 ? 2 : 1;
    const planLevel: 1 | 2 | 3 = d.activeAssignment ? 3 : 1;
    const sessionLevel: 1 | 2 | 3 = d.nextAppointment ? 3 : 2;
    const prLevel: 1 | 2 | 3 = d.recentPRs.length > 0 ? 3 : 2;

    return [
      {
        id: 'weekly-workouts',
        label: 'Weekly workout target',
        value: `${d.weeklyCompletedCount} of ${targetWeeklySessions} workouts`,
        level: weeklyLevel,
        statusLabel: weeklyLevel === 3 ? 'Good' : weeklyLevel === 2 ? 'On track' : 'Start',
      },
      {
        id: 'active-plan',
        label: 'Active training plan',
        value: d.activeAssignment?.workout_plans?.name ?? 'Waiting for plan',
        level: planLevel,
        statusLabel: planLevel === 3 ? 'Active' : 'Pending',
      },
      {
        id: 'next-session',
        label: 'Coaching sessions',
        value: d.nextAppointment
          ? formatDateTimeInTz(d.nextAppointment.starts_at, tz)
          : 'No session booked',
        level: sessionLevel,
        statusLabel: sessionLevel === 3 ? 'Booked' : 'Open',
      },
      {
        id: 'recent-prs',
        label: 'Personal records',
        value: `${d.recentPRs.length} recent PRs`,
        level: prLevel,
        statusLabel: d.recentPRs.length > 0 ? 'Strong' : 'Building',
      },
      {
        id: 'coach-feedback',
        label: 'Coach feedback',
        value: `${d.recentFeedback.length} recent notes`,
        level: d.recentFeedback.length > 0 ? 3 : 2,
        statusLabel: d.recentFeedback.length > 0 ? 'Reviewed' : 'Synced',
      },
    ];
  }, [
    weeklyPct,
    d.weeklyCompletedCount,
    targetWeeklySessions,
    d.activeAssignment,
    d.nextAppointment,
    d.recentPRs.length,
    d.recentFeedback.length,
    tz,
  ]);

  const goalScore = useMemo(() => {
    const base =
      (weeklyPct / 100) * 55 +
      (d.activeAssignment ? 20 : 0) +
      (d.nextAppointment ? 15 : 5) +
      (profile?.goals?.trim() ? 10 : 0);
    return Math.min(100, Math.round(base));
  }, [weeklyPct, d.activeAssignment, d.nextAppointment, profile?.goals]);

  return (
    <div className="flex h-full flex-col">
      {/* Top White Canvas Title Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-2 px-5 py-3.5 sm:px-6">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
            Dashboard
          </h1>
          <span className="text-xs text-muted-foreground-1">
            {format(new Date(), 'EEEE, MMM d')} · Hey {profile?.full_name.split(' ')[0] ?? 'there'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/client/workouts"
            className="text-xs font-medium text-muted-foreground-2 transition-colors hover:text-foreground"
          >
            View plan
          </Link>

          {d.inProgress ? (
            <Link
              to={`/client/workouts/log/${d.inProgress.id}`}
              className="inline-flex items-center gap-1 rounded-full border border-[#EDD89A] bg-[#FDF8E6] px-3.5 py-1.5 text-xs font-medium text-[#9A6818] transition-colors hover:bg-[#FAF0D1] dark:border-[#DFB548]/35 dark:bg-[#DFB548]/12 dark:text-[#EBC86A]"
            >
              Resume workout <ChevronRight className="size-3.5" />
            </Link>
          ) : d.activeAssignment && d.todaysDay ? (
            <button
              type="button"
              disabled={startingSession}
              onClick={() => handleStartSession(d.activeAssignment!.id, d.todaysDay!.id)}
              className="inline-flex items-center gap-1 rounded-full border border-[#EDD89A] bg-[#FDF8E6] px-3.5 py-1.5 text-xs font-medium text-[#9A6818] transition-colors hover:bg-[#FAF0D1] disabled:opacity-50 dark:border-[#DFB548]/35 dark:bg-[#DFB548]/12 dark:text-[#EBC86A] cursor-pointer"
            >
              {startingSession ? 'Starting...' : 'Start workout'}
              <ChevronRight className="size-3.5" />
            </button>
          ) : (
            <Link
              to="/client/calendar"
              className="inline-flex items-center gap-1 rounded-full border border-[#EDD89A] bg-[#FDF8E6] px-3.5 py-1.5 text-xs font-medium text-[#9A6818] transition-colors hover:bg-[#FAF0D1] dark:border-[#DFB548]/35 dark:bg-[#DFB548]/12 dark:text-[#EBC86A]"
            >
              Book session <ChevronRight className="size-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Two-Column Interior: Center Training Hub | Right Calendar & Current Goals */}
      <div className="grid flex-1 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_336px]">
        {/* Left/Center Main Column */}
        <div className="flex min-w-0 flex-col">
          {isLoading ? (
            <div className="space-y-4 p-6">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-60 w-full" />
            </div>
          ) : (
            <>
              {/* Today's Workout / Resume Spotlight */}
              <div className="border-b border-line-2 bg-background-1/40 px-5 py-4 sm:px-6">
                {d.inProgress ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <Badge variant="solid" className="mb-1.5 text-[10px]">
                        In Progress
                      </Badge>
                      <h2 className="text-base font-bold text-foreground">
                        {d.inProgress.title}
                      </h2>
                      <p className="text-xs text-muted-foreground-1">
                        Pick up right where you left off — your sets are autosaved.
                      </p>
                    </div>
                    <Button size="sm" asChild className="w-full sm:w-auto">
                      <Link to={`/client/workouts/log/${d.inProgress.id}`}>
                        <Play className="size-3.5 fill-current" /> Resume Workout
                      </Link>
                    </Button>
                  </div>
                ) : d.activeAssignment && d.todaysDay ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <Badge className="mb-1.5 text-[10px]">
                        {d.todaysDay.day_of_week === new Date().getDay()
                          ? "Today's Workout"
                          : 'Up Next'}
                      </Badge>
                      <h2 className="text-base font-bold text-foreground">
                        {d.todaysDay.name}
                      </h2>
                      <p className="text-xs text-muted-foreground-1">
                        {d.activeAssignment.workout_plans?.name} ·{' '}
                        {d.todaysDay.plan_exercises?.length ?? 0} exercises
                        {d.todaysDay.day_of_week != null
                          ? ` · ${WEEKDAY_NAMES[d.todaysDay.day_of_week]}`
                          : ''}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      className="w-full sm:w-auto"
                      disabled={startingSession}
                      onClick={() =>
                        handleStartSession(d.activeAssignment!.id, d.todaysDay!.id)
                      }
                    >
                      <Play className="size-3.5 fill-current" />
                      {startingSession ? 'Starting...' : 'Start Workout'}
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 py-1">
                    <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Dumbbell className="size-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        No workout plan assigned yet
                      </p>
                      <p className="text-xs text-muted-foreground-1">
                        Once your trainer assigns a plan, today&apos;s workout will appear right here.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Training Activity Chart */}
              <div className="border-b border-line-2">
                <ActivityChartCard
                  selectorSlot={
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-foreground">
                        Training activity · Last 10 days
                      </span>
                      <Link
                        to="/client/progress"
                        className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground-1 hover:text-foreground"
                      >
                        <BarChart2 className="size-3.5" /> Full progress
                      </Link>
                    </div>
                  }
                  leftMetric={{
                    value: `${weeklyPct}%`,
                    trend: `${d.weeklyCompletedCount}/${targetWeeklySessions} this week`,
                    label: 'Completed workouts',
                  }}
                  rightMetric={{
                    value: totalRecentSets.toLocaleString(),
                    trend: totalRecentVolumeKg > 0 ? formatVolume(totalRecentVolumeKg, unit) : undefined,
                    label: 'Working sets logged',
                  }}
                  data={chartData}
                  diverging
                  emptyMessage="Complete workouts to see your daily set volume and session cadence."
                />
              </div>

              {/* Bottom Section: Active Plan, Recent Workouts, PRs & Coach Feedback */}
              <div className="flex-1 space-y-6 p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Recent workouts &amp; plan
                    </h2>
                    <p className="text-xs text-muted-foreground-1">
                      Your active program, recent sessions, personal records, and coaching notes
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRefresh}
                    disabled={refreshing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line-2 bg-layer px-3 py-1.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-layer-hover disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>

                {/* Active Plan Editorial Card */}
                {d.activeAssignment && (
                  <div className="flex flex-col gap-4 rounded-xl border border-line-2 p-4 sm:flex-row sm:items-center">
                    <div className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-line-2 bg-gradient-to-br from-background-1 to-[#F6EFE2] text-primary dark:from-surface dark:to-[#2C261E]">
                      <ClipboardList className="size-7" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div>
                        <p className="text-[11px] text-muted-foreground-1">Active workout plan:</p>
                        <h3 className="truncate text-sm font-semibold text-foreground">
                          {d.activeAssignment.workout_plans?.name}
                        </h3>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                        <div>
                          <p className="text-[11px] text-muted-foreground-1">Started:</p>
                          <p className="font-medium text-foreground">
                            {d.activeAssignment.start_date}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground-1">Workout days:</p>
                          <p className="font-medium text-foreground">{d.planDays.length} days</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground-1">Weekly target:</p>
                          <p className="font-medium text-foreground">
                            {d.weeklyCompletedCount} / {targetWeeklySessions} done
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between border-t border-line-1 pt-2">
                        <Link
                          to="/client/workouts"
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                          Open plan <ChevronRight className="size-3.5" />
                        </Link>
                        <Link
                          to="/client/progress"
                          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground-1 hover:text-foreground"
                        >
                          <BarChart2 className="size-3.5" /> Metrics
                        </Link>
                      </div>
                    </div>
                  </div>
                )}

                {/* Recent PRs & Trainer Feedback */}
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-line-2 p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Trophy className="size-3.5 text-primary" /> Recent Personal Records
                      </h3>
                      <Link
                        to="/client/progress"
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        View all
                      </Link>
                    </div>
                    {d.recentPRs.length === 0 ? (
                      <p className="text-xs text-muted-foreground-1">
                        Complete working sets to unlock personal records.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {d.recentPRs.map((pr) => (
                          <div
                            key={pr.id}
                            className="flex items-center justify-between rounded-lg bg-background-1/70 px-3 py-2 text-xs"
                          >
                            <span className="truncate font-medium text-foreground">
                              {pr.workout_exercises.exercise_name}
                            </span>
                            <span className="shrink-0 font-semibold text-primary">
                              {pr.actual_weight_kg
                                ? formatWeight(pr.actual_weight_kg, unit)
                                : 'BW'}{' '}
                              × {pr.actual_reps ?? '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-line-2 p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <MessageSquare className="size-3.5 text-primary" /> Trainer Feedback
                      </h3>
                      <Link
                        to="/client/workouts"
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        History
                      </Link>
                    </div>
                    {d.recentFeedback.length === 0 ? (
                      <p className="text-xs text-muted-foreground-1">
                        Coaching notes will appear here after your trainer reviews a workout.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {d.recentFeedback.map((fb) => (
                          <Link
                            key={fb.id}
                            to={`/client/workouts/history/${fb.workout_session_id}`}
                            className="block rounded-lg border border-line-2 bg-card p-2.5 text-xs transition-colors hover:border-primary/40"
                          >
                            <p className="line-clamp-2 text-foreground">{fb.comment}</p>
                            <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground-1">
                              <CalendarIcon className="size-3" />
                              {fb.trainer?.full_name ?? 'Coach'} ·{' '}
                              {format(new Date(fb.created_at), 'MMM d')}
                            </p>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {d.completedSessions.length === 0 && !d.activeAssignment && (
                  <EmptyState
                    icon={<Dumbbell className="size-5" />}
                    title="Ready to get started"
                    description="Your recent workouts and progress highlights will appear here once you log your first session."
                    className="py-8"
                  />
                )}
              </div>
            </>
          )}
        </div>

        {/* Right-Most Panel: Client Calendar & Current Goals */}
        <DashboardRightPanel
          calendarTitle="Calendar"
          timezone={tz}
          events={calendarEvents}
          calendarLinkTo="/client/calendar"
          goalsTitle="Current goals"
          goalScore={goalScore}
          goalTrendLabel={`${weeklyPct}% weekly`}
          statedGoalText={
            profile?.goals?.trim() || 'Add your fitness goals in Profile to track them here.'
          }
          goalsLinkTo="/client/profile"
          goalsLinkLabel="Edit profile and goals"
          goalItems={goalItems}
          loading={isLoading}
        />
      </div>
    </div>
  );
}
