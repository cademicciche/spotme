import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart2,
  Calendar as CalendarIcon,
  ChevronRight,
  ClipboardList,
  Dumbbell,
  Eye,
  Lock,
  MessageSquare,
  Play,
  Radio,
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
import { useDeviceMode } from '@/hooks/useDeviceMode';
import { formatDateKeyInTz, formatDateTimeInTz, formatTimeInTz } from '@/lib/timezone';
import { formatVolume, formatWeight } from '@/lib/units';
import { getSessionMode, resolvePlanDaySessionMode } from '@/lib/sessionMode';
import { WEEKDAY_NAMES } from '@/lib/utils';
import {
  useAppointmentsStore,
  usePlanAssignmentsStore,
  useWorkoutFeedbackStore,
  useWorkoutPlansStore,
  useWorkoutSessionsStore,
} from '@/stores';
import type { PlanDay } from '@/types/database';
import { differenceInCalendarDays, eachDayOfInterval, format, startOfWeek, subDays } from 'date-fns';
import { toast } from 'sonner';

const EMPTY_IDS: string[] = [];
const EMPTY_DAYS: PlanDay[] = [];

export function ClientHomePage() {
  const { profile } = useAuth();
  const { isMobile } = useDeviceMode();
  const navigate = useNavigate();
  const unit = profile?.preferred_unit ?? 'lb';
  const tz = profile?.timezone ?? 'America/New_York';
  const clientId = profile?.id ?? null;
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mobileTab, setMobileTab] = useState<'today' | 'activity' | 'schedule'>('today');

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
  const subscribeToClientSessions = useWorkoutSessionsStore((s) => s.subscribeToClientSessions);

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
        includeTrainer: true,
        includeExercisesAndSets: true,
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

  useEffect(() => {
    if (!clientId) return;
    const unsubscribe = subscribeToClientSessions(clientId, `client-home:${clientId}`);

    const silentRefreshSessions = () => {
      fetchSessionsByClient(clientId, {
        queryKey: `client-home:${clientId}`,
        includeTrainer: true,
        includeExercisesAndSets: true,
        silent: true,
        limit: 40,
      }).catch(() => {});
    };

    const intervalId = window.setInterval(silentRefreshSessions, 6_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        silentRefreshSessions();
      }
    };
    window.addEventListener('focus', silentRefreshSessions);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      unsubscribe();
      window.clearInterval(intervalId);
      window.removeEventListener('focus', silentRefreshSessions);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [clientId, subscribeToClientSessions, fetchSessionsByClient]);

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
    const inProgressSessions = sessions
      .filter((s) => s.status === 'in_progress')
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const activeTrainerLedSessions = inProgressSessions.filter(
      (s) => getSessionMode(s) === 'trainer_led'
    );
    const clientInProgress =
      inProgressSessions.find((s) => getSessionMode(s) !== 'trainer_led') ?? null;
    const inProgress = activeTrainerLedSessions[0] ?? clientInProgress;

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
      activeTrainerLedSessions,
      clientInProgress,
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
    const assignment = assignmentsById[assignmentId];
    const day = assignment
      ? (daysByVersionId[assignment.plan_version_id] ?? EMPTY_DAYS).find((x) => x.id === dayId)
      : null;
    if (resolvePlanDaySessionMode(assignment, day) === 'trainer_led') {
      toast.error('This session is trainer-led and can only be started by your trainer.');
      return;
    }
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
  const liveTrainerSession = d.activeTrainerLedSessions[0] ?? null;
  const liveTrainerSetsStats = useMemo(() => {
    if (!liveTrainerSession?.workout_exercises) return null;
    const workingSets = liveTrainerSession.workout_exercises
      .filter((ex) => !ex.is_skipped)
      .flatMap((ex) => ex.workout_sets ?? [])
      .filter((s) => s.set_type === 'working');
    if (workingSets.length === 0) return null;
    const done = workingSets.filter((s) => s.is_completed).length;
    return { done, total: workingSets.length };
  }, [liveTrainerSession]);
  const inProgressIsTrainerLed = d.inProgress
    ? getSessionMode(d.inProgress) === 'trainer_led'
    : false;
  const todaysDayIsTrainerLed =
    d.activeAssignment && d.todaysDay
      ? resolvePlanDaySessionMode(d.activeAssignment, d.todaysDay) === 'trainer_led'
      : false;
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

  const daysSinceLastWorkout = useMemo(() => {
    const latest = [...d.completedSessions]
      .filter((s) => Boolean(s.completed_at))
      .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))[0];
    if (!latest?.completed_at) return null;
    return Math.max(0, differenceInCalendarDays(new Date(), new Date(latest.completed_at)));
  }, [d.completedSessions]);

  // Dedicated oversized athletic mobile Home screen (desktop & tablet unchanged below)
  if (isMobile) {
    return (
      <div className="flex flex-col bg-card">
        {/* Prominent Live Trainer-Led Session Block (always visible above tabs) */}
        {liveTrainerSession && (
          <section
            aria-label="Active trainer-led session"
            className="border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-3.5"
          >
            <div className="rounded-2xl border border-emerald-500/40 bg-card p-4 shadow-sm space-y-3">
              <div className="flex items-start gap-3">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
                  <Radio className="size-6 animate-pulse" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-white">
                      <span className="size-1.5 rounded-full bg-white animate-ping" />
                      Live Now
                    </span>
                    <Badge variant="navy" className="text-[10px]">
                      Trainer-led
                    </Badge>
                  </div>
                  <h2 className="mt-1.5 text-lg font-extrabold leading-tight text-foreground">
                    {liveTrainerSession.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground-1">
                    {liveTrainerSession.trainer?.full_name
                      ? `${liveTrainerSession.trainer.full_name} is leading your workout live.`
                      : 'Your trainer is leading your workout live.'}{' '}
                    View-only — trainer logs all sets.
                  </p>
                  {liveTrainerSetsStats && (
                    <p className="mt-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      {liveTrainerSetsStats.done} / {liveTrainerSetsStats.total} working sets logged
                    </p>
                  )}
                </div>
              </div>
              <Button size="lg" asChild className="w-full bg-emerald-600 hover:bg-emerald-700 text-white">
                <Link to={`/client/workouts/log/${liveTrainerSession.id}`}>
                  <Eye className="size-5" /> Watch Live Session
                </Link>
              </Button>
            </div>
          </section>
        )}

        {/* Top Full-Width Segmented Tab Switcher */}
        <div className="border-b border-line-2 bg-background-1/60 px-4 py-3">
          <div
            role="tablist"
            aria-label="Client home views"
            className="grid grid-cols-3 rounded-2xl bg-surface p-1"
          >
            {(
              [
                { id: 'today', label: 'Today' },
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
        </div>

        {isLoading ? (
          <div className="space-y-4 p-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : mobileTab === 'today' ? (
          <div className="space-y-6 px-4 py-5">
            {/* Oversized Athletic Hero Stat Pair */}
            <div className="grid grid-cols-2 gap-4 px-1">
              <div className="text-center">
                <p className="font-display text-4xl font-black italic tracking-tight tabular-nums text-foreground">
                  {daysSinceLastWorkout ?? '—'}
                </p>
                <p className="mt-1.5 text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                  Days Since Last Workout
                </p>
              </div>
              <div className="text-center">
                <p className="font-display text-4xl font-black italic tracking-tight tabular-nums text-primary">
                  {weeklyPct}%
                </p>
                <p className="mt-1.5 text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                  Weekly Target ({d.weeklyCompletedCount}/{targetWeeklySessions})
                </p>
              </div>
            </div>

            {/* Hero Today's Workout / Resume Spotlight Card */}
            <div className="rounded-3xl border border-primary/25 bg-gradient-to-br from-background-1 to-primary/10 p-5 shadow-xs">
              {d.inProgress ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3.5">
                    <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                      {inProgressIsTrainerLed ? (
                        <Radio className="size-7 animate-pulse" />
                      ) : (
                        <Play className="size-7 fill-current" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <Badge variant="solid" className="mb-1.5 text-[11px] uppercase tracking-wider">
                        {inProgressIsTrainerLed ? 'Live · Trainer-led' : 'In Progress'}
                      </Badge>
                      <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-foreground">
                        {d.inProgress.title}
                      </h1>
                      <p className="mt-1 text-sm text-muted-foreground-1">
                        {inProgressIsTrainerLed
                          ? 'Your trainer is leading this session — view live updates (read-only).'
                          : 'Sets autosaved — pick up right where you left off.'}
                      </p>
                    </div>
                  </div>
                  <Button size="lg" asChild className="w-full">
                    <Link to={`/client/workouts/log/${d.inProgress.id}`}>
                      {inProgressIsTrainerLed ? (
                        <>
                          <Eye className="size-5" /> Watch Live
                        </>
                      ) : (
                        <>
                          <Play className="size-5 fill-current" /> Resume Workout
                        </>
                      )}
                    </Link>
                  </Button>
                </div>
              ) : d.activeAssignment && d.todaysDay ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3.5">
                    <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                      <Dumbbell className="size-7" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-xs font-bold uppercase tracking-widest text-primary">
                          {d.todaysDay.day_of_week === new Date().getDay()
                            ? "Today's Workout"
                            : 'Up Next'}
                        </p>
                        {todaysDayIsTrainerLed && <Badge variant="navy">Trainer-led</Badge>}
                      </div>
                      <h1 className="mt-0.5 text-2xl font-extrabold leading-tight tracking-tight text-foreground">
                        {d.todaysDay.name}
                      </h1>
                      <p className="mt-1 text-xs font-bold uppercase tracking-wider text-muted-foreground-1">
                        {d.todaysDay.plan_exercises?.length ?? 0} Exercises
                        {d.todaysDay.day_of_week != null
                          ? ` · ${WEEKDAY_NAMES[d.todaysDay.day_of_week]}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  {todaysDayIsTrainerLed ? (
                    <div className="flex items-center gap-2 rounded-2xl border border-line-2 bg-card/80 px-4 py-3 text-sm font-semibold text-muted-foreground-1">
                      <Lock className="size-4 shrink-0 text-primary" />
                      <span>Trainer-led session — waiting for your trainer to start.</span>
                    </div>
                  ) : (
                    <Button
                      size="lg"
                      className="w-full"
                      disabled={startingSession}
                      onClick={() =>
                        handleStartSession(d.activeAssignment!.id, d.todaysDay!.id)
                      }
                    >
                      <Play className="size-5 fill-current" />
                      {startingSession ? 'Starting...' : 'Start Workout'}
                    </Button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-4 py-2">
                  <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                    <Dumbbell className="size-7" />
                  </div>
                  <div>
                    <h1 className="text-lg font-extrabold text-foreground">
                      No workout plan assigned yet
                    </h1>
                    <p className="mt-0.5 text-sm text-muted-foreground-1">
                      Once your trainer assigns a plan, today&apos;s workout appears here.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Oversized List Section: Training Highlights */}
            <section className="space-y-3">
              <h2 className="px-1 text-xs font-bold uppercase tracking-widest text-muted-foreground-1">
                Training Overview
              </h2>
              <div className="divide-y divide-line-2 overflow-hidden rounded-2xl border border-card-line bg-card">
                {/* Active Plan Row */}
                <Link
                  to="/client/workouts"
                  className="flex min-h-[82px] items-center justify-between gap-3.5 px-4 py-3.5 active:bg-layer-hover"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-surface text-primary">
                      <ClipboardList className="size-7" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[17px] font-bold text-foreground">
                        {d.activeAssignment?.workout_plans?.name ?? 'Workout Plan'}
                      </p>
                      <p className="mt-0.5 truncate text-sm text-muted-foreground-1">
                        {d.activeAssignment
                          ? `${d.planDays.length} workout days ›`
                          : 'View assigned workouts ›'}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-display text-lg font-extrabold tabular-nums text-primary">
                    {d.weeklyCompletedCount}/{targetWeeklySessions}
                  </span>
                </Link>

                {/* Next Coaching Session Row */}
                <Link
                  to="/client/calendar"
                  className="flex min-h-[82px] items-center justify-between gap-3.5 px-4 py-3.5 active:bg-layer-hover"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-surface text-primary">
                      <CalendarIcon className="size-7" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[17px] font-bold text-foreground">
                        {d.nextAppointment ? d.nextAppointment.title : 'Next Coaching Session'}
                      </p>
                      <p className="mt-0.5 truncate text-sm text-muted-foreground-1">
                        {d.nextAppointment
                          ? `${formatDateTimeInTz(d.nextAppointment.starts_at, tz)} ›`
                          : 'Book an open slot ›'}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold text-primary">
                    {d.nextAppointment ? formatTimeInTz(d.nextAppointment.starts_at, tz) : 'Book'}
                  </span>
                </Link>
              </div>
            </section>

            {/* Oversized List Section: Recent Personal Records */}
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground-1">
                  Recent Personal Records
                </h2>
                <Link
                  to="/client/progress"
                  className="inline-flex min-h-10 items-center text-sm font-bold text-primary"
                >
                  All Progress ›
                </Link>
              </div>

              {d.recentPRs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line-2 px-4 py-6 text-center text-sm text-muted-foreground-1">
                  Complete working sets to unlock personal records.
                </div>
              ) : (
                <div className="divide-y divide-line-2 overflow-hidden rounded-2xl border border-card-line bg-card">
                  {d.recentPRs.map((pr) => (
                    <div
                      key={pr.id}
                      className="flex min-h-[78px] items-center justify-between gap-3.5 px-4 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="flex size-13 shrink-0 items-center justify-center rounded-2xl bg-[#FAF0D1] text-[#A5741E] dark:bg-[#DFB548]/15 dark:text-[#EBC86A]">
                          <Trophy className="size-6" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-base font-bold text-foreground">
                            {pr.workout_exercises.exercise_name}
                          </p>
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground-1">
                            Personal Record
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-display text-base font-extrabold tabular-nums text-primary">
                        {pr.actual_weight_kg ? formatWeight(pr.actual_weight_kg, unit) : 'BW'} ×{' '}
                        {pr.actual_reps ?? '—'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Oversized Coach Feedback Section */}
            {d.recentFeedback.length > 0 && (
              <section className="space-y-3">
                <h2 className="px-1 text-xs font-bold uppercase tracking-widest text-muted-foreground-1">
                  Coach Feedback
                </h2>
                <div className="space-y-2.5">
                  {d.recentFeedback.map((fb) => (
                    <Link
                      key={fb.id}
                      to={`/client/workouts/history/${fb.workout_session_id}`}
                      className="flex items-start gap-3.5 rounded-2xl border border-card-line bg-background-1/50 p-4 active:bg-surface"
                    >
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                        <MessageSquare className="size-5.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] leading-snug text-foreground">{fb.comment}</p>
                        <p className="mt-1.5 text-xs font-semibold text-muted-foreground-1">
                          {fb.trainer?.full_name ?? 'Coach'} ·{' '}
                          {format(new Date(fb.created_at), 'MMM d')}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : mobileTab === 'activity' ? (
          <div className="space-y-5 py-4">
            <div className="grid grid-cols-2 gap-4 px-5">
              <div className="rounded-2xl border border-card-line bg-background-1/60 p-4 text-center">
                <p className="font-display text-3xl font-black italic tabular-nums text-foreground">
                  {totalRecentSets.toLocaleString()}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                  Recent Working Sets
                </p>
              </div>
              <div className="rounded-2xl border border-card-line bg-background-1/60 p-4 text-center">
                <p className="font-display text-3xl font-black italic tabular-nums text-primary">
                  {formatVolume(totalRecentVolumeKg, unit)}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                  Recent Volume
                </p>
              </div>
            </div>

            <div className="border-y border-line-2">
              <ActivityChartCard
                selectorSlot={
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-foreground">
                      Training Activity · 10 Days
                    </span>
                    <Link
                      to="/client/progress"
                      className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-primary"
                    >
                      Progress ›
                    </Link>
                  </div>
                }
                leftMetric={{
                  value: `${weeklyPct}%`,
                  trend: `${d.weeklyCompletedCount}/${targetWeeklySessions} wk`,
                  label: 'Completed workouts',
                }}
                rightMetric={{
                  value: totalRecentSets.toLocaleString(),
                  label: 'Working sets logged',
                }}
                data={chartData}
                diverging
              />
            </div>

            {d.completedSessions.length > 0 && (
              <div className="space-y-3 px-4">
                <h2 className="px-1 text-xs font-bold uppercase tracking-widest text-muted-foreground-1">
                  Completed Workouts
                </h2>
                <div className="divide-y divide-line-2 overflow-hidden rounded-2xl border border-card-line bg-card">
                  {d.completedSessions.slice(0, 6).map((s) => (
                    <Link
                      key={s.id}
                      to={`/client/workouts/history/${s.id}`}
                      className="flex min-h-[78px] items-center justify-between gap-3.5 px-4 py-3 active:bg-layer-hover"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="flex size-13 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                          <Dumbbell className="size-6" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-base font-bold text-foreground">{s.title}</p>
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground-1">
                            {format(new Date(s.completed_at ?? s.created_at), 'MMM d')} ·{' '}
                            {s.total_working_sets} sets ›
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-display text-base font-extrabold tabular-nums text-primary">
                        {formatVolume(s.total_volume_kg, unit)}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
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
        )}
      </div>
    );
  }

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

        <div className="flex items-center gap-3 mobile:w-full mobile:justify-between">
          <Link
            to="/client/workouts"
            className="text-xs font-medium text-muted-foreground-2 transition-colors hover:text-foreground mobile:inline-flex mobile:min-h-11 mobile:items-center mobile:text-sm"
          >
            View plan
          </Link>

          {liveTrainerSession ? (
            <Link
              to={`/client/workouts/log/${liveTrainerSession.id}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 mobile:min-h-11 mobile:px-4 mobile:text-sm"
            >
              <Radio className="size-3.5 animate-pulse" />
              Watch live session
              <ChevronRight className="size-3.5" />
            </Link>
          ) : d.clientInProgress ? (
            <Link
              to={`/client/workouts/log/${d.clientInProgress.id}`}
              className="inline-flex items-center gap-1 rounded-full border border-[#EDD89A] bg-[#FDF8E6] px-3.5 py-1.5 text-xs font-medium text-[#9A6818] transition-colors hover:bg-[#FAF0D1] dark:border-[#DFB548]/35 dark:bg-[#DFB548]/12 dark:text-[#EBC86A] mobile:min-h-11 mobile:px-4 mobile:text-sm"
            >
              Resume workout <ChevronRight className="size-3.5" />
            </Link>
          ) : d.activeAssignment && d.todaysDay && !todaysDayIsTrainerLed ? (
            <button
              type="button"
              disabled={startingSession}
              onClick={() => handleStartSession(d.activeAssignment!.id, d.todaysDay!.id)}
              className="inline-flex items-center gap-1 rounded-full border border-[#EDD89A] bg-[#FDF8E6] px-3.5 py-1.5 text-xs font-medium text-[#9A6818] transition-colors hover:bg-[#FAF0D1] disabled:opacity-50 dark:border-[#DFB548]/35 dark:bg-[#DFB548]/12 dark:text-[#EBC86A] cursor-pointer mobile:min-h-11 mobile:px-4 mobile:text-sm"
            >
              {startingSession ? 'Starting...' : 'Start workout'}
              <ChevronRight className="size-3.5" />
            </button>
          ) : (
            <Link
              to="/client/calendar"
              className="inline-flex items-center gap-1 rounded-full border border-[#EDD89A] bg-[#FDF8E6] px-3.5 py-1.5 text-xs font-medium text-[#9A6818] transition-colors hover:bg-[#FAF0D1] dark:border-[#DFB548]/35 dark:bg-[#DFB548]/12 dark:text-[#EBC86A] mobile:min-h-11 mobile:px-4 mobile:text-sm"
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
              {/* Dedicated Live Trainer-Led Session Block */}
              {liveTrainerSession && (
                <section
                  aria-label="Active trainer-led session"
                  className="border-b border-emerald-500/30 bg-emerald-500/10 px-5 py-4 sm:px-6"
                >
                  <div className="flex flex-col gap-4 rounded-2xl border border-emerald-500/40 bg-card p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3.5">
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                        <Radio className="size-6 animate-pulse" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-white">
                            <span className="size-1.5 rounded-full bg-white animate-ping" />
                            Live Now
                          </span>
                          <Badge variant="navy" className="text-[10px]">
                            Trainer-led
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            Read-only
                          </Badge>
                        </div>
                        <h2 className="mt-1 text-base font-extrabold text-foreground">
                          {liveTrainerSession.title}
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground-1">
                          {liveTrainerSession.trainer?.full_name
                            ? `${liveTrainerSession.trainer.full_name} has started your training session.`
                            : 'Your trainer has started your training session.'}{' '}
                          Follow live updates as sets are logged.
                          {liveTrainerSetsStats
                            ? ` · ${liveTrainerSetsStats.done}/${liveTrainerSetsStats.total} working sets logged`
                            : ''}
                        </p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      asChild
                      className="w-full shrink-0 bg-emerald-600 text-white hover:bg-emerald-700 sm:w-auto"
                    >
                      <Link to={`/client/workouts/log/${liveTrainerSession.id}`}>
                        <Eye className="size-4" /> Watch Live Session
                      </Link>
                    </Button>
                  </div>
                </section>
              )}

              {/* Today's Workout / Resume Spotlight */}
              <div className="border-b border-line-2 bg-background-1/40 px-5 py-4 sm:px-6">
                {d.clientInProgress ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <Badge variant="solid" className="mb-1.5 text-[10px]">
                        In Progress
                      </Badge>
                      <h2 className="text-base font-bold text-foreground">
                        {d.clientInProgress.title}
                      </h2>
                      <p className="text-xs text-muted-foreground-1">
                        Pick up right where you left off — your sets are autosaved.
                      </p>
                    </div>
                    <Button size="sm" asChild className="w-full sm:w-auto">
                      <Link to={`/client/workouts/log/${d.clientInProgress.id}`}>
                        <Play className="size-3.5 fill-current" /> Resume Workout
                      </Link>
                    </Button>
                  </div>
                ) : liveTrainerSession ? (
                  <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground-1">
                    <span className="flex items-center gap-2 font-medium text-foreground">
                      <Lock className="size-3.5 text-primary" />
                      Trainer-led session in progress — your trainer controls starting, logging, and finishing.
                    </span>
                    <Link
                      to={`/client/workouts/log/${liveTrainerSession.id}`}
                      className="shrink-0 font-semibold text-primary hover:underline"
                    >
                      Open live view
                    </Link>
                  </div>
                ) : d.activeAssignment && d.todaysDay ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge className="text-[10px]">
                          {d.todaysDay.day_of_week === new Date().getDay()
                            ? "Today's Workout"
                            : 'Up Next'}
                        </Badge>
                        {todaysDayIsTrainerLed && (
                          <Badge variant="navy" className="text-[10px]">
                            Trainer-led
                          </Badge>
                        )}
                      </div>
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
                    {todaysDayIsTrainerLed ? (
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-line-2 bg-card px-3 py-2 text-xs font-medium text-muted-foreground-1">
                        <Lock className="size-3.5 text-primary" />
                        <span>Waiting for trainer to start</span>
                      </div>
                    ) : (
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
                    )}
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
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line-2 bg-layer px-3 py-1.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-layer-hover disabled:opacity-50 cursor-pointer mobile:min-h-11 mobile:rounded-xl mobile:px-3.5 mobile:text-sm"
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
                        className="text-xs font-medium text-primary hover:underline mobile:inline-flex mobile:min-h-11 mobile:items-center mobile:text-sm"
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
                        className="text-xs font-medium text-primary hover:underline mobile:inline-flex mobile:min-h-11 mobile:items-center mobile:text-sm"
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
