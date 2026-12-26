import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calendar,
  ClipboardList,
  Dumbbell,
  Lock,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  Trophy,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState, ErrorState, Skeleton, UserAvatar } from '@/components/ui/feedback';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs-switch';
import { useAuth } from '@/features/auth/AuthContext';
import { supabase } from '@/lib/supabase';
import { formatDateTimeInTz } from '@/lib/timezone';
import { formatDistance, formatDuration, formatVolume, formatWeight } from '@/lib/units';
import type {
  Appointment,
  PlanAssignment,
  Profile,
  RelationshipStatus,
  TrainerClient,
  TrainerNote,
  WorkoutSession,
} from '@/types/database';
import { format } from 'date-fns';
import { toast } from 'sonner';

export function TrainerClientDetailPage() {
  const { clientId } = useParams<{ clientId: string }>();
  const [searchParams] = useSearchParams();
  const initialSessionId = searchParams.get('session');
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(initialSessionId);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignPlanId, setAssignPlanId] = useState('');
  const [assignStartDate, setAssignStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [assignNotes, setAssignNotes] = useState('');

  const unit = profile?.preferred_unit ?? 'lb';
  const tz = profile?.timezone ?? 'America/New_York';

  const relQuery = useQuery({
    queryKey: ['trainer-client-rel', profile?.id, clientId],
    enabled: Boolean(profile?.id && clientId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('trainer_clients')
        .select('*, client:profiles!trainer_clients_client_id_fkey(*)')
        .eq('trainer_id', profile!.id)
        .eq('client_id', clientId!)
        .maybeSingle();
      if (error) throw error;
      return data as (TrainerClient & { client: Profile }) | null;
    },
  });

  const assignmentsQuery = useQuery({
    queryKey: ['client-assignments-by-trainer', clientId],
    enabled: Boolean(clientId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('plan_assignments')
        .select('*, workout_plans(*), plan_versions(*)')
        .eq('client_id', clientId!)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as PlanAssignment[];
    },
  });

  const sessionsQuery = useQuery({
    queryKey: ['client-sessions-detail', clientId],
    enabled: Boolean(clientId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workout_sessions')
        .select(
          '*, workout_exercises(*, workout_sets(*)), workout_feedback(*, trainer:profiles!workout_feedback_trainer_id_fkey(id, full_name, avatar_url))'
        )
        .eq('client_id', clientId!)
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as WorkoutSession[];
    },
  });

  const appointmentsQuery = useQuery({
    queryKey: ['client-appointments-detail', clientId],
    enabled: Boolean(clientId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('appointments')
        .select('*')
        .eq('client_id', clientId!)
        .order('starts_at', { ascending: false })
        .limit(15);
      if (error) throw error;
      return (data ?? []) as Appointment[];
    },
  });

  const notesQuery = useQuery({
    queryKey: ['trainer-private-notes', profile?.id, clientId],
    enabled: Boolean(profile?.id && clientId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('trainer_notes')
        .select('*')
        .eq('trainer_id', profile!.id)
        .eq('client_id', clientId!)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as TrainerNote[];
    },
  });

  const trainerPlansQuery = useQuery({
    queryKey: ['trainer-plans-for-assign', profile?.id],
    enabled: Boolean(profile?.id) && assignOpen,
    queryFn: async () => {
      const { data } = await supabase
        .from('workout_plans')
        .select('id, name, duration_weeks')
        .eq('trainer_id', profile!.id)
        .eq('is_archived', false)
        .not('current_version_id', 'is', null)
        .order('name');
      return data ?? [];
    },
  });

  const updateRelStatus = useMutation({
    mutationFn: async (status: RelationshipStatus) => {
      const { error } = await supabase
        .from('trainer_clients')
        .update({
          status,
          ended_at: status === 'ended' ? new Date().toISOString() : null,
        })
        .eq('trainer_id', profile!.id)
        .eq('client_id', clientId!);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trainer-client-rel'] });
      queryClient.invalidateQueries({ queryKey: ['trainer-clients'] });
      toast.success('Relationship status updated');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Update failed'),
  });

  const assignMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('assign_workout_plan', {
        p_plan_id: assignPlanId,
        p_client_id: clientId!,
        p_start_date: assignStartDate,
        p_notes: assignNotes.trim(),
      });
      if (error) throw error;
      supabase.functions.invoke('send-transactional-email').catch(() => {});
    },
    onSuccess: () => {
      setAssignOpen(false);
      setAssignPlanId('');
      setAssignNotes('');
      queryClient.invalidateQueries({ queryKey: ['client-assignments-by-trainer', clientId] });
      toast.success('Workout plan assigned to client');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not assign plan'),
  });

  const addNoteMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('trainer_notes').insert({
        trainer_id: profile!.id,
        client_id: clientId!,
        content: noteContent.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setNoteContent('');
      queryClient.invalidateQueries({ queryKey: ['trainer-private-notes', profile?.id, clientId] });
      toast.success('Private note saved');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to save note'),
  });

  const deleteNoteMutation = useMutation({
    mutationFn: async (noteId: string) => {
      const { error } = await supabase.from('trainer_notes').delete().eq('id', noteId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trainer-private-notes', profile?.id, clientId] });
      toast.success('Private note deleted');
    },
  });

  const addFeedbackMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      const { error } = await supabase.from('workout_feedback').insert({
        workout_session_id: sessionId,
        trainer_id: profile!.id,
        client_id: clientId!,
        comment: feedbackComment.trim(),
      });
      if (error) throw error;
      supabase.functions.invoke('send-transactional-email').catch(() => {});
    },
    onSuccess: () => {
      setFeedbackComment('');
      queryClient.invalidateQueries({ queryKey: ['client-sessions-detail', clientId] });
      toast.success('Feedback shared with client');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to post feedback'),
  });

  if (relQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (relQuery.isError || !relQuery.data) {
    return (
      <ErrorState
        title="Client not accessible"
        message="This client is not actively linked to your trainer account."
      />
    );
  }

  const rel = relQuery.data;
  const client = rel.client;
  const sessions = sessionsQuery.data ?? [];
  const activeSession =
    sessions.find((s) => s.id === selectedSessionId) ?? sessions[0] ?? null;

  const personalRecords = sessions
    .flatMap((s) =>
      (s.workout_exercises ?? []).flatMap((we) =>
        (we.workout_sets ?? [])
          .filter((ws) => ws.is_pr)
          .map((ws) => ({
            id: ws.id,
            exerciseName: we.exercise_name,
            weightKg: ws.actual_weight_kg,
            reps: ws.actual_reps,
            date: s.completed_at ?? s.created_at,
          }))
      )
    )
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <Link
        to="/trainer/clients"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to clients
      </Link>

      {/* Client Profile Header */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <UserAvatar name={client.full_name} avatarUrl={client.avatar_url} size="lg" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-extrabold">{client.full_name}</h1>
                <Badge variant={rel.status === 'active' ? 'success' : 'warning'}>
                  {rel.status}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {client.email} • {client.timezone} • {client.preferred_unit.toUpperCase()}
              </p>
              {client.goals && (
                <p className="mt-1 text-sm text-foreground">
                  <span className="font-semibold text-muted-foreground">Goals: </span>
                  {client.goals}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setAssignOpen(true)}>
              <ClipboardList className="h-4 w-4" /> Assign Plan
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/trainer/calendar?clientId=${client.id}`}>
                <Calendar className="h-4 w-4" /> Schedule
              </Link>
            </Button>
            <NativeSelect
              aria-label="Relationship status"
              value={rel.status}
              onChange={(e) => updateRelStatus.mutate(e.target.value as RelationshipStatus)}
              className="w-32"
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="ended">End Link</option>
            </NativeSelect>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue={initialSessionId ? 'workouts' : 'workouts'}>
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="workouts">Workouts ({sessions.length})</TabsTrigger>
          <TabsTrigger value="plans">Assigned Plans ({(assignmentsQuery.data ?? []).length})</TabsTrigger>
          <TabsTrigger value="appointments">
            Appointments ({(appointmentsQuery.data ?? []).length})
          </TabsTrigger>
          <TabsTrigger value="notes">Private Notes ({(notesQuery.data ?? []).length})</TabsTrigger>
        </TabsList>

        {/* WORKOUT HISTORY & PRESCRIBED VS ACTUAL REVIEW */}
        <TabsContent value="workouts" className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-5">
            {sessions.length === 0 ? (
              <EmptyState
                icon={<Dumbbell className="h-5 w-5" />}
                title="No workouts logged yet"
                description="Once this client starts or completes an assigned workout, their prescribed vs actual results will appear here."
              />
            ) : (
              sessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSessionId(s.id)}
                  className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer ${
                    activeSession?.id === s.id
                      ? 'border-primary bg-primary/10 shadow-2xs'
                      : 'border-card-line bg-card hover:border-primary/40 hover:bg-layer-hover'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground">{s.title}</span>
                    <Badge
                      variant={
                        s.status === 'completed'
                          ? 'success'
                          : s.status === 'in_progress'
                            ? 'default'
                            : 'outline'
                      }
                    >
                      {s.status.replace('_', ' ')}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {format(new Date(s.completed_at ?? s.started_at ?? s.created_at), 'EEE, MMM d, yyyy')}
                    {' • '}
                    {s.total_working_sets} working sets • {formatVolume(s.total_volume_kg, unit)}
                  </p>
                </button>
              ))
            )}

            {personalRecords.length > 0 && (
              <Card className="mt-4">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Trophy className="h-4 w-4 text-primary" /> Recent Personal Records
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {personalRecords.map((pr) => (
                    <div
                      key={pr.id}
                      className="flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-foreground">{pr.exerciseName}</span>
                      <span className="font-bold text-primary">
                        {pr.weightKg ? formatWeight(pr.weightKg, unit) : ''}{' '}
                        {pr.reps ? `× ${pr.reps}` : ''}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>

          <div className="lg:col-span-7">
            {activeSession ? (
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-lg">{activeSession.title}</CardTitle>
                      <CardDescription>
                        Prescribed snapshot vs actual logged performance
                      </CardDescription>
                    </div>
                    <Badge variant={activeSession.status === 'completed' ? 'success' : 'default'}>
                      {activeSession.status.replace('_', ' ')}
                    </Badge>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-lg bg-surface p-3">
                      <p className="text-[11px] font-medium text-muted-foreground-1">Duration</p>
                      <p className="text-base font-bold text-foreground">
                        {formatDuration(activeSession.duration_seconds)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-surface p-3">
                      <p className="text-[11px] font-medium text-muted-foreground-1">Working Volume</p>
                      <p className="text-base font-bold text-foreground">
                        {formatVolume(activeSession.total_volume_kg, unit)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-surface p-3">
                      <p className="text-[11px] font-medium text-muted-foreground-1">Sets / Reps</p>
                      <p className="text-base font-bold text-foreground">
                        {activeSession.total_working_sets} / {activeSession.total_reps}
                      </p>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-5">
                  {activeSession.client_notes && (
                    <div className="rounded-xl border border-border bg-muted/40 p-3 text-sm">
                      <p className="text-xs font-semibold text-muted-foreground">Client session notes</p>
                      <p className="mt-1">{activeSession.client_notes}</p>
                    </div>
                  )}

                  {[...(activeSession.workout_exercises ?? [])]
                    .sort((a, b) => a.sort_order - b.sort_order)
                    .map((ex) => (
                      <div key={ex.id} className="rounded-xl border border-border p-4">
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <div>
                            <h4 className="font-bold text-foreground">{ex.exercise_name}</h4>
                            <p className="text-xs text-muted-foreground">
                              Prescribed: {ex.prescribed_sets} working sets
                              {ex.prescribed_rep_min ? ` • ${ex.prescribed_rep_min}${ex.prescribed_rep_max && ex.prescribed_rep_max !== ex.prescribed_rep_min ? `–${ex.prescribed_rep_max}` : ''} reps` : ''}
                              {ex.prescribed_weight_kg ? ` @ ${formatWeight(ex.prescribed_weight_kg, unit)}` : ''}
                              {ex.prescribed_tempo ? ` • Tempo ${ex.prescribed_tempo}` : ''}
                            </p>
                          </div>
                          {ex.is_skipped && <Badge variant="warning">Skipped</Badge>}
                        </div>

                        <div className="overflow-x-auto rounded-lg border border-table-line">
                          <table className="min-w-full divide-y divide-table-line text-left text-xs">
                            <thead className="bg-surface/60">
                              <tr className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground-1">
                                <th className="px-3 py-2">Set</th>
                                <th className="px-3 py-2">Target</th>
                                <th className="px-3 py-2">Actual</th>
                                <th className="px-3 py-2">RPE / RIR</th>
                                <th className="px-3 py-2 text-end">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-table-line">
                              {[...(ex.workout_sets ?? [])]
                                .sort((a, b) => a.set_number - b.set_number)
                                .map((s) => (
                                  <tr key={s.id} className="hover:bg-muted-hover">
                                    <td className="px-3 py-2 font-semibold">
                                      #{s.set_number}{' '}
                                      {s.set_type === 'warmup' && (
                                        <span className="text-[10px] font-normal text-muted-foreground-1">
                                          (W)
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-3 py-2 text-muted-foreground-1">
                                      {ex.measurement_type === 'duration'
                                        ? formatDuration(s.prescribed_duration_sec)
                                        : ex.measurement_type === 'distance_duration'
                                          ? `${formatDistance(s.prescribed_distance_m, unit)} / ${formatDuration(s.prescribed_duration_sec)}`
                                          : `${s.prescribed_weight_kg ? formatWeight(s.prescribed_weight_kg, unit) : 'BW'} × ${s.prescribed_reps ?? '—'}`}
                                    </td>
                                    <td className="px-3 py-2 font-semibold text-foreground">
                                      {ex.measurement_type === 'duration'
                                        ? formatDuration(s.actual_duration_sec)
                                        : ex.measurement_type === 'distance_duration'
                                          ? `${formatDistance(s.actual_distance_m, unit)} / ${formatDuration(s.actual_duration_sec)}`
                                          : `${s.actual_weight_kg != null ? formatWeight(s.actual_weight_kg, unit) : 'BW'} × ${s.actual_reps ?? '—'}`}
                                      {s.is_pr && (
                                        <Badge className="ml-1.5" variant="solid">
                                          PR
                                        </Badge>
                                      )}
                                    </td>
                                    <td className="px-3 py-2 text-muted-foreground-1">
                                      {s.rpe ? `RPE ${s.rpe}` : s.rir != null ? `RIR ${s.rir}` : '—'}
                                    </td>
                                    <td className="px-3 py-2 text-end">
                                      <Badge variant={s.is_completed ? 'success' : 'outline'}>
                                        {s.is_completed ? 'Done' : 'Incomplete'}
                                      </Badge>
                                    </td>
                                  </tr>
                                ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}

                  {/* Shared Trainer Feedback */}
                  <div className="border-t border-border pt-4">
                    <h4 className="mb-3 flex items-center gap-2 text-sm font-bold">
                      <MessageSquare className="h-4 w-4 text-primary" /> Coaching Feedback (visible to
                      client)
                    </h4>
                    <div className="space-y-2.5">
                      {(activeSession.workout_feedback ?? []).map((fb) => (
                        <div key={fb.id} className="rounded-xl bg-primary-soft/50 p-3 text-sm">
                          <p className="text-foreground">{fb.comment}</p>
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            {fb.trainer?.full_name ?? 'Trainer'} •{' '}
                            {format(new Date(fb.created_at), 'MMM d, h:mm a')}
                          </p>
                        </div>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!feedbackComment.trim()) return;
                        addFeedbackMutation.mutate(activeSession.id);
                      }}
                      className="mt-3 flex gap-2"
                    >
                      <Input
                        value={feedbackComment}
                        onChange={(e) => setFeedbackComment(e.target.value)}
                        placeholder="Leave encouraging coaching feedback or form cues..."
                      />
                      <Button
                        type="submit"
                        disabled={!feedbackComment.trim() || addFeedbackMutation.isPending}
                      >
                        <Send className="h-4 w-4" /> Post
                      </Button>
                    </form>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <EmptyState
                title="Select a workout to review"
                description="Choose any logged workout on the left to inspect prescribed vs actual sets and leave coaching feedback."
              />
            )}
          </div>
        </TabsContent>

        {/* ASSIGNED PLANS */}
        <TabsContent value="plans" className="space-y-3">
          {(assignmentsQuery.data ?? []).length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="h-5 w-5" />}
              title="No workout plans assigned"
              description="Assign a workout plan to give this client structured training days."
              action={
                <Button onClick={() => setAssignOpen(true)}>
                  <Plus className="h-4 w-4" /> Assign workout plan
                </Button>
              }
            />
          ) : (
            (assignmentsQuery.data ?? []).map((a) => (
              <Card key={a.id}>
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{a.workout_plans?.name ?? 'Workout Plan'}</span>
                      <Badge variant={a.status === 'active' ? 'success' : 'secondary'}>
                        {a.status}
                      </Badge>
                      <Badge variant="outline">v{a.plan_versions?.version_number ?? 1}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Starts {a.start_date}
                      {a.end_date ? ` • Ends ${a.end_date}` : ''}
                      {a.notes ? ` • ${a.notes}` : ''}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link to={`/trainer/plans/${a.plan_id}`}>Open Plan Builder</Link>
                  </Button>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* APPOINTMENTS */}
        <TabsContent value="appointments" className="space-y-3">
          {(appointmentsQuery.data ?? []).length === 0 ? (
            <EmptyState
              icon={<Calendar className="h-5 w-5" />}
              title="No appointments scheduled"
              description="Book a 1-on-1 session with this client from the calendar."
              action={
                <Button asChild>
                  <Link to={`/trainer/calendar?clientId=${client.id}`}>Book session</Link>
                </Button>
              }
            />
          ) : (
            (appointmentsQuery.data ?? []).map((appt) => (
              <Card key={appt.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4">
                  <div>
                    <p className="font-bold">{appt.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTimeInTz(appt.starts_at, tz)}
                      {appt.location ? ` • ${appt.location}` : ''}
                    </p>
                  </div>
                  <Badge
                    variant={
                      appt.status === 'scheduled'
                        ? 'default'
                        : appt.status === 'completed'
                          ? 'success'
                          : 'destructive'
                    }
                  >
                    {appt.status.replace('_', ' ')}
                  </Badge>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* PRIVATE TRAINER NOTES */}
        <TabsContent value="notes" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Lock className="h-4 w-4 text-primary" /> Private Trainer Notes
                  </CardTitle>
                  <CardDescription>
                    Protected by database RLS — clients can never read these notes via UI or API.
                  </CardDescription>
                </div>
                <Badge variant="navy">Trainer Only</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!noteContent.trim()) return;
                  addNoteMutation.mutate();
                }}
                className="space-y-2.5"
              >
                <Textarea
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Record injury considerations, programming ideas, or session observations..."
                />
                <Button
                  type="submit"
                  disabled={!noteContent.trim() || addNoteMutation.isPending}
                >
                  Save private note
                </Button>
              </form>

              <div className="space-y-2.5">
                {(notesQuery.data ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No private notes recorded yet.</p>
                ) : (
                  (notesQuery.data ?? []).map((note) => (
                    <div
                      key={note.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-border bg-muted/40 p-3.5"
                    >
                      <div>
                        <p className="whitespace-pre-wrap text-sm text-foreground">{note.content}</p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {format(new Date(note.created_at), 'MMM d, yyyy • h:mm a')}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Delete private note"
                        onClick={() => deleteNoteMutation.mutate(note.id)}
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Assign Plan Modal */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Workout Plan</DialogTitle>
            <DialogDescription>
              Assigns the latest published version of a plan to {client.full_name}. Future plan
              edits will not alter completed workouts.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!assignPlanId) return;
              assignMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="assign-plan">Workout plan</Label>
              <NativeSelect
                id="assign-plan"
                required
                value={assignPlanId}
                onChange={(e) => setAssignPlanId(e.target.value)}
              >
                <option value="">Select a plan...</option>
                {(trainerPlansQuery.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.duration_weeks}w)
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-start">Start date</Label>
              <Input
                id="assign-start"
                type="date"
                required
                value={assignStartDate}
                onChange={(e) => setAssignStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-notes">Client instructions (optional)</Label>
              <Textarea
                id="assign-notes"
                value={assignNotes}
                onChange={(e) => setAssignNotes(e.target.value)}
                placeholder="Focus on controlled eccentric tempo for the first two weeks."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!assignPlanId || assignMutation.isPending}>
                {assignMutation.isPending ? 'Assigning...' : 'Assign Plan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
