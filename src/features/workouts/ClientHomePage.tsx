import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Dumbbell,
  Flame,
  MessageSquare,
  Play,
  Trophy,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/AuthContext';
import { formatDateTimeInTz } from '@/lib/timezone';
import { formatWeight } from '@/lib/units';
import { WEEKDAY_NAMES } from '@/lib/utils';
import {
  useAppointmentsStore,
  usePlanAssignmentsStore,
  useWorkoutFeedbackStore,
  useWorkoutPlansStore,
  useWorkoutSessionsStore,
} from '@/stores';
import type { PlanDay } from '@/types/database';
import { format, startOfWeek } from 'date-fns';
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

  const apptQueryKey = clientId ? `client-home-next:${clientId}` : '';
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

  useEffect(() => {
    if (!clientId) return;
    let active = true;

    Promise.all([
      fetchSessionsByClient(clientId, {
        queryKey: `client-home:${clientId}`,
        limit: 40,
      }),
      fetchAssignmentsByClient(clientId, { includeDays: true }),
      fetchAppointmentsByClient(clientId, {
        queryKey: `client-home-next:${clientId}`,
        upcomingOnly: true,
        limit: 1,
      }),
      fetchFeedbackByClient(clientId, 3),
      fetchRecentPrSets(4),
    ])
      .catch(() => {})
      .finally(() => {
        if (active) setInitialLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    clientId,
    fetchSessionsByClient,
    fetchAssignmentsByClient,
    fetchAppointmentsByClient,
    fetchFeedbackByClient,
    fetchRecentPrSets,
  ]);

  const homeData = useMemo(() => {
    const sessions = sessionIds.map((id) => sessionsById[id]).filter((s) => Boolean(s));
    const inProgress =
      sessions
        .filter((s) => s.status === 'in_progress')
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0] ?? null;

    const weekStartMs = startOfWeek(new Date(), { weekStartsOn: 1 }).getTime();
    const weeklyCompletedCount = sessions.filter(
      (s) =>
        s.status === 'completed' &&
        s.completed_at != null &&
        new Date(s.completed_at).getTime() >= weekStartMs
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

    const nextAppointment = apptIds[0] ? (apptsById[apptIds[0]] ?? null) : null;
    const recentFeedback = feedbackIds
      .slice(0, 3)
      .map((id) => feedbackById[id])
      .filter((f) => Boolean(f));

    return {
      inProgress,
      activeAssignment,
      planDays,
      todaysDay,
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
  const weeklyPct = Math.min(100, Math.round((d.weeklyCompletedCount / targetWeeklySessions) * 100));

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">
          {format(new Date(), 'EEEE, MMMM d')}
        </p>
        <h1 className="mt-0.5 text-2xl font-extrabold">
          Hey {profile?.full_name.split(' ')[0] ?? 'there'}
        </h1>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-44" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        </div>
      ) : (
        <>
          {/* Hero: Resume or Today's Workout */}
          <Card className="overflow-hidden border-primary/25 bg-gradient-to-br from-card to-primary/10">
            <CardContent className="p-5 sm:p-6">
              {d?.inProgress ? (
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <Badge variant="solid" className="mb-2">
                      In Progress
                    </Badge>
                    <h2 className="text-xl font-extrabold text-foreground">
                      {d.inProgress.title}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Pick up right where you left off — your sets are autosaved.
                    </p>
                  </div>
                  <Button size="lg" asChild className="w-full sm:w-auto">
                    <Link to={`/client/workouts/log/${d.inProgress.id}`}>
                      <Play className="h-4 w-4 fill-current" /> Resume Workout
                    </Link>
                  </Button>
                </div>
              ) : d?.activeAssignment && d.todaysDay ? (
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <Badge className="mb-2">
                      {d.todaysDay.day_of_week === new Date().getDay()
                        ? "Today's Workout"
                        : 'Up Next'}
                    </Badge>
                    <h2 className="text-xl font-extrabold text-foreground">
                      {d.todaysDay.name}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {d.activeAssignment.workout_plans?.name} •{' '}
                      {d.todaysDay.plan_exercises?.length ?? 0} exercises
                      {d.todaysDay.day_of_week != null
                        ? ` • ${WEEKDAY_NAMES[d.todaysDay.day_of_week]}`
                        : ''}
                    </p>
                  </div>
                  <Button
                    size="lg"
                    className="w-full sm:w-auto"
                    disabled={startingSession}
                    onClick={() =>
                      handleStartSession(d.activeAssignment!.id, d.todaysDay!.id)
                    }
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {startingSession ? 'Starting...' : 'Start Workout'}
                  </Button>
                </div>
              ) : (
                <EmptyState
                  icon={<Dumbbell className="h-6 w-6" />}
                  title="No workout plan assigned yet"
                  description="Once your trainer assigns a plan, today's workout will appear right here."
                  className="border-0 bg-transparent py-4"
                />
              )}
            </CardContent>
          </Card>

          {/* Weekly Completion & Next Appointment */}
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <Flame className="h-4 w-4 text-primary" /> Weekly Completion
                  </span>
                  <span className="font-extrabold text-primary">{weeklyPct}%</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className="flex h-2 w-full overflow-hidden rounded-full bg-surface"
                  role="progressbar"
                  aria-valuenow={weeklyPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="flex flex-col justify-center overflow-hidden rounded-full bg-primary transition-all duration-500"
                    style={{ width: `${weeklyPct}%` }}
                  />
                </div>
                <p className="mt-2.5 text-xs text-muted-foreground-1">
                  <strong className="text-foreground">{d?.weeklyCompletedCount ?? 0}</strong> of{' '}
                  {targetWeeklySessions} planned workouts completed this week.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Calendar className="h-4 w-4 text-primary" /> Next Session
                </CardTitle>
                <Button variant="ghost" size="sm" asChild className="h-7 px-2 text-xs">
                  <Link to="/client/calendar">
                    Book <ArrowRight className="h-3 w-3" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent>
                {d?.nextAppointment ? (
                  <div>
                    <p className="font-bold text-foreground">{d.nextAppointment.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatDateTimeInTz(d.nextAppointment.starts_at, tz)}
                    </p>
                    {d.nextAppointment.location && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {d.nextAppointment.location}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No upcoming sessions booked. Browse your trainer&apos;s available slots on the
                    Calendar tab.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Active Plan, Recent PRs & Trainer Feedback */}
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Trophy className="h-4 w-4 text-primary" /> Recent Personal Records
                  </CardTitle>
                  <CardDescription>Auto-detected from completed working sets</CardDescription>
                </div>
                <Link to="/client/progress" className="text-xs font-semibold text-primary">
                  Progress
                </Link>
              </CardHeader>
              <CardContent>
                {(d?.recentPRs ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Complete workouts to unlock personal records.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {d!.recentPRs.map((pr) => (
                      <div
                        key={pr.id}
                        className="flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2 text-xs"
                      >
                        <span className="font-semibold">{pr.workout_exercises.exercise_name}</span>
                        <span className="font-bold text-primary">
                          {pr.actual_weight_kg ? formatWeight(pr.actual_weight_kg, unit) : 'BW'} ×{' '}
                          {pr.actual_reps ?? '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <MessageSquare className="h-4 w-4 text-primary" /> Trainer Feedback
                </CardTitle>
                <CardDescription>Coaching notes on your recent workouts</CardDescription>
              </CardHeader>
              <CardContent>
                {(d?.recentFeedback ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Feedback from your trainer will show up here after your workouts are reviewed.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {d!.recentFeedback.map((fb) => (
                      <Link
                        key={fb.id}
                        to={`/client/workouts/history/${fb.workout_session_id}`}
                        className="block rounded-xl border border-border p-3 text-xs transition-colors hover:border-primary/40"
                      >
                        <p className="text-foreground">{fb.comment}</p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {fb.trainer?.full_name ?? 'Coach'} •{' '}
                          {format(new Date(fb.created_at), 'MMM d')}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {d?.activeAssignment && (
            <Card>
              <CardContent className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <ClipboardList className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">{d.activeAssignment.workout_plans?.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Started {d.activeAssignment.start_date} • {d.planDays.length} workout days
                    </p>
                  </div>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link to="/client/workouts">
                    <CheckCircle2 className="h-3.5 w-3.5" /> View Plan
                  </Link>
                </Button>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
