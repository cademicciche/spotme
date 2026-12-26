import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, ChevronRight, ClipboardList, Dumbbell, Play } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs-switch';
import { useAuth } from '@/features/auth/AuthContext';
import { supabase } from '@/lib/supabase';
import { formatDuration, formatRepRange, formatVolume, formatWeight } from '@/lib/units';
import { WEEKDAY_NAMES } from '@/lib/utils';
import type { PlanAssignment, PlanDay, WorkoutSession } from '@/types/database';
import { format } from 'date-fns';
import { toast } from 'sonner';

export function ClientWorkoutsPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const unit = profile?.preferred_unit ?? 'lb';

  const planQuery = useQuery({
    queryKey: ['client-active-plans', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const { data: assignments, error } = await supabase
        .from('plan_assignments')
        .select('*, workout_plans(*), plan_versions(*)')
        .eq('client_id', profile!.id)
        .eq('status', 'active')
        .order('created_at', { ascending: false });
      if (error) throw error;

      const typed = (assignments ?? []) as PlanAssignment[];
      const withDays = await Promise.all(
        typed.map(async (a) => {
          const { data: days } = await supabase
            .from('plan_days')
            .select('*, plan_exercises(*, exercise:exercises(*))')
            .eq('plan_version_id', a.plan_version_id)
            .order('week_number')
            .order('day_order');
          return { assignment: a, days: (days ?? []) as PlanDay[] };
        })
      );
      return withDays;
    },
  });

  const historyQuery = useQuery({
    queryKey: ['client-workout-history', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workout_sessions')
        .select('*, workout_sets(id, is_pr)')
        .eq('client_id', profile!.id)
        .order('created_at', { ascending: false })
        .limit(40);
      if (error) throw error;
      return (data ?? []) as Array<WorkoutSession & { workout_sets?: Array<{ id: string; is_pr: boolean }> }>;
    },
  });

  const startMutation = useMutation({
    mutationFn: async ({ assignmentId, dayId }: { assignmentId: string; dayId: string }) => {
      const { data, error } = await supabase.rpc('start_workout_session', {
        p_plan_assignment_id: assignmentId,
        p_plan_day_id: dayId,
        p_scheduled_date: format(new Date(), 'yyyy-MM-dd'),
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (sessionId) => navigate(`/client/workouts/log/${sessionId}`),
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Unable to start workout'),
  });

  const inProgressSessions = (historyQuery.data ?? []).filter((s) => s.status === 'in_progress');
  const completedSessions = (historyQuery.data ?? []).filter((s) => s.status === 'completed');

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
          {planQuery.isLoading ? (
            <Skeleton className="h-48" />
          ) : (planQuery.data ?? []).length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="h-6 w-6" />}
              title="No active workout plan"
              description="Your trainer has not assigned an active plan yet. Check back soon!"
            />
          ) : (
            planQuery.data!.map(({ assignment, days }) => (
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
                                disabled={startMutation.isPending}
                                onClick={() =>
                                  startMutation.mutate({
                                    assignmentId: assignment.id,
                                    dayId: day.id,
                                  })
                                }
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
          {historyQuery.isLoading ? (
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
