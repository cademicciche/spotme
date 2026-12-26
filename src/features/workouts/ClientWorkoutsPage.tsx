import { useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, ChevronRight, ClipboardList, Dumbbell, Play } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs-switch';
import { useAuth } from '@/features/auth/AuthContext';
import { formatDuration, formatRepRange, formatVolume, formatWeight } from '@/lib/units';
import { WEEKDAY_NAMES } from '@/lib/utils';
import {
  usePlanAssignmentsStore,
  useWorkoutPlansStore,
  useWorkoutSessionsStore,
} from '@/stores';
import type { PlanDay } from '@/types/database';
import { format } from 'date-fns';
import { toast } from 'sonner';

const EMPTY_IDS: string[] = [];
const EMPTY_DAYS: PlanDay[] = [];

export function ClientWorkoutsPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const unit = profile?.preferred_unit ?? 'lb';
  const clientId = profile?.id ?? null;

  const assignmentIds = usePlanAssignmentsStore((s) =>
    clientId ? (s.idsByClientId[clientId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const assignmentsById = usePlanAssignmentsStore((s) => s.byId);
  const plansLoading = usePlanAssignmentsStore((s) => s.loading);
  const fetchAssignmentsByClient = usePlanAssignmentsStore((s) => s.fetchByClient);

  const daysByVersionId = useWorkoutPlansStore((s) => s.daysByVersionId);

  const historyKey = clientId ? `client-history:${clientId}` : '';
  const historyIds = useWorkoutSessionsStore((s) =>
    historyKey ? (s.idsByQueryKey[historyKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const sessionsById = useWorkoutSessionsStore((s) => s.byId);
  const historyLoading = useWorkoutSessionsStore((s) => s.loading);
  const startingSession = useWorkoutSessionsStore((s) => s.saving);
  const fetchSessionsByClient = useWorkoutSessionsStore((s) => s.fetchByClient);
  const startWorkoutSession = useWorkoutSessionsStore((s) => s.startWorkoutSession);

  useEffect(() => {
    if (!clientId) return;
    fetchAssignmentsByClient(clientId, { includeDays: true }).catch(() => {});
    fetchSessionsByClient(clientId, {
      queryKey: `client-history:${clientId}`,
      includePrSets: true,
      limit: 40,
    }).catch(() => {});
  }, [clientId, fetchAssignmentsByClient, fetchSessionsByClient]);

  const activePlansWithDays = useMemo(
    () =>
      assignmentIds
        .map((id) => assignmentsById[id])
        .filter((a) => Boolean(a) && a.status === 'active')
        .map((assignment) => ({
          assignment,
          days: daysByVersionId[assignment.plan_version_id] ?? EMPTY_DAYS,
        })),
    [assignmentIds, assignmentsById, daysByVersionId]
  );

  const historySessions = useMemo(
    () => historyIds.map((id) => sessionsById[id]).filter((s) => Boolean(s)),
    [historyIds, sessionsById]
  );

  const handleStart = async (assignmentId: string, dayId: string) => {
    try {
      const sessionId = await startWorkoutSession({
        plan_assignment_id: assignmentId,
        plan_day_id: dayId,
        scheduled_date: format(new Date(), 'yyyy-MM-dd'),
      });
      navigate(`/client/workouts/log/${sessionId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Unable to start workout');
    }
  };

  const inProgressSessions = historySessions.filter((s) => s.status === 'in_progress');
  const completedSessions = historySessions.filter((s) => s.status === 'completed');

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workouts"
        description="Follow your assigned program, resume active workouts, and review your log."
      />

      {inProgressSessions.length > 0 && (
        <Card className="border-primary/40 bg-primary-soft/45">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <Badge variant="solid">In Progress</Badge>
              <p className="mt-1 font-bold text-foreground">{inProgressSessions[0].title}</p>
              <p className="text-xs text-muted-foreground">
                Started {format(new Date(inProgressSessions[0].started_at ?? inProgressSessions[0].created_at), 'MMM d • h:mm a')}
              </p>
            </div>
            <Button asChild>
              <Link to={`/client/workouts/log/${inProgressSessions[0].id}`}>
                <Play className="h-4 w-4 fill-current" /> Resume
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="plan">
        <TabsList>
          <TabsTrigger value="plan">Assigned Plan</TabsTrigger>
          <TabsTrigger value="history">History ({completedSessions.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="plan" className="space-y-5">
          {plansLoading && activePlansWithDays.length === 0 ? (
            <Skeleton className="h-48" />
          ) : activePlansWithDays.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="h-6 w-6" />}
              title="No active workout plan"
              description="Your trainer has not assigned an active plan yet. Check back soon!"
            />
          ) : (
            activePlansWithDays.map(({ assignment, days }) => (
              <div key={assignment.id} className="space-y-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-extrabold">
                      {assignment.workout_plans?.name}
                    </h2>
                    <Badge variant="outline">
                      v{assignment.plan_versions?.version_number ?? 1}
                    </Badge>
                  </div>
                  {assignment.notes && (
                    <p className="mt-1 text-sm text-muted-foreground">{assignment.notes}</p>
                  )}
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {days.map((day) => {
                    const exList = [...(day.plan_exercises ?? [])].sort(
                      (a, b) => a.sort_order - b.sort_order
                    );
                    return (
                      <Card key={day.id}>
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <CardTitle>{day.name}</CardTitle>
                              <CardDescription>
                                {day.day_of_week != null ? WEEKDAY_NAMES[day.day_of_week] : 'Flexible day'}
                                {' • '}
                                {exList.length} exercise{exList.length === 1 ? '' : 's'}
                              </CardDescription>
                            </div>
                            {!day.is_rest_day && (
                              <Button
                                size="sm"
                                disabled={startingSession}
                                onClick={() => handleStart(assignment.id, day.id)}
                              >
                                <Play className="h-3.5 w-3.5 fill-current" /> Start
                              </Button>
                            )}
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-1.5">
                          {day.is_rest_day ? (
                            <p className="text-xs text-muted-foreground">Active recovery / rest day</p>
                          ) : (
                            exList.map((pe) => (
                              <div
                                key={pe.id}
                                className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-2 text-xs"
                              >
                                <span className="font-semibold text-foreground">
                                  {pe.superset_group && (
                                    <span className="mr-1.5 font-extrabold text-primary">
                                      [{pe.superset_group}]
                                    </span>
                                  )}
                                  {pe.exercise?.name}
                                </span>
                                <span className="text-muted-foreground">
                                  {pe.working_sets}×{formatRepRange(pe.rep_min, pe.rep_max)}
                                  {pe.target_weight_kg
                                    ? ` @ ${formatWeight(pe.target_weight_kg, unit)}`
                                    : ''}
                                </span>
                              </div>
                            ))
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </TabsContent>

        <TabsContent value="history" className="space-y-2.5">
          {historyLoading && historySessions.length === 0 ? (
            <Skeleton className="h-36" />
          ) : completedSessions.length === 0 ? (
            <EmptyState
              icon={<Dumbbell className="h-6 w-6" />}
              title="No completed workouts yet"
              description="Finished workouts appear here with your volume, duration, PRs, and trainer feedback."
            />
          ) : (
            completedSessions.map((s) => {
              const prCount = (s.workout_sets ?? []).filter((ws) => ws.is_pr).length;
              return (
                <Link key={s.id} to={`/client/workouts/history/${s.id}`} className="block">
                  <Card className="transition-colors hover:border-primary/40">
                    <CardContent className="flex items-center justify-between gap-3 p-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          <span className="font-bold text-foreground">{s.title}</span>
                          {prCount > 0 && (
                            <Badge variant="solid">
                              {prCount} PR{prCount > 1 ? 's' : ''}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {format(new Date(s.completed_at ?? s.created_at), 'EEE, MMM d, yyyy')}
                          {' • '}
                          {formatDuration(s.duration_seconds)} • {s.total_working_sets} sets •{' '}
                          {formatVolume(s.total_volume_kg, unit)}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </CardContent>
                  </Card>
                </Link>
              );
            })
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
