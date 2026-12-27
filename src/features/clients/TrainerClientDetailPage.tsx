import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  ClipboardList,
  Dumbbell,
  Lock,
  MessageSquare,
  Play,
  Plus,
  Radio,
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
import { useDeviceMode } from '@/hooks/useDeviceMode';
import { formatDateTimeInTz } from '@/lib/timezone';
import { formatDistance, formatDuration, formatVolume, formatWeight } from '@/lib/units';
import {
  canUserDeleteSession,
  getSessionMode,
  getSessionModeLabel,
  resolvePlanDaySessionMode,
} from '@/lib/sessionMode';
import { WEEKDAY_NAMES } from '@/lib/utils';
import {
  trainerNotePairKey,
  useAppointmentsStore,
  usePlanAssignmentsStore,
  useTrainerClientsStore,
  useTrainerNotesStore,
  useWorkoutFeedbackStore,
  useWorkoutPlansStore,
  useWorkoutSessionsStore,
} from '@/stores';
import type {
  PlanAssignment,
  PlanDay,
  Profile,
  RelationshipStatus,
  SessionMode,
  TrainerClient,
  WorkoutSession,
} from '@/types/database';
import { format } from 'date-fns';
import { toast } from 'sonner';

const EMPTY_IDS: string[] = [];
const EMPTY_DAYS: PlanDay[] = [];

export function TrainerClientDetailPage() {
  const { clientId } = useParams<{ clientId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSessionId = searchParams.get('session');
  const rawTab = searchParams.get('tab');
  const activeTab =
    rawTab === 'plans' || rawTab === 'appointments' || rawTab === 'notes' || rawTab === 'workouts'
      ? rawTab
      : 'workouts';
  const { profile } = useAuth();
  const { isMobile } = useDeviceMode();
  const navigate = useNavigate();
  const detailCardRef = useRef<HTMLDivElement | null>(null);
  const trainerId = profile?.id ?? null;

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(initialSessionId);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignPlanId, setAssignPlanId] = useState('');
  const [assignStartDate, setAssignStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [assignNotes, setAssignNotes] = useState('');
  const [unassignTarget, setUnassignTarget] = useState<PlanAssignment | null>(null);
  const [deleteSessionTarget, setDeleteSessionTarget] = useState<WorkoutSession | null>(null);
  const [relLoaded, setRelLoaded] = useState(false);

  const unit = profile?.preferred_unit ?? 'lb';
  const tz = profile?.timezone ?? 'America/New_York';

  const relById = useTrainerClientsStore((s) => s.byId);
  const relDetailLoading = useTrainerClientsStore((s) => s.detailLoading);
  const relError = useTrainerClientsStore((s) => s.error);
  const fetchRelationship = useTrainerClientsStore((s) => s.fetchRelationship);
  const updateRelationshipStatus = useTrainerClientsStore((s) => s.updateRelationshipStatus);

  const assignmentIds = usePlanAssignmentsStore((s) =>
    clientId ? (s.idsByClientId[clientId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const assignmentsById = usePlanAssignmentsStore((s) => s.byId);
  const assigningPlan = usePlanAssignmentsStore((s) => s.saving);
  const fetchAssignmentsByClient = usePlanAssignmentsStore((s) => s.fetchByClient);
  const assignWorkoutPlan = usePlanAssignmentsStore((s) => s.assignWorkoutPlan);
  const setPlanDaySessionMode = usePlanAssignmentsStore((s) => s.setPlanDaySessionMode);
  const unassignWorkoutPlan = usePlanAssignmentsStore((s) => s.unassignWorkoutPlan);

  const sessionQueryKey = clientId ? `client-detail:${clientId}` : '';
  const sessionIds = useWorkoutSessionsStore((s) =>
    sessionQueryKey ? (s.idsByQueryKey[sessionQueryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const sessionsById = useWorkoutSessionsStore((s) => s.byId);
  const sessionSaving = useWorkoutSessionsStore((s) => s.saving);
  const fetchSessionsByClient = useWorkoutSessionsStore((s) => s.fetchByClient);
  const startWorkoutSession = useWorkoutSessionsStore((s) => s.startWorkoutSession);
  const setWorkoutSessionMode = useWorkoutSessionsStore((s) => s.setWorkoutSessionMode);
  const deleteUnfinishedSession = useWorkoutSessionsStore((s) => s.deleteUnfinishedSession);

  const apptQueryKey = clientId ? `client-detail:${clientId}` : '';
  const apptIds = useAppointmentsStore((s) =>
    apptQueryKey ? (s.idsByQueryKey[apptQueryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const apptsById = useAppointmentsStore((s) => s.byId);
  const fetchAppointmentsByClient = useAppointmentsStore((s) => s.fetchByClient);

  const notesKey = trainerId && clientId ? trainerNotePairKey(trainerId, clientId) : '';
  const noteIds = useTrainerNotesStore((s) =>
    notesKey ? (s.idsByPairKey[notesKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const notesById = useTrainerNotesStore((s) => s.byId);
  const noteSaving = useTrainerNotesStore((s) => s.saving);
  const fetchNotes = useTrainerNotesStore((s) => s.fetchByTrainerAndClient);
  const createNote = useTrainerNotesStore((s) => s.createNote);
  const deleteNote = useTrainerNotesStore((s) => s.deleteNote);

  const feedbackSaving = useWorkoutFeedbackStore((s) => s.saving);
  const addFeedback = useWorkoutFeedbackStore((s) => s.addFeedback);

  const trainerPlanIds = useWorkoutPlansStore((s) =>
    trainerId ? (s.planIdsByTrainerId[trainerId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const plansById = useWorkoutPlansStore((s) => s.plansById);
  const daysByVersionId = useWorkoutPlansStore((s) => s.daysByVersionId);
  const fetchPlansByTrainer = useWorkoutPlansStore((s) => s.fetchPlansByTrainer);

  useEffect(() => {
    if (!trainerId || !clientId) return;
    let active = true;
    setRelLoaded(false);

    fetchRelationship(trainerId, clientId)
      .catch(() => {})
      .finally(() => {
        if (active) setRelLoaded(true);
      });

    fetchAssignmentsByClient(clientId, { includeDays: true }).catch(() => {});
    fetchSessionsByClient(clientId, {
      queryKey: `client-detail:${clientId}`,
      includeExercisesAndSets: true,
      includeFeedback: true,
      limit: 30,
    }).catch(() => {});
    fetchAppointmentsByClient(clientId, {
      queryKey: `client-detail:${clientId}`,
      ascending: false,
      limit: 15,
    }).catch(() => {});
    fetchNotes(trainerId, clientId).catch(() => {});

    return () => {
      active = false;
    };
  }, [
    trainerId,
    clientId,
    fetchRelationship,
    fetchAssignmentsByClient,
    fetchSessionsByClient,
    fetchAppointmentsByClient,
    fetchNotes,
  ]);

  useEffect(() => {
    if (trainerId && assignOpen) {
      fetchPlansByTrainer(trainerId).catch(() => {});
    }
  }, [trainerId, assignOpen, fetchPlansByTrainer]);

  const rel = useMemo(() => {
    if (!trainerId || !clientId) return null;
    const found = Object.values(relById).find(
      (r) => r.trainer_id === trainerId && r.client_id === clientId && Boolean(r.client)
    );
    return (found as (TrainerClient & { client: Profile }) | undefined) ?? null;
  }, [relById, trainerId, clientId]);

  const assignments = useMemo(
    () => assignmentIds.map((id) => assignmentsById[id]).filter((a) => Boolean(a)),
    [assignmentIds, assignmentsById]
  );

  const sessions = useMemo(
    () => sessionIds.map((id) => sessionsById[id]).filter((s) => Boolean(s)),
    [sessionIds, sessionsById]
  );

  const appointments = useMemo(
    () => apptIds.map((id) => apptsById[id]).filter((a) => Boolean(a)),
    [apptIds, apptsById]
  );

  const notes = useMemo(
    () => noteIds.map((id) => notesById[id]).filter((n) => Boolean(n)),
    [noteIds, notesById]
  );

  const trainerPlans = useMemo(
    () =>
      trainerPlanIds
        .map((id) => plansById[id])
        .filter((p) => Boolean(p) && !p.is_archived && Boolean(p.current_version_id))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [trainerPlanIds, plansById]
  );

  const handleUpdateRelStatus = async (status: RelationshipStatus) => {
    if (!trainerId || !clientId) return;
    try {
      await updateRelationshipStatus(trainerId, clientId, status);
      toast.success('Client status updated');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Update failed');
    }
  };

  const handleAssignPlan = async () => {
    if (!trainerId || !clientId || !assignPlanId) return;
    try {
      await assignWorkoutPlan({
        plan_id: assignPlanId,
        client_id: clientId,
        trainer_id: trainerId,
        start_date: assignStartDate,
        notes: assignNotes,
      });
      setAssignOpen(false);
      setAssignPlanId('');
      setAssignNotes('');
      fetchAssignmentsByClient(clientId, { includeDays: true }).catch(() => {});
      toast.success('Workout plan assigned to client');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not assign plan');
    }
  };

  const handleToggleDaySessionMode = async (
    assignmentId: string,
    planDayId: string,
    mode: SessionMode
  ) => {
    try {
      await setPlanDaySessionMode({ assignmentId, planDayId, sessionMode: mode });
      toast.success(
        mode === 'trainer_led'
          ? 'Marked as trainer-led — only you can start and log this session'
          : 'Marked as client-only — client has full control'
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to update session mode');
    }
  };

  const handleStartTrainerLedSession = async (assignmentId: string, dayId: string) => {
    try {
      const sessionId = await startWorkoutSession({
        plan_assignment_id: assignmentId,
        plan_day_id: dayId,
        scheduled_date: format(new Date(), 'yyyy-MM-dd'),
        client_id: clientId ?? undefined,
      });
      navigate(`/trainer/workouts/log/${sessionId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start trainer-led session');
    }
  };

  const handleChangeExistingSessionMode = async (sessionId: string, mode: SessionMode) => {
    try {
      await setWorkoutSessionMode(sessionId, mode);
      toast.success(
        mode === 'trainer_led'
          ? 'Session set to trainer-led'
          : 'Session set to client-only'
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not change session mode');
    }
  };

  const handleUnassignPlan = async () => {
    if (!unassignTarget || !clientId || !trainerId) return;
    try {
      await unassignWorkoutPlan({
        assignmentId: unassignTarget.id,
        clientId,
        trainerId,
      });
      toast.success(
        `Unassigned "${unassignTarget.workout_plans?.name ?? 'Workout Plan'}" from client`
      );
      setUnassignTarget(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not unassign workout plan');
    }
  };

  const handleDeleteUnfinishedSession = async () => {
    if (!deleteSessionTarget) return;
    try {
      const deletedId = deleteSessionTarget.id;
      await deleteUnfinishedSession(deletedId);
      if (selectedSessionId === deletedId) {
        setSelectedSessionId(null);
      }
      toast.success(`Deleted unfinished session "${deleteSessionTarget.title}"`);
      setDeleteSessionTarget(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not delete workout session');
    }
  };

  const handleAddNote = async () => {
    if (!trainerId || !clientId || !noteContent.trim()) return;
    try {
      await createNote({
        trainer_id: trainerId,
        client_id: clientId,
        content: noteContent.trim(),
      });
      setNoteContent('');
      toast.success('Private note saved');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to save note');
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      await deleteNote(noteId);
      toast.success('Private note deleted');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to delete note');
    }
  };

  const handleAddFeedback = async (sessionId: string) => {
    if (!trainerId || !clientId || !feedbackComment.trim()) return;
    try {
      await addFeedback({
        workout_session_id: sessionId,
        trainer_id: trainerId,
        client_id: clientId,
        comment: feedbackComment.trim(),
      });
      setFeedbackComment('');
      toast.success('Feedback shared with client');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to post feedback');
    }
  };

  if ((relDetailLoading || !relLoaded) && !rel) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (relError && !rel) {
    return (
      <ErrorState
        title="Client not accessible"
        message="You don't have access to this client profile."
      />
    );
  }

  if (!rel) {
    return (
      <ErrorState
        title="Client not accessible"
        message="You don't have access to this client profile."
      />
    );
  }

  const client = rel.client;
  const activeSession =
    sessions.find((s) => s.id === selectedSessionId) ?? sessions[0] ?? null;

  const liveTrainerLedSessions = sessions.filter(
    (s) => s.status === 'in_progress' && getSessionMode(s) === 'trainer_led'
  );

  const trainerLedPlanDays = assignments
    .filter((a) => a.status === 'active')
    .flatMap((assignment) =>
      (daysByVersionId[assignment.plan_version_id] ?? EMPTY_DAYS)
        .filter(
          (day) => !day.is_rest_day && resolvePlanDaySessionMode(assignment, day) === 'trainer_led'
        )
        .map((day) => ({
          assignment,
          day,
          inProgressSession:
            sessions.find(
              (s) =>
                s.status === 'in_progress' &&
                getSessionMode(s) === 'trainer_led' &&
                s.plan_assignment_id === assignment.id &&
                s.plan_day_id === day.id
            ) ?? null,
        }))
    );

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
              onChange={(e) => handleUpdateRelStatus(e.target.value as RelationshipStatus)}
              className="w-32"
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="ended">End Link</option>
            </NativeSelect>
          </div>
        </CardContent>
      </Card>

      <Tabs
        value={activeTab}
        onValueChange={(nextTab) => {
          const next = new URLSearchParams(searchParams);
          next.set('tab', nextTab);
          setSearchParams(next, { replace: true });
        }}
      >
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="workouts">Workouts ({sessions.length})</TabsTrigger>
          <TabsTrigger value="plans">Assigned Plans ({assignments.length})</TabsTrigger>
          <TabsTrigger value="appointments">
            Appointments ({appointments.length})
          </TabsTrigger>
          <TabsTrigger value="notes">Private Notes ({notes.length})</TabsTrigger>
        </TabsList>

        {/* WORKOUT HISTORY & PRESCRIBED VS ACTUAL REVIEW */}
        <TabsContent value="workouts" className="space-y-4">
          {liveTrainerLedSessions.length > 0 && (
            <Card className="border-primary/35 bg-primary/10">
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Badge variant="solid" className="gap-1">
                    <Radio className="h-3 w-3 animate-pulse" /> Live Trainer-Led Session
                  </Badge>
                  <p className="mt-1 font-bold text-foreground">
                    {liveTrainerLedSessions[0].title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {client.full_name} can watch updates live (read-only) while you log sets.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button asChild>
                    <Link to={`/trainer/workouts/log/${liveTrainerLedSessions[0].id}`}>
                      <Play className="h-4 w-4 fill-current" /> Resume Live Session
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={sessionSaving}
                    onClick={() => setDeleteSessionTarget(liveTrainerLedSessions[0])}
                    aria-label={`Delete unfinished session ${liveTrainerLedSessions[0].title}`}
                    className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {trainerLedPlanDays.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm">Trainer-Led Workouts</CardTitle>
                    <CardDescription>
                      Start a live trainer-led session for {client.full_name}. Client-only days
                      can only be started by the client.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const next = new URLSearchParams(searchParams);
                      next.set('tab', 'plans');
                      setSearchParams(next, { replace: true });
                    }}
                  >
                    Configure session modes
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="grid gap-2.5 sm:grid-cols-2">
                {trainerLedPlanDays.map(({ assignment, day, inProgressSession }) => (
                  <div
                    key={`${assignment.id}:${day.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line-2 bg-background-1/60 p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">{day.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {assignment.workout_plans?.name}
                        {day.day_of_week != null ? ` • ${WEEKDAY_NAMES[day.day_of_week]}` : ''}
                      </p>
                    </div>
                    {inProgressSession ? (
                      <Button size="sm" asChild className="shrink-0">
                        <Link to={`/trainer/workouts/log/${inProgressSession.id}`}>
                          <Play className="h-3.5 w-3.5 fill-current" /> Resume
                        </Link>
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        disabled={sessionSaving}
                        onClick={() => handleStartTrainerLedSession(assignment.id, day.id)}
                        className="shrink-0"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" /> Start Session
                      </Button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-5">
            {sessions.length === 0 ? (
              <EmptyState
                icon={<Dumbbell className="h-5 w-5" />}
                title="No workouts logged yet"
                description="Once a workout is started, planned vs. actual results will appear here."
              />
            ) : (
              sessions.map((s) => {
                const mode = getSessionMode(s);
                return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedSessionId(s.id);
                    if (isMobile) {
                      window.setTimeout(() => {
                        detailCardRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        });
                      }, 50);
                    }
                  }}
                  className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer ${
                    activeSession?.id === s.id
                      ? 'border-primary bg-primary/10 shadow-2xs'
                      : 'border-card-line bg-card hover:border-primary/40 hover:bg-layer-hover'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground">{s.title}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={mode === 'trainer_led' ? 'navy' : 'outline'}>
                        {getSessionModeLabel(mode)}
                      </Badge>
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
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {format(new Date(s.completed_at ?? s.started_at ?? s.created_at), 'EEE, MMM d, yyyy')}
                    {' • '}
                    {s.total_working_sets} working sets • {formatVolume(s.total_volume_kg, unit)}
                  </p>
                </button>
              );
              })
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

          <div ref={detailCardRef} className="scroll-mt-24 lg:col-span-7">
            {activeSession ? (
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-lg">{activeSession.title}</CardTitle>
                        <Badge
                          variant={
                            getSessionMode(activeSession) === 'trainer_led' ? 'navy' : 'outline'
                          }
                        >
                          {getSessionModeLabel(getSessionMode(activeSession))}
                        </Badge>
                      </div>
                      <CardDescription>
                        Planned vs. logged performance
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activeSession.status !== 'completed' && (
                        <NativeSelect
                          aria-label="Active session mode"
                          value={getSessionMode(activeSession)}
                          disabled={sessionSaving}
                          onChange={(e) =>
                            handleChangeExistingSessionMode(
                              activeSession.id,
                              e.target.value as SessionMode
                            )
                          }
                          className="h-8.5 w-36 text-xs"
                        >
                          <option value="client_only">Client only</option>
                          <option value="trainer_led">Trainer led</option>
                        </NativeSelect>
                      )}
                      {activeSession.status === 'in_progress' &&
                        getSessionMode(activeSession) === 'trainer_led' && (
                          <Button size="sm" asChild>
                            <Link to={`/trainer/workouts/log/${activeSession.id}`}>
                              <Play className="h-3.5 w-3.5 fill-current" /> Open Live Logger
                            </Link>
                          </Button>
                        )}
                      {canUserDeleteSession(activeSession, 'trainer') && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={sessionSaving}
                          onClick={() => setDeleteSessionTarget(activeSession)}
                          aria-label={`Delete session ${activeSession.title}`}
                          className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </Button>
                      )}
                      <Badge variant={activeSession.status === 'completed' ? 'success' : 'default'}>
                        {activeSession.status.replace('_', ' ')}
                      </Badge>
                    </div>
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

                        {isMobile ? (
                          <div className="space-y-2">
                            {[...(ex.workout_sets ?? [])]
                              .sort((a, b) => a.set_number - b.set_number)
                              .map((s) => (
                                <div
                                  key={s.id}
                                  className="rounded-xl border border-line-2 bg-background-1/60 p-3 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-foreground">
                                      Set #{s.set_number}{' '}
                                      {s.set_type === 'warmup' && (
                                        <span className="font-normal text-muted-foreground-1">
                                          (Warmup)
                                        </span>
                                      )}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      {s.is_pr && <Badge variant="solid">PR</Badge>}
                                      <Badge variant={s.is_completed ? 'success' : 'outline'}>
                                        {s.is_completed ? 'Done' : 'Incomplete'}
                                      </Badge>
                                    </div>
                                  </div>
                                  <div className="mt-2 grid grid-cols-2 gap-2">
                                    <div>
                                      <p className="text-[10px] font-semibold uppercase text-muted-foreground-1">
                                        Target
                                      </p>
                                      <p className="font-medium text-muted-foreground-1">
                                        {ex.measurement_type === 'duration'
                                          ? formatDuration(s.prescribed_duration_sec)
                                          : ex.measurement_type === 'distance_duration'
                                            ? `${formatDistance(s.prescribed_distance_m, unit)} / ${formatDuration(s.prescribed_duration_sec)}`
                                            : `${s.prescribed_weight_kg ? formatWeight(s.prescribed_weight_kg, unit) : 'BW'} × ${s.prescribed_reps ?? '—'}`}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-[10px] font-semibold uppercase text-muted-foreground-1">
                                        Actual
                                      </p>
                                      <p className="font-bold text-foreground">
                                        {ex.measurement_type === 'duration'
                                          ? formatDuration(s.actual_duration_sec)
                                          : ex.measurement_type === 'distance_duration'
                                            ? `${formatDistance(s.actual_distance_m, unit)} / ${formatDuration(s.actual_duration_sec)}`
                                            : `${s.actual_weight_kg != null ? formatWeight(s.actual_weight_kg, unit) : 'BW'} × ${s.actual_reps ?? '—'}`}
                                      </p>
                                    </div>
                                  </div>
                                  {(s.rpe || s.rir != null) && (
                                    <p className="mt-1.5 text-[11px] text-muted-foreground-1">
                                      {s.rpe ? `RPE ${s.rpe}` : `RIR ${s.rir}`}
                                    </p>
                                  )}
                                </div>
                              ))}
                          </div>
                        ) : (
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
                        )}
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
                        handleAddFeedback(activeSession.id);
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
                        disabled={!feedbackComment.trim() || feedbackSaving}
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
                description="Select a workout to review sets and leave coaching feedback."
              />
            )}
          </div>
          </div>
        </TabsContent>

        {/* ASSIGNED PLANS */}
        <TabsContent value="plans" className="space-y-4">
          {assignments.length === 0 ? (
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
            assignments.map((a) => {
              const planDays = (daysByVersionId[a.plan_version_id] ?? EMPTY_DAYS).filter(
                (d) => !d.is_rest_day
              );
              return (
                <Card key={a.id}>
                  <CardContent className="space-y-4 p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold">
                            {a.workout_plans?.name ?? 'Workout Plan'}
                          </span>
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
                      <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outline" size="sm" asChild>
                          <Link to={`/trainer/plans/${a.plan_id}`}>Open Plan Builder</Link>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={assigningPlan}
                          onClick={() => setUnassignTarget(a)}
                          aria-label={`Unassign ${a.workout_plans?.name ?? 'Workout Plan'}`}
                          className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Unassign
                        </Button>
                      </div>
                    </div>

                    {a.status === 'active' && planDays.length > 0 && (
                      <div className="space-y-2 border-t border-border pt-3">
                        <p className="text-xs font-semibold text-muted-foreground">
                          Training sessions — choose whether each workout is trainer-led or
                          client-only
                        </p>
                        <div className="space-y-2">
                          {planDays.map((day) => {
                            const mode = resolvePlanDaySessionMode(a, day);
                            const liveSession = sessions.find(
                              (s) =>
                                s.status === 'in_progress' &&
                                getSessionMode(s) === 'trainer_led' &&
                                s.plan_assignment_id === a.id &&
                                s.plan_day_id === day.id
                            );
                            return (
                              <div
                                key={day.id}
                                className="flex flex-col gap-2.5 rounded-xl border border-line-2 bg-background-1/60 p-3 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-sm text-foreground">
                                      {day.name}
                                    </span>
                                    <Badge variant={mode === 'trainer_led' ? 'navy' : 'outline'}>
                                      {getSessionModeLabel(mode)}
                                    </Badge>
                                  </div>
                                  <p className="mt-0.5 text-xs text-muted-foreground">
                                    {day.day_of_week != null
                                      ? WEEKDAY_NAMES[day.day_of_week]
                                      : 'Flexible day'}
                                    {' • '}
                                    {day.plan_exercises?.length ?? 0} exercise
                                    {(day.plan_exercises?.length ?? 0) === 1 ? '' : 's'}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <NativeSelect
                                    aria-label={`Session mode for ${day.name}`}
                                    value={mode}
                                    disabled={assigningPlan}
                                    onChange={(e) =>
                                      handleToggleDaySessionMode(
                                        a.id,
                                        day.id,
                                        e.target.value as SessionMode
                                      )
                                    }
                                    className="h-9 w-36 text-xs"
                                  >
                                    <option value="client_only">Client only</option>
                                    <option value="trainer_led">Trainer led</option>
                                  </NativeSelect>

                                  {mode === 'trainer_led' ? (
                                    liveSession ? (
                                      <Button size="sm" asChild>
                                        <Link to={`/trainer/workouts/log/${liveSession.id}`}>
                                          <Play className="h-3.5 w-3.5 fill-current" /> Resume Live
                                        </Link>
                                      </Button>
                                    ) : (
                                      <Button
                                        size="sm"
                                        disabled={sessionSaving}
                                        onClick={() =>
                                          handleStartTrainerLedSession(a.id, day.id)
                                        }
                                      >
                                        <Play className="h-3.5 w-3.5 fill-current" /> Start Session
                                      </Button>
                                    )
                                  ) : (
                                    <span className="inline-flex h-9 items-center rounded-lg border border-dashed border-line-2 px-3 text-xs font-medium text-muted-foreground">
                                      Client starts
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })
          )}
        </TabsContent>

        {/* APPOINTMENTS */}
        <TabsContent value="appointments" className="space-y-3">
          {appointments.length === 0 ? (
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
            appointments.map((appt) => (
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
                    Only visible to you — clients cannot see these notes.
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
                  handleAddNote();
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
                  disabled={!noteContent.trim() || noteSaving}
                >
                  Save private note
                </Button>
              </form>

              <div className="space-y-2.5">
                {notes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No private notes recorded yet.</p>
                ) : (
                  notes.map((note) => (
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
                        onClick={() => handleDeleteNote(note.id)}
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

      {/* Unassign Plan Confirmation Dialog */}
      <Dialog
        open={Boolean(unassignTarget)}
        onOpenChange={(open) => !open && setUnassignTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Unassign &ldquo;{unassignTarget?.workout_plans?.name ?? 'Workout Plan'}&rdquo;?
            </DialogTitle>
            <DialogDescription>
              This removes the assigned plan from {client.full_name}. Past completed workouts remain
              in their history, and the plan template stays in your Plans library.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setUnassignTarget(null)}
              disabled={assigningPlan}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleUnassignPlan}
              disabled={assigningPlan}
            >
              <Trash2 className="h-4 w-4" />
              {assigningPlan ? 'Unassigning...' : 'Unassign Plan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Unfinished Session Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteSessionTarget)}
        onOpenChange={(open) => !open && setDeleteSessionTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete unfinished session &ldquo;{deleteSessionTarget?.title}&rdquo;?
            </DialogTitle>
            <DialogDescription>
              This permanently discards this unfinished workout session and any sets logged in it so
              far. Completed workout sessions cannot be deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteSessionTarget(null)}
              disabled={sessionSaving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeleteUnfinishedSession}
              disabled={sessionSaving}
            >
              <Trash2 className="h-4 w-4" />
              {sessionSaving ? 'Deleting...' : 'Delete Session'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Plan Modal */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Workout Plan</DialogTitle>
            <DialogDescription>
              Assign the latest version of a plan to {client.full_name}. Future updates won&apos;t
              change completed workouts.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!assignPlanId) return;
              handleAssignPlan();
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
                {trainerPlans.map((p) => (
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
              <Button type="submit" disabled={!assignPlanId || assigningPlan}>
                {assigningPlan ? 'Assigning...' : 'Assign Plan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
