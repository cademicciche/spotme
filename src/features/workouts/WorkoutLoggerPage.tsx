import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Dumbbell,
  Eye,
  Loader2,
  Lock,
  Minus,
  Pause,
  Plus,
  Radio,
  RefreshCw,
  SkipForward,
  Square,
  Timer,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { Input, Textarea } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import { useDeviceMode } from '@/hooks/useDeviceMode';
import { loadOfflineQueue } from '@/lib/offlineQueue';
import {
  calculateWorkingVolumeKg,
  displayToKg,
  formatDistance,
  formatDuration,
  formatRepRange,
  formatVolume,
  formatWeight,
  kgToDisplay,
} from '@/lib/units';
import { canUserDeleteSession, canUserLogSession, getSessionMode } from '@/lib/sessionMode';
import { playRestCompleteDing, unlockRestTimerAudio } from '@/lib/restTimerAudio';
import {
  useWorkoutSessionsStore,
  type CompletionSummary,
  type RealtimeConnectionStatus,
} from '@/stores';
import type { WorkoutExercise, WorkoutSet } from '@/types/database';
import { toast } from 'sonner';

const EMPTY_EXERCISES: WorkoutExercise[] = [];
const EMPTY_PREV_PERF: Record<string, string> = {};

function formatHeroClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function WorkoutLoggerPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { profile } = useAuth();
  const { isMobile } = useDeviceMode();
  const navigate = useNavigate();
  const unit = profile?.preferred_unit ?? 'lb';

  const session = useWorkoutSessionsStore((s) =>
    sessionId ? (s.byId[sessionId] ?? null) : null
  );
  const detailLoading = useWorkoutSessionsStore((s) => s.detailLoading);
  const error = useWorkoutSessionsStore((s) => s.error);
  const syncState = useWorkoutSessionsStore((s) => s.syncState);
  const pendingQueueCount = useWorkoutSessionsStore((s) => s.pendingQueueCount);
  const finishing = useWorkoutSessionsStore((s) => s.saving);
  const prevPerfKey = sessionId ? `${sessionId}:${unit}` : '';
  const prevPerfMap = useWorkoutSessionsStore((s) =>
    prevPerfKey ? (s.prevPerformanceByKey[prevPerfKey] ?? EMPTY_PREV_PERF) : EMPTY_PREV_PERF
  );

  const fetchSessionById = useWorkoutSessionsStore((s) => s.fetchSessionById);
  const fetchPreviousExercisePerformance = useWorkoutSessionsStore(
    (s) => s.fetchPreviousExercisePerformance
  );
  const updateWorkoutSetLocal = useWorkoutSessionsStore((s) => s.updateWorkoutSetLocal);
  const persistWorkoutSet = useWorkoutSessionsStore((s) => s.persistWorkoutSet);
  const addWorkoutSet = useWorkoutSessionsStore((s) => s.addWorkoutSet);
  const toggleSkipWorkoutExercise = useWorkoutSessionsStore((s) => s.toggleSkipWorkoutExercise);
  const syncOfflineQueue = useWorkoutSessionsStore((s) => s.syncOfflineQueue);
  const setSyncState = useWorkoutSessionsStore((s) => s.setSyncState);
  const completeWorkoutSession = useWorkoutSessionsStore((s) => s.completeWorkoutSession);
  const deleteUnfinishedSession = useWorkoutSessionsStore((s) => s.deleteUnfinishedSession);
  const subscribeToSession = useWorkoutSessionsStore((s) => s.subscribeToSession);
  const joinSessionBroadcast = useWorkoutSessionsStore((s) => s.joinSessionBroadcast);
  const updateSessionRestTimer = useWorkoutSessionsStore((s) => s.updateSessionRestTimer);

  const exercises = session?.workout_exercises ?? EMPTY_EXERCISES;
  const userRole = profile?.role ?? null;
  const isTrainerViewer = userRole === 'trainer';
  const sessionMode = getSessionMode(session);
  const isTrainerLed = sessionMode === 'trainer_led';
  const canLog = canUserLogSession(session, userRole);
  const canDelete = canUserDeleteSession(session, userRole);
  const isReadOnlyViewer = Boolean(session) && !canLog;
  const backToListPath = isTrainerViewer
    ? session?.client_id
      ? `/trainer/clients/${session.client_id}`
      : '/trainer/clients'
    : '/client/workouts';
  const backToHomePath = isTrainerViewer
    ? session?.client_id
      ? `/trainer/clients/${session.client_id}`
      : '/trainer'
    : '/client';

  const [sessionNotes, setSessionNotes] = useState('');
  const [notesHydratedForId, setNotesHydratedForId] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeConnectionStatus>('connecting');
  const [manualRefreshing, setManualRefreshing] = useState(false);

  // Elapsed workout timer
  const [elapsedSec, setElapsedSec] = useState(0);
  // Rest countdown timer (synced via session.rest_timer_ends_at)
  const [restRemainingSec, setRestRemainingSec] = useState<number>(0);
  const [restTotalSec, setRestTotalSec] = useState<number>(90);
  const completedRestEndsAtRef = useRef<number | null>(null);

  const [finishModalOpen, setFinishModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [summary, setSummary] = useState<CompletionSummary | null>(null);
  const [expandedExIds, setExpandedExIds] = useState<Record<string, boolean>>({});
  const autoExpandedForSession = useRef<string | null>(null);
  const debounceTimers = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!session || exercises.length === 0 || autoExpandedForSession.current === session.id) return;
    const firstIncomplete =
      exercises.find(
        (ex) => !ex.is_skipped && (ex.workout_sets ?? []).some((s) => !s.is_completed)
      ) ?? exercises[0];
    if (firstIncomplete) {
      setExpandedExIds({ [firstIncomplete.id]: true });
      autoExpandedForSession.current = session.id;
    }
  }, [session, exercises]);

  useEffect(() => {
    if (!sessionId) return;
    fetchSessionById(sessionId, { applyOfflineOverlay: false }).catch(() => {});
  }, [sessionId, fetchSessionById]);

  // Overlay offline edits only when this user is allowed to log this session
  useEffect(() => {
    if (!sessionId || !canLog) return;
    if (loadOfflineQueue().some((q) => q.sessionId === sessionId)) {
      fetchSessionById(sessionId, { applyOfflineOverlay: true }).catch(() => {});
    }
  }, [sessionId, canLog, fetchSessionById]);

  // Keep trainer broadcast channel pre-warmed while actively leading a trainer-led session
  useEffect(() => {
    if (!sessionId || !canLog || !isTrainerLed) return;
    return joinSessionBroadcast(sessionId);
  }, [sessionId, canLog, isTrainerLed, joinSessionBroadcast]);

  // Live Realtime subscription for read-only viewers (e.g., client watching a trainer-led session)
  useEffect(() => {
    if (!sessionId || !isReadOnlyViewer) return;
    const unsubscribe = subscribeToSession(
      sessionId,
      (status) => {
        setRealtimeStatus(status);
        if (status === 'live') {
          // Catch up any edits that landed right before subscription connected
          fetchSessionById(sessionId, { applyOfflineOverlay: false, silent: true }).catch(() => {});
        }
      },
      () => {
        toast.info('This unfinished workout session was deleted');
        navigate(backToListPath, { replace: true });
      }
    );
    return unsubscribe;
  }, [sessionId, isReadOnlyViewer, subscribeToSession, fetchSessionById, navigate, backToListPath]);

  // Continuous silent safety-net sync + focus/visibility refresh for live read-only sessions
  useEffect(() => {
    if (!sessionId || !isReadOnlyViewer || session?.status === 'completed') {
      return;
    }
    const silentSync = () => {
      fetchSessionById(sessionId, { applyOfflineOverlay: false, silent: true }).catch(() => {});
    };
    const intervalMs = realtimeStatus === 'live' ? 3_500 : 2_500;
    const id = window.setInterval(silentSync, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') silentSync();
    };
    window.addEventListener('focus', silentSync);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', silentSync);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [sessionId, isReadOnlyViewer, session?.status, realtimeStatus, fetchSessionById]);

  const handleManualLiveRefresh = async () => {
    if (!sessionId) return;
    setManualRefreshing(true);
    try {
      await fetchSessionById(sessionId, { applyOfflineOverlay: false });
    } catch {
      // handled in store
    } finally {
      setManualRefreshing(false);
    }
  };

  useEffect(() => {
    if (session && notesHydratedForId !== session.id) {
      setSessionNotes(session.client_notes ?? '');
      setNotesHydratedForId(session.id);
    }
  }, [session, notesHydratedForId]);

  // Fetch previous completed performance for every exercise in this session
  const exerciseIds = useMemo(
    () =>
      exercises
        .map((e) => e.exercise_id)
        .filter((id): id is string => Boolean(id)),
    [exercises]
  );
  const exerciseIdsKey = exerciseIds.join(',');

  const targetClientId = session?.client_id ?? profile?.id ?? null;

  useEffect(() => {
    if (!targetClientId || !sessionId || !exerciseIdsKey) return;
    fetchPreviousExercisePerformance({
      clientId: targetClientId,
      sessionId,
      exerciseIds: exerciseIdsKey.split(','),
      unit,
    }).catch(() => {});
  }, [targetClientId, sessionId, exerciseIdsKey, unit, fetchPreviousExercisePerformance]);

  // Elapsed timer
  useEffect(() => {
    if (!session?.started_at || summary || session.status === 'completed') return;
    const startMs = new Date(session.started_at).getTime();
    const tick = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [session?.started_at, session?.status, summary]);

  // Unlock Web Audio on first user interaction so rest-complete chime plays reliably
  useEffect(() => {
    const unlock = () => unlockRestTimerAudio();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const shouldShowRestTimer = canLog || isTrainerLed;
  const restEndsAtMs = useMemo(() => {
    if (
      !shouldShowRestTimer ||
      !session?.rest_timer_ends_at ||
      summary ||
      session.status === 'completed'
    ) {
      return null;
    }
    const ms = new Date(session.rest_timer_ends_at).getTime();
    return Number.isFinite(ms) ? ms : null;
  }, [shouldShowRestTimer, session?.rest_timer_ends_at, session?.status, summary]);

  const startRestTimer = useCallback(
    (seconds: number) => {
      if (!sessionId || !canLog || seconds <= 0) return;
      unlockRestTimerAudio();
      setRestTotalSec(seconds);
      const endsAtIso = new Date(Date.now() + seconds * 1000).toISOString();
      updateSessionRestTimer(sessionId, endsAtIso);
    },
    [sessionId, canLog, updateSessionRestTimer]
  );

  const extendRestTimer = useCallback(
    (deltaSeconds: number) => {
      if (!sessionId || !canLog || deltaSeconds <= 0) return;
      unlockRestTimerAudio();
      const baseMs = Math.max(Date.now(), restEndsAtMs ?? Date.now());
      const endsAtIso = new Date(baseMs + deltaSeconds * 1000).toISOString();
      updateSessionRestTimer(sessionId, endsAtIso);
    },
    [sessionId, canLog, restEndsAtMs, updateSessionRestTimer]
  );

  const skipRestTimer = useCallback(() => {
    if (!sessionId || !canLog) return;
    updateSessionRestTimer(sessionId, null);
  }, [sessionId, canLog, updateSessionRestTimer]);

  // Drift-free rest countdown timer with completion ding
  useEffect(() => {
    if (restEndsAtMs === null) {
      setRestRemainingSec(0);
      return;
    }

    const initialRemaining = Math.max(0, Math.ceil((restEndsAtMs - Date.now()) / 1000));
    if (initialRemaining <= 0) {
      setRestRemainingSec(0);
      return;
    }

    setRestRemainingSec(initialRemaining);

    const id = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((restEndsAtMs - Date.now()) / 1000));
      setRestRemainingSec(remaining);
      if (remaining <= 0) {
        window.clearInterval(id);
        if (completedRestEndsAtRef.current !== restEndsAtMs) {
          completedRestEndsAtRef.current = restEndsAtMs;
          playRestCompleteDing();
          toast.info('Rest complete — ready for your next set!');
        }
      }
    }, 250);

    return () => window.clearInterval(id);
  }, [restEndsAtMs]);

  // Retry offline queue automatically when connectivity returns (interactive loggers only)
  const syncPendingQueue = useCallback(async () => {
    if (!canLog || loadOfflineQueue().length === 0) return;
    const res = await syncOfflineQueue();
    if (res.synced > 0 && res.remaining === 0) {
      toast.success(`Synced ${res.synced} offline edit${res.synced === 1 ? '' : 's'}`);
    }
  }, [canLog, syncOfflineQueue]);

  useEffect(() => {
    if (!canLog) return;
    const onOnline = () => {
      syncPendingQueue();
    };
    const onOffline = () => {
      setSyncState('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    if (navigator.onLine && loadOfflineQueue().length > 0) {
      syncPendingQueue();
    }
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [canLog, syncPendingQueue, setSyncState]);

  const updateSetField = (
    exId: string,
    setId: string,
    patch: Partial<WorkoutSet>,
    immediate = false
  ) => {
    if (!sessionId || !canLog) return;
    updateWorkoutSetLocal(sessionId, exId, setId, patch);

    if (immediate) {
      window.clearTimeout(debounceTimers.current[setId]);
      persistWorkoutSet(sessionId, setId, patch);
    } else {
      setSyncState('saving');
      window.clearTimeout(debounceTimers.current[setId]);
      debounceTimers.current[setId] = window.setTimeout(() => {
        persistWorkoutSet(sessionId, setId, patch);
      }, 450);
    }
  };

  const toggleSetComplete = (ex: WorkoutExercise, set: WorkoutSet) => {
    if (!canLog) return;
    const nextDone = !set.is_completed;
    // Prefill prescribed defaults if client taps complete without typing
    const weightKg =
      set.actual_weight_kg ?? (ex.measurement_type === 'weight_reps' ? set.prescribed_weight_kg : null);
    const defaultReps = set.prescribed_reps ? parseInt(set.prescribed_reps, 10) || null : null;
    const reps =
      set.actual_reps ??
      (ex.measurement_type === 'weight_reps' || ex.measurement_type === 'bodyweight_reps'
        ? defaultReps
        : null);
    const dur =
      set.actual_duration_sec ??
      (ex.measurement_type === 'duration' || ex.measurement_type === 'distance_duration'
        ? set.prescribed_duration_sec
        : null);
    const dist =
      set.actual_distance_m ??
      (ex.measurement_type === 'distance_duration' ? set.prescribed_distance_m : null);

    updateSetField(
      ex.id,
      set.id,
      {
        actual_weight_kg: weightKg,
        actual_reps: reps,
        actual_duration_sec: dur,
        actual_distance_m: dist,
        is_completed: nextDone,
        completed_at: nextDone ? new Date().toISOString() : null,
      },
      true
    );

    if (nextDone && ex.prescribed_rest_seconds > 0) {
      startRestTimer(ex.prescribed_rest_seconds);
    }
  };

  const addExtraSet = async (ex: WorkoutExercise) => {
    if (!sessionId || !canLog) return;
    try {
      await addWorkoutSet(sessionId, ex);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add set');
    }
  };

  const toggleSkipExercise = async (ex: WorkoutExercise) => {
    if (!sessionId || !canLog) return;
    try {
      await toggleSkipWorkoutExercise(sessionId, ex.id, !ex.is_skipped);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update exercise');
    }
  };

  const allSets = useMemo(() => exercises.flatMap((e) => e.workout_sets ?? []), [exercises]);
  const liveVolumeKg = useMemo(() => calculateWorkingVolumeKg(allSets), [allSets]);
  const incompleteWorkingSets = useMemo(
    () =>
      exercises
        .filter((e) => !e.is_skipped)
        .flatMap((e) => e.workout_sets ?? [])
        .filter((s) => s.set_type === 'working' && !s.is_completed).length,
    [exercises]
  );

  const handleCompleteWorkout = async () => {
    if (!sessionId || !canLog) return;
    try {
      const result = await completeWorkoutSession(sessionId, sessionNotes);
      setFinishModalOpen(false);
      setSummary(result);
      toast.success('Workout completed and synced!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to complete workout');
    }
  };

  if (detailLoading && !session) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!session) {
    return (
      <ErrorState
        title="Workout session not found"
        message={error ?? undefined}
        onRetry={() => sessionId && fetchSessionById(sessionId, { applyOfflineOverlay: false })}
      />
    );
  }

  // Show completion summary either right after finishing OR when a live-watched session finishes
  const effectiveSummary: CompletionSummary | null =
    summary ??
    (session.status === 'completed'
      ? {
          session_id: session.id,
          duration_seconds: session.duration_seconds ?? elapsedSec,
          total_volume_kg: session.total_volume_kg,
          total_working_sets: session.total_working_sets,
          total_reps: session.total_reps,
          pr_count: allSets.filter((s) => s.is_pr).length,
        }
      : null);

  if (effectiveSummary) {
    return (
      <Card className="mx-auto max-w-lg border-primary/30">
        <CardContent className="space-y-6 p-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-white shadow-md">
            <Trophy className="h-8 w-8" />
          </div>
          <div>
            <div className="mb-2 flex items-center justify-center gap-2">
              <Badge variant="success">Workout Complete</Badge>
              {isTrainerLed && <Badge variant="navy">Trainer-led</Badge>}
            </div>
            <h1 className="text-2xl font-extrabold">{session.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {isTrainerViewer
                ? `Great session! ${session.client?.full_name ?? 'Your client'} has been notified and can review the logged sets.`
                : isTrainerLed
                  ? 'Your trainer has completed this session. Review your full breakdown below.'
                  : 'Great work! Your trainer has been notified and can now review your sets.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-left">
            <div className="rounded-xl bg-muted p-3.5">
              <p className="text-xs text-muted-foreground">Duration</p>
              <p className="text-lg font-extrabold">
                {formatDuration(effectiveSummary.duration_seconds)}
              </p>
            </div>
            <div className="rounded-xl bg-muted p-3.5">
              <p className="text-xs text-muted-foreground">Working Volume</p>
              <p className="text-lg font-extrabold">
                {formatVolume(effectiveSummary.total_volume_kg, unit)}
              </p>
            </div>
            <div className="rounded-xl bg-muted p-3.5">
              <p className="text-xs text-muted-foreground">Completed Sets / Reps</p>
              <p className="text-lg font-extrabold">
                {effectiveSummary.total_working_sets} sets • {effectiveSummary.total_reps} reps
              </p>
            </div>
            <div className="rounded-xl bg-primary-soft p-3.5">
              <p className="text-xs text-primary">Personal Records</p>
              <p className="text-lg font-extrabold text-primary">
                {effectiveSummary.pr_count} new PR{effectiveSummary.pr_count === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="flex-1" size="lg" onClick={() => navigate(backToHomePath)}>
              {isTrainerViewer ? 'Back to Client' : 'Back to Home'}
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="flex-1"
              onClick={() =>
                navigate(
                  isTrainerViewer
                    ? `/trainer/clients/${session.client_id}?session=${effectiveSummary.session_id}`
                    : `/client/workouts/history/${effectiveSummary.session_id}`
                )
              }
            >
              View Breakdown
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const handleDeleteSession = async () => {
    if (!session || !canDelete) return;
    try {
      await deleteUnfinishedSession(session.id);
      setDeleteModalOpen(false);
      toast.success('Unfinished workout session deleted');
      navigate(backToListPath, { replace: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Unable to delete workout session');
    }
  };

  const deleteSessionModal = (
    <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete unfinished session &ldquo;{session?.title}&rdquo;?</DialogTitle>
          <DialogDescription>
            This permanently discards this unfinished workout session and any logged sets in it.
            Completed workout sessions cannot be deleted.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setDeleteModalOpen(false)}
            disabled={finishing}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleDeleteSession}
            disabled={finishing}
          >
            <Trash2 className="h-4 w-4" />
            {finishing ? 'Deleting...' : 'Delete Session'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  // Dedicated Live Read-Only View (client watching a trainer-led session, or trainer viewing a client-only session)
  if (isReadOnlyViewer) {
    const totalWorkingSets = exercises
      .filter((e) => !e.is_skipped)
      .flatMap((e) => e.workout_sets ?? [])
      .filter((s) => s.set_type === 'working').length;
    const completedWorkingSets = Math.max(0, totalWorkingSets - incompleteWorkingSets);

    return (
      <div className={`space-y-4 pb-10 ${isMobile ? 'px-4 pt-3' : ''}`}>
        {/* Sticky Live Read-Only Header */}
        <div className="sticky top-0 z-20 -mx-4 border-b border-navbar-line bg-navbar/95 px-4 py-3 backdrop-blur-md sm:mx-0 sm:rounded-xl sm:border sm:shadow-2xs safe-top">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Button
                variant="ghost"
                size="icon-sm"
                asChild
                aria-label="Back to workouts"
              >
                <Link to={backToListPath}>
                  <ArrowLeft className="h-4 w-4" />
                </Link>
              </Button>
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <h1 className="text-base font-extrabold leading-tight text-foreground">
                    {session.title}
                  </h1>
                  <Badge variant={isTrainerLed ? 'navy' : 'outline'}>
                    {isTrainerLed ? 'Trainer-led' : 'Client-only'}
                  </Badge>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {session.started_at && (
                    <>
                      <span className="font-mono font-semibold text-foreground">
                        {formatHeroClock(elapsedSec)}
                      </span>
                      <span>•</span>
                    </>
                  )}
                  <span>{formatVolume(liveVolumeKg, unit)}</span>
                  <span>•</span>
                  <span>
                    {completedWorkingSets}/{totalWorkingSets} working sets
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                aria-label="Live update status"
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  realtimeStatus === 'live'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'border-layer-line bg-surface text-muted-foreground'
                }`}
              >
                <Radio
                  className={`h-3 w-3 ${realtimeStatus === 'live' ? 'animate-pulse text-emerald-600' : ''}`}
                />
                {realtimeStatus === 'live'
                  ? 'Live'
                  : realtimeStatus === 'connecting'
                    ? 'Connecting...'
                    : 'Auto-syncing'}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={manualRefreshing}
                onClick={handleManualLiveRefresh}
                aria-label="Refresh live session"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${manualRefreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              {canDelete && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={finishing}
                  onClick={() => setDeleteModalOpen(true)}
                  aria-label="Delete session"
                  className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              )}
            </div>
          </div>

          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-primary/25 bg-primary/10 px-3.5 py-2.5 text-xs text-foreground">
            {isTrainerLed ? (
              <Eye className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            ) : (
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            )}
            <div>
              <p className="font-bold">
                {isTrainerLed
                  ? session.status === 'not_started'
                    ? 'Waiting for your trainer to start this session'
                    : 'Live Trainer-Led Session (Read-only)'
                  : 'Client-Only Session (Read-only)'}
              </p>
              <p className="mt-0.5 text-muted-foreground">
                {isTrainerLed
                  ? `${session.trainer?.full_name ?? 'Your trainer'} is leading and logging this workout. Sets and updates appear here automatically — you cannot edit or log data.`
                  : 'This session is marked client-only. Only the client can start and log sets.'}
              </p>
            </div>
          </div>

          {isTrainerLed && restRemainingSec > 0 && (
            <div
              role="status"
              aria-live="off"
              aria-label="Rest timer"
              className={`mt-3 flex items-center justify-between bg-primary text-primary-foreground shadow-sm ${
                isMobile ? 'rounded-2xl px-4 py-3' : 'rounded-xl px-3.5 py-2.5'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Timer className={isMobile ? 'size-5 shrink-0' : 'h-4 w-4 shrink-0'} />
                <div>
                  <p
                    className={
                      isMobile
                        ? 'text-[10px] font-bold uppercase tracking-widest opacity-85'
                        : 'text-xs font-semibold opacity-90'
                    }
                  >
                    Rest Timer
                  </p>
                  {isMobile && (
                    <p className="font-display text-2xl font-black italic leading-none tabular-nums">
                      {formatDuration(restRemainingSec)}
                    </p>
                  )}
                </div>
              </div>
              {!isMobile && (
                <span className="font-mono text-base font-extrabold tabular-nums">
                  {formatDuration(restRemainingSec)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Read-Only Exercise & Set Progress Cards */}
        <div className="space-y-3">
          {exercises.map((ex) => {
            const exSets = ex.workout_sets ?? [];
            const doneCount = exSets.filter((s) => s.is_completed).length;

            return (
              <Card key={ex.id} className={ex.is_skipped ? 'opacity-60' : undefined}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {ex.superset_group && (
                          <Badge variant="default">Superset {ex.superset_group}</Badge>
                        )}
                        <CardTitle className="text-base">{ex.exercise_name}</CardTitle>
                        {ex.is_skipped && <Badge variant="warning">Skipped</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Target: {ex.prescribed_sets}×
                        {formatRepRange(ex.prescribed_rep_min, ex.prescribed_rep_max)}
                        {ex.prescribed_weight_kg
                          ? ` @ ${formatWeight(ex.prescribed_weight_kg, unit)}`
                          : ''}
                        {ex.prescribed_rest_seconds ? ` • ${ex.prescribed_rest_seconds}s rest` : ''}
                        {ex.prescribed_tempo ? ` • Tempo ${ex.prescribed_tempo}` : ''}
                      </p>
                      {ex.prescribed_notes && (
                        <p className="mt-1.5 rounded-lg bg-muted/70 px-2.5 py-1.5 text-xs text-foreground">
                          Coach cue: {ex.prescribed_notes}
                        </p>
                      )}
                    </div>
                    <Badge variant={doneCount === exSets.length && exSets.length > 0 ? 'success' : 'outline'}>
                      {doneCount}/{exSets.length} done
                    </Badge>
                  </div>
                </CardHeader>

                {!ex.is_skipped && (
                  <CardContent className="space-y-2">
                    {exSets.map((set) => {
                      const targetSummary =
                        ex.measurement_type === 'duration'
                          ? formatDuration(set.prescribed_duration_sec)
                          : ex.measurement_type === 'distance_duration'
                            ? `${formatDistance(set.prescribed_distance_m, unit)} · ${formatDuration(set.prescribed_duration_sec)}`
                            : `${set.prescribed_weight_kg != null ? formatWeight(set.prescribed_weight_kg, unit) : 'BW'} × ${set.prescribed_reps ?? '—'}`;

                      const hasActual =
                        set.actual_weight_kg != null ||
                        set.actual_reps != null ||
                        set.actual_duration_sec != null ||
                        set.actual_distance_m != null;

                      const actualSummary = !hasActual
                        ? '—'
                        : ex.measurement_type === 'duration'
                          ? formatDuration(set.actual_duration_sec)
                          : ex.measurement_type === 'distance_duration'
                            ? `${formatDistance(set.actual_distance_m, unit)} · ${formatDuration(set.actual_duration_sec)}`
                            : `${set.actual_weight_kg != null ? formatWeight(set.actual_weight_kg, unit) : 'BW'} × ${set.actual_reps ?? '—'}`;

                      return (
                        <div
                          key={set.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${
                            set.is_completed
                              ? 'border-emerald-500/40 bg-emerald-500/10'
                              : 'border-layer-line bg-background-1/60'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className="font-extrabold text-foreground">
                              {set.set_type === 'warmup' ? 'Warmup' : `Set #${set.set_number}`}
                            </span>
                            <span className="text-muted-foreground">Target: {targetSummary}</span>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span className="font-bold text-foreground">{actualSummary}</span>
                            {set.rpe != null && (
                              <span className="text-muted-foreground">RPE {set.rpe}</span>
                            )}
                            <Badge variant={set.is_completed ? 'success' : 'outline'}>
                              {set.is_completed ? (
                                <span className="inline-flex items-center gap-1">
                                  <Check className="h-3 w-3" /> Done
                                </span>
                              ) : (
                                'Pending'
                              )}
                            </Badge>
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>

        {session.client_notes && (
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-muted-foreground">Session notes</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">
                {session.client_notes}
              </p>
            </CardContent>
          </Card>
        )}
        {deleteSessionModal}
      </div>
    );
  }

  // Dedicated full-screen athletic mobile Workout Logger (Screenshot 1 inspired; desktop/tablet unchanged below)
  if (isMobile) {
    const totalWorkingSets = exercises
      .filter((e) => !e.is_skipped)
      .flatMap((e) => e.workout_sets ?? [])
      .filter((s) => s.set_type === 'working').length;
    const completedWorkingSets = Math.max(0, totalWorkingSets - incompleteWorkingSets);

    const toggleExpandExercise = (id: string) => {
      setExpandedExIds((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    const triggerFinish = () => {
      if (incompleteWorkingSets > 0) {
        setFinishModalOpen(true);
      } else {
        handleCompleteWorkout();
      }
    };

    return (
      <div className="flex min-h-dvh flex-col bg-card text-foreground">
        {/* Top Control Row (Screenshot 1 top bar: X close on left, sync + rest timer on right) */}
        <div className="sticky top-0 z-30 border-b border-line-2 bg-card/95 px-4 pb-3 pt-3 backdrop-blur-md safe-top">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                toast.info(
                  isTrainerViewer
                    ? 'Session paused — resume anytime from the client profile'
                    : 'Workout paused — resume anytime from Home or Workouts'
                );
                navigate(backToListPath);
              }}
              aria-label="Pause and exit to workouts"
              className="inline-flex size-12 items-center justify-center rounded-2xl text-primary active:bg-surface cursor-pointer"
            >
              <X className="size-7 stroke-[2.25]" />
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={syncPendingQueue}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-layer-line bg-surface px-3.5 text-xs font-bold cursor-pointer"
                title="Autosave sync status"
              >
                {syncState === 'saving' || syncState === 'retrying' ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                    <span>{syncState === 'retrying' ? 'Retrying...' : 'Saving...'}</span>
                  </>
                ) : syncState === 'offline' ? (
                  <>
                    <CloudOff className="size-3.5 text-amber-600" />
                    <span className="text-amber-700 dark:text-amber-300">
                      Offline ({pendingQueueCount})
                    </span>
                  </>
                ) : syncState === 'error' ? (
                  <>
                    <RefreshCw className="size-3.5 text-destructive" />
                    <span className="text-destructive">Retry ({pendingQueueCount})</span>
                  </>
                ) : (
                  <>
                    <Cloud className="size-3.5 text-emerald-600" />
                    <span className="text-emerald-700 dark:text-emerald-400">Saved</span>
                  </>
                )}
              </button>

              <button
                type="button"
                aria-label="Start rest timer"
                onClick={() => startRestTimer(restTotalSec || 90)}
                className="inline-flex size-12 items-center justify-center rounded-2xl bg-surface text-foreground active:bg-surface-hover cursor-pointer"
              >
                <Timer className="size-5.5" />
              </button>

              {canDelete && (
                <button
                  type="button"
                  aria-label="Delete session"
                  disabled={finishing}
                  onClick={() => setDeleteModalOpen(true)}
                  className="inline-flex size-12 items-center justify-center rounded-2xl bg-surface text-destructive active:bg-destructive/10 cursor-pointer"
                >
                  <Trash2 className="size-5" />
                </button>
              )}
            </div>
          </div>

          {/* Centered Oversized Framed Elapsed Clock (Screenshot 1 centerpiece) */}
          <div className="mt-2 flex justify-center">
            <div
              aria-label="Elapsed workout timer"
              className="inline-flex min-w-[232px] items-center justify-center rounded-2xl border-2 border-primary bg-background-1/70 px-6 py-2.5 shadow-2xs"
            >
              <span className="font-display text-5xl font-black italic tracking-tight tabular-nums text-foreground">
                {formatHeroClock(elapsedSec)}
              </span>
            </div>
          </div>

          {/* Active Rest Countdown Banner */}
          {restRemainingSec > 0 && (
            <div
              role="status"
              aria-live="off"
              aria-label="Rest timer"
              className="mt-3 flex items-center justify-between rounded-2xl bg-primary px-4 py-3 text-primary-foreground shadow-sm"
            >
              <div className="flex items-center gap-2.5">
                <Timer className="size-5" />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest opacity-85">
                    Rest Timer
                  </p>
                  <p className="font-display text-2xl font-black italic leading-none tabular-nums">
                    {formatDuration(restRemainingSec)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => extendRestTimer(15)}
                  className="min-h-11 rounded-xl bg-white/20 px-4 text-sm font-extrabold active:bg-white/30 cursor-pointer"
                >
                  +15s
                </button>
                <button
                  type="button"
                  onClick={skipRestTimer}
                  className="min-h-11 rounded-xl bg-white/20 px-4 text-sm font-extrabold active:bg-white/30 cursor-pointer"
                >
                  Skip
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Exercise Count & Live Volume Bar */}
        <div className="flex items-baseline justify-between gap-3 px-4 pb-3 pt-4">
          <h1 className="font-display text-2xl font-extrabold italic tracking-tight text-foreground">
            {exercises.length} exercise{exercises.length === 1 ? '' : 's'}
          </h1>
          <span className="font-display text-base font-extrabold tabular-nums text-primary">
            {formatVolume(liveVolumeKg, unit)}
          </span>
        </div>

        {/* Full-Bleed Workout Section Bar (Screenshot 1 "Warm-Up | +3 Minutes" style) */}
        <div className="flex items-center justify-between gap-2 border-y border-line-2 bg-surface/80 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-lg font-extrabold text-foreground">{session.title}</span>
            {isTrainerLed && (
              <Badge variant="navy" className="shrink-0">
                Trainer-led
              </Badge>
            )}
          </div>
          <span className="shrink-0 text-sm font-extrabold text-primary">
            {completedWorkingSets}/{totalWorkingSets} Sets
          </span>
        </div>

        {/* Connected Vertical Timeline Exercise List */}
        <div className="relative flex-1 px-4 pt-3">
          {exercises.length > 1 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-12 left-[47px] top-12 w-0.5 bg-line-3"
            />
          )}

          <div className="space-y-3">
            {exercises.map((ex) => {
              const exSets = ex.workout_sets ?? [];
              const doneSets = exSets.filter((s) => s.is_completed).length;
              const allDone = exSets.length > 0 && doneSets === exSets.length;
              const isExpanded = Boolean(expandedExIds[ex.id]);
              const prevText = ex.exercise_id ? prevPerfMap[ex.exercise_id] : null;

              return (
                <div
                  key={ex.id}
                  className={`relative rounded-2xl transition-colors ${
                    ex.is_skipped ? 'opacity-55' : ''
                  }`}
                >
                  {/* Large Timeline Exercise Row */}
                  <button
                    type="button"
                    onClick={() => toggleExpandExercise(ex.id)}
                    aria-expanded={isExpanded}
                    className="flex min-h-[90px] w-full items-center gap-4 py-2 text-left cursor-pointer"
                  >
                    {/* Large 64x64 Visual Tile on Timeline */}
                    <div
                      className={`relative z-10 flex size-16 shrink-0 items-center justify-center rounded-2xl border-2 transition-colors ${
                        allDone
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : isExpanded
                            ? 'border-primary bg-primary/14 text-primary'
                            : 'border-line-2 bg-surface text-foreground'
                      }`}
                    >
                      {allDone ? (
                        <Check className="size-8 stroke-[2.5]" />
                      ) : (
                        <Dumbbell className="size-7" />
                      )}
                      <span className="absolute -bottom-1.5 -right-1.5 rounded-lg border border-card bg-inverse px-1.5 py-0.5 text-[10px] font-black tabular-nums text-foreground-inverse">
                        {doneSets}/{exSets.length}
                      </span>
                    </div>

                    {/* Oversized Title + Uppercase Prescription */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ex.superset_group && (
                          <Badge variant="default" className="text-[10px]">
                            Superset {ex.superset_group}
                          </Badge>
                        )}
                        {ex.is_skipped && <Badge variant="warning">Skipped</Badge>}
                      </div>
                      <p className="truncate text-[18px] font-extrabold leading-snug text-foreground">
                        {ex.exercise_name}
                      </p>
                      <p className="mt-0.5 text-xs font-bold uppercase tracking-wider text-muted-foreground-1">
                        {ex.prescribed_sets} SETS ·{' '}
                        {formatRepRange(ex.prescribed_rep_min, ex.prescribed_rep_max)} REPS
                        {ex.prescribed_weight_kg
                          ? ` · ${formatWeight(ex.prescribed_weight_kg, unit)}`
                          : ''}
                      </p>
                      {prevText && (
                        <p className="mt-0.5 text-xs font-bold text-primary">Prev: {prevText}</p>
                      )}
                    </div>

                    <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground-1">
                      {isExpanded ? (
                        <ChevronUp className="size-5.5" />
                      ) : (
                        <ChevronDown className="size-5.5" />
                      )}
                    </span>
                  </button>

                  {/* Expanded Oversized Set Logger */}
                  {isExpanded && !ex.is_skipped && (
                    <div className="mt-1 space-y-3 rounded-2xl border border-card-line bg-background-1/65 p-3.5">
                      {ex.prescribed_notes && (
                        <p className="rounded-xl bg-surface px-3.5 py-2.5 text-sm text-foreground">
                          <span className="font-bold text-primary">Coach cue:</span>{' '}
                          {ex.prescribed_notes}
                        </p>
                      )}

                      {exSets.map((set) => {
                        const weightDisplay = kgToDisplay(set.actual_weight_kg, unit);
                        const step = unit === 'lb' ? 5 : 2.5;
                        const targetLabel =
                          ex.measurement_type === 'duration'
                            ? set.prescribed_duration_sec
                              ? formatDuration(set.prescribed_duration_sec)
                              : null
                            : ex.measurement_type === 'distance_duration'
                              ? [
                                  set.prescribed_distance_m
                                    ? `${set.prescribed_distance_m}m`
                                    : null,
                                  set.prescribed_duration_sec
                                    ? formatDuration(set.prescribed_duration_sec)
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || null
                              : [
                                  set.prescribed_weight_kg
                                    ? formatWeight(set.prescribed_weight_kg, unit)
                                    : null,
                                  set.prescribed_reps ? `${set.prescribed_reps} reps` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' × ') || null;

                        return (
                          <div
                            key={set.id}
                            className={`space-y-3 rounded-2xl border p-4 transition-colors ${
                              set.is_completed
                                ? 'border-emerald-500/45 bg-emerald-500/10'
                                : 'border-layer-line bg-card'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-base font-extrabold text-foreground">
                                  {set.set_type === 'warmup' ? 'Warmup' : `Set #${set.set_number}`}
                                </span>
                                {targetLabel && (
                                  <p className="truncate text-xs font-bold uppercase tracking-wider text-muted-foreground-1">
                                    Target: {targetLabel}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleSetComplete(ex, set)}
                                aria-label={
                                  set.is_completed
                                    ? `Mark set ${set.set_number} incomplete`
                                    : `Complete set ${set.set_number}`
                                }
                                className={`inline-flex h-12 min-w-[120px] shrink-0 items-center justify-center gap-1.5 rounded-2xl px-4 text-[15px] font-extrabold transition-all active:scale-95 cursor-pointer ${
                                  set.is_completed
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'border-2 border-primary/40 bg-primary/10 text-primary active:bg-primary active:text-primary-foreground'
                                }`}
                              >
                                <Check className="size-5 stroke-[2.5]" />
                                <span>{set.is_completed ? 'Done' : 'Log Set'}</span>
                              </button>
                            </div>

                            {ex.measurement_type === 'weight_reps' && (
                              <div>
                                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                                  Weight ({unit})
                                </span>
                                <div className="flex items-center gap-2.5">
                                  <button
                                    type="button"
                                    aria-label="Decrease weight"
                                    onClick={() => {
                                      const current =
                                        weightDisplay ??
                                        kgToDisplay(set.prescribed_weight_kg, unit) ??
                                        0;
                                      const next = Math.max(0, current - step);
                                      updateSetField(ex.id, set.id, {
                                        actual_weight_kg: displayToKg(next, unit),
                                      });
                                    }}
                                    className="flex size-13 shrink-0 items-center justify-center rounded-2xl border border-layer-line bg-surface text-foreground active:scale-95 cursor-pointer"
                                  >
                                    <Minus className="size-5" />
                                  </button>
                                  <Input
                                    type="number"
                                    inputMode="decimal"
                                    step="0.5"
                                    min={0}
                                    aria-label={`Set ${set.set_number} weight in ${unit}`}
                                    value={weightDisplay ?? ''}
                                    placeholder={
                                      set.prescribed_weight_kg
                                        ? String(kgToDisplay(set.prescribed_weight_kg, unit))
                                        : unit
                                    }
                                    onChange={(e) =>
                                      updateSetField(ex.id, set.id, {
                                        actual_weight_kg:
                                          e.target.value === ''
                                            ? null
                                            : displayToKg(Number(e.target.value), unit),
                                      })
                                    }
                                    className="h-13 flex-1 text-center text-xl font-black"
                                  />
                                  <button
                                    type="button"
                                    aria-label="Increase weight"
                                    onClick={() => {
                                      const current =
                                        weightDisplay ??
                                        kgToDisplay(set.prescribed_weight_kg, unit) ??
                                        0;
                                      updateSetField(ex.id, set.id, {
                                        actual_weight_kg: displayToKg(current + step, unit),
                                      });
                                    }}
                                    className="flex size-13 shrink-0 items-center justify-center rounded-2xl border border-layer-line bg-surface text-foreground active:scale-95 cursor-pointer"
                                  >
                                    <Plus className="size-5" />
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="grid grid-cols-2 gap-2.5">
                              {(ex.measurement_type === 'weight_reps' ||
                                ex.measurement_type === 'bodyweight_reps') && (
                                <div>
                                  <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                                    Reps
                                  </span>
                                  <Input
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    aria-label={`Set ${set.set_number} reps`}
                                    value={set.actual_reps ?? ''}
                                    placeholder={set.prescribed_reps ?? 'Reps'}
                                    onChange={(e) =>
                                      updateSetField(ex.id, set.id, {
                                        actual_reps:
                                          e.target.value === '' ? null : Number(e.target.value),
                                      })
                                    }
                                    className="h-13 text-center text-xl font-black"
                                  />
                                </div>
                              )}

                              {(ex.measurement_type === 'duration' ||
                                ex.measurement_type === 'distance_duration') && (
                                <div>
                                  <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                                    Duration (sec)
                                  </span>
                                  <Input
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    aria-label={`Set ${set.set_number} duration in seconds`}
                                    value={set.actual_duration_sec ?? ''}
                                    placeholder={
                                      set.prescribed_duration_sec
                                        ? String(set.prescribed_duration_sec)
                                        : 'Sec'
                                    }
                                    onChange={(e) =>
                                      updateSetField(ex.id, set.id, {
                                        actual_duration_sec:
                                          e.target.value === '' ? null : Number(e.target.value),
                                      })
                                    }
                                    className="h-13 text-center text-xl font-black"
                                  />
                                </div>
                              )}

                              {ex.measurement_type === 'distance_duration' && (
                                <div>
                                  <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                                    Distance (m)
                                  </span>
                                  <Input
                                    type="number"
                                    inputMode="decimal"
                                    min={0}
                                    aria-label={`Set ${set.set_number} distance in meters`}
                                    value={set.actual_distance_m ?? ''}
                                    placeholder={
                                      set.prescribed_distance_m
                                        ? String(set.prescribed_distance_m)
                                        : 'Meters'
                                    }
                                    onChange={(e) =>
                                      updateSetField(ex.id, set.id, {
                                        actual_distance_m:
                                          e.target.value === '' ? null : Number(e.target.value),
                                      })
                                    }
                                    className="h-13 text-center text-xl font-black"
                                  />
                                </div>
                              )}

                              <div>
                                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-muted-foreground-1">
                                  RPE (1–10)
                                </span>
                                <Input
                                  type="number"
                                  inputMode="decimal"
                                  min={1}
                                  max={10}
                                  step="0.5"
                                  aria-label={`Set ${set.set_number} RPE`}
                                  value={set.rpe ?? ''}
                                  placeholder="—"
                                  onChange={(e) =>
                                    updateSetField(ex.id, set.id, {
                                      rpe: e.target.value === '' ? null : Number(e.target.value),
                                    })
                                  }
                                  className="h-13 text-center text-lg font-bold"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <Button type="button" variant="soft" size="sm" onClick={() => addExtraSet(ex)}>
                          <Plus className="size-4" /> Set
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => startRestTimer(ex.prescribed_rest_seconds || 90)}
                        >
                          <Timer className="size-4" /> {ex.prescribed_rest_seconds || restTotalSec}s
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleSkipExercise(ex)}
                        >
                          <SkipForward className="size-4" /> Skip
                        </Button>
                      </div>
                    </div>
                  )}

                  {isExpanded && ex.is_skipped && (
                    <div className="mt-1 flex items-center justify-between rounded-2xl border border-line-2 bg-surface/60 p-3.5">
                      <span className="text-sm font-semibold text-muted-foreground-1">
                        Exercise skipped
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => toggleSkipExercise(ex)}
                      >
                        Unskip
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Session Notes */}
          <div className="mt-6 rounded-2xl border border-card-line bg-background-1/60 p-4">
            <label
              htmlFor="session-notes"
              className="mb-2 block text-xs font-bold uppercase tracking-widest text-muted-foreground-1"
            >
              {isTrainerViewer ? 'Session Notes (Visible to Client)' : 'Workout Notes for Trainer'}
            </label>
            <Textarea
              id="session-notes"
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              placeholder="How did energy, form, and weight feel today?"
              className="min-h-[84px]"
            />
          </div>
        </div>

        {/* Centered Prominent Floating Circular Stop / Finish Action Bar (Screenshot 1 iconic FAB) */}
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-navbar-line bg-card/95 px-6 pt-2.5 backdrop-blur-lg shadow-[0_-6px_24px_rgba(23,22,20,0.12)] safe-bottom">
          <div className="mx-auto flex max-w-md items-center justify-between">
            <button
              type="button"
              onClick={() => {
                toast.info(
                  isTrainerViewer
                    ? 'Session paused — resume anytime from the client profile'
                    : 'Workout paused — resume anytime from Home or Workouts'
                );
                navigate(backToHomePath);
              }}
              className="inline-flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-4 text-xs font-bold text-muted-foreground-1 active:bg-surface cursor-pointer"
            >
              <Pause className="size-5" />
              <span>Pause</span>
            </button>

            <button
              type="button"
              disabled={finishing}
              onClick={triggerFinish}
              aria-label="Finish workout"
              className="-mt-7 flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl ring-4 ring-card transition-transform active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <Square className="size-6 fill-current" />
            </button>

            <button
              type="button"
              disabled={finishing}
              onClick={triggerFinish}
              className="inline-flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-4 text-xs font-bold text-primary active:bg-surface cursor-pointer"
            >
              <CheckCircle2 className="size-5" />
              <span>{finishing ? 'Saving' : 'Finish'}</span>
            </button>
          </div>
        </div>

        {/* Confirm Incomplete Sets Bottom Sheet */}
        <Dialog open={finishModalOpen} onOpenChange={setFinishModalOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Finish with incomplete sets?</DialogTitle>
              <DialogDescription>
                You still have <strong>{incompleteWorkingSets}</strong> incomplete working set
                {incompleteWorkingSets === 1 ? '' : 's'}. You can finish now and save only your
                completed sets, or go back and finish them.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setFinishModalOpen(false)}>
                Keep logging
              </Button>
              <Button onClick={handleCompleteWorkout} disabled={finishing}>
                {finishing ? 'Completing...' : 'Finish Workout Anyway'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {deleteSessionModal}
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-16">
      {/* Sticky Active Workout Header */}
      <div className="sticky top-15 z-20 -mx-4 border-b border-navbar-line bg-navbar/95 px-4 py-3 backdrop-blur-md sm:mx-0 sm:rounded-xl sm:border sm:shadow-2xs mobile:top-14 mobile:-mx-4 mobile:rounded-none mobile:border-x-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Button
              variant="ghost"
              size="icon-sm"
              asChild
              aria-label="Pause and exit to workouts"
              title="Pause and exit — progress is autosaved"
            >
              <Link to={backToListPath}>
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-extrabold leading-tight">
                  {session.title}
                </h1>
                {isTrainerLed && <Badge variant="navy">Trainer-led</Badge>}
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {isTrainerViewer && session.client?.full_name && (
                  <>
                    <span className="font-semibold text-foreground">
                      {session.client.full_name}
                    </span>
                    <span>•</span>
                  </>
                )}
                <span className="font-mono font-semibold text-foreground">
                  {formatDuration(elapsedSec)}
                </span>
                <span>•</span>
                <span>{formatVolume(liveVolumeKg, unit)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Visible Sync Status Indicator */}
            <button
              type="button"
              onClick={syncPendingQueue}
              className="inline-flex items-center gap-1.5 rounded-full border border-layer-line bg-surface px-2.5 py-1 text-[11px] font-medium cursor-pointer"
              title="Autosave sync status"
            >
              {syncState === 'saving' || syncState === 'retrying' ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin text-primary" />
                  <span>{syncState === 'retrying' ? 'Retrying...' : 'Saving...'}</span>
                </>
              ) : syncState === 'offline' ? (
                <>
                  <CloudOff className="h-3 w-3 text-amber-600" />
                  <span className="text-amber-700 dark:text-amber-300">
                    Offline ({pendingQueueCount})
                  </span>
                </>
              ) : syncState === 'error' ? (
                <>
                  <RefreshCw className="h-3 w-3 text-destructive" />
                  <span className="text-destructive">Retry ({pendingQueueCount})</span>
                </>
              ) : (
                <>
                  <Cloud className="h-3 w-3 text-emerald-600" />
                  <span className="text-emerald-700 dark:text-emerald-400">Saved</span>
                </>
              )}
            </button>

            {canDelete && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={finishing}
                onClick={() => setDeleteModalOpen(true)}
                aria-label="Delete session"
                className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            )}

            <Button
              size="sm"
              onClick={() => {
                if (incompleteWorkingSets > 0) {
                  setFinishModalOpen(true);
                } else {
                  handleCompleteWorkout();
                }
              }}
              disabled={finishing}
            >
              <CheckCircle2 className="h-4 w-4" /> Finish
            </Button>
          </div>
        </div>

        {/* Rest Timer Banner */}
        {restRemainingSec > 0 && (
          <div
            role="status"
            aria-live="off"
            aria-label="Rest timer"
            className="mt-2.5 flex items-center justify-between rounded-xl bg-primary px-3.5 py-2 text-white"
          >
            <div className="flex items-center gap-2">
              <Timer className="h-4 w-4" />
              <span className="text-xs font-semibold">Rest Timer</span>
              <span className="font-mono text-base font-extrabold tabular-nums">
                {formatDuration(restRemainingSec)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => extendRestTimer(15)}
                className="rounded-lg bg-white/20 px-2 py-1 text-xs font-bold hover:bg-white/30 cursor-pointer mobile:min-h-11 mobile:rounded-xl mobile:px-3.5 mobile:text-sm"
              >
                +15s
              </button>
              <button
                type="button"
                onClick={skipRestTimer}
                className="rounded-lg bg-white/20 px-2 py-1 text-xs font-bold hover:bg-white/30 cursor-pointer mobile:min-h-11 mobile:rounded-xl mobile:px-3.5 mobile:text-sm"
              >
                Skip
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Exercise Cards */}
      {exercises.map((ex) => {
        const prevText = ex.exercise_id ? prevPerfMap[ex.exercise_id] : null;
        return (
          <Card key={ex.id} className={ex.is_skipped ? 'opacity-60' : undefined}>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {ex.superset_group && (
                      <Badge variant="default">Superset {ex.superset_group}</Badge>
                    )}
                    <CardTitle className="text-base">{ex.exercise_name}</CardTitle>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Target: {ex.prescribed_sets}×
                    {formatRepRange(ex.prescribed_rep_min, ex.prescribed_rep_max)}
                    {ex.prescribed_weight_kg
                      ? ` @ ${formatWeight(ex.prescribed_weight_kg, unit)}`
                      : ''}
                    {ex.prescribed_rest_seconds ? ` • ${ex.prescribed_rest_seconds}s rest` : ''}
                    {ex.prescribed_tempo ? ` • Tempo ${ex.prescribed_tempo}` : ''}
                  </p>
                  {prevText && (
                    <p className="mt-0.5 text-xs font-semibold text-primary">
                      Previous best: {prevText}
                    </p>
                  )}
                  {ex.prescribed_notes && (
                    <p className="mt-1 rounded-lg bg-muted/70 px-2.5 py-1.5 text-xs text-foreground">
                      Coach cue: {ex.prescribed_notes}
                    </p>
                  )}
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => toggleSkipExercise(ex)}
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  {ex.is_skipped ? 'Unskip' : 'Skip'}
                </Button>
              </div>
            </CardHeader>

            {!ex.is_skipped && (
              <CardContent className="space-y-2.5">
                {(ex.workout_sets ?? []).map((set) => {
                  const weightDisplay = kgToDisplay(set.actual_weight_kg, unit);
                  const step = unit === 'lb' ? 5 : 2.5;

                  return (
                    <div
                      key={set.id}
                      className={`rounded-xl border p-3 transition-colors ${
                        set.is_completed
                          ? 'border-emerald-500/40 bg-emerald-500/8'
                          : 'border-layer-line bg-background-1/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Set Badge */}
                        <div className="flex w-11 shrink-0 flex-col items-center">
                          <span className="text-xs font-extrabold text-foreground">
                            {set.set_type === 'warmup' ? 'W' : `#${set.set_number}`}
                          </span>
                          {set.prescribed_reps && (
                            <span className="text-[10px] text-muted-foreground">
                              {set.prescribed_reps}
                            </span>
                          )}
                        </div>

                        {/* Weight Controls (weighted exercises) */}
                        {ex.measurement_type === 'weight_reps' && (
                          <div className="flex flex-1 min-w-[132px] items-center gap-1">
                            <button
                              type="button"
                              aria-label="Decrease weight"
                              onClick={() => {
                                const current =
                                  weightDisplay ??
                                  kgToDisplay(set.prescribed_weight_kg, unit) ??
                                  0;
                                const next = Math.max(0, current - step);
                                updateSetField(ex.id, set.id, {
                                  actual_weight_kg: displayToKg(next, unit),
                                });
                              }}
                              className="flex h-11 w-9 shrink-0 items-center justify-center rounded-lg border border-layer-line bg-layer text-layer-foreground hover:bg-layer-hover cursor-pointer"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <div className="relative flex-1">
                              <Input
                                type="number"
                                inputMode="decimal"
                                step="0.5"
                                min={0}
                                aria-label={`Set ${set.set_number} weight in ${unit}`}
                                value={weightDisplay ?? ''}
                                placeholder={
                                  set.prescribed_weight_kg
                                    ? String(kgToDisplay(set.prescribed_weight_kg, unit))
                                    : unit
                                }
                                onChange={(e) =>
                                  updateSetField(ex.id, set.id, {
                                    actual_weight_kg:
                                      e.target.value === ''
                                        ? null
                                        : displayToKg(Number(e.target.value), unit),
                                  })
                                }
                                className="h-11 pr-7 text-center font-bold"
                              />
                              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-muted-foreground">
                                {unit}
                              </span>
                            </div>
                            <button
                              type="button"
                              aria-label="Increase weight"
                              onClick={() => {
                                const current =
                                  weightDisplay ??
                                  kgToDisplay(set.prescribed_weight_kg, unit) ??
                                  0;
                                updateSetField(ex.id, set.id, {
                                  actual_weight_kg: displayToKg(current + step, unit),
                                });
                              }}
                              className="flex h-11 w-9 shrink-0 items-center justify-center rounded-lg border border-layer-line bg-layer text-layer-foreground hover:bg-layer-hover cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}

                        {/* Reps Input */}
                        {(ex.measurement_type === 'weight_reps' ||
                          ex.measurement_type === 'bodyweight_reps') && (
                          <div className="relative w-24 shrink-0">
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              aria-label={`Set ${set.set_number} reps`}
                              value={set.actual_reps ?? ''}
                              placeholder={set.prescribed_reps ?? 'Reps'}
                              onChange={(e) =>
                                updateSetField(ex.id, set.id, {
                                  actual_reps:
                                    e.target.value === '' ? null : Number(e.target.value),
                                })
                              }
                              className="h-11 pr-9 text-center font-bold"
                            />
                            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-muted-foreground">
                              reps
                            </span>
                          </div>
                        )}

                        {/* Duration Input */}
                        {(ex.measurement_type === 'duration' ||
                          ex.measurement_type === 'distance_duration') && (
                          <div className="relative flex-1 min-w-[100px]">
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              aria-label={`Set ${set.set_number} duration in seconds`}
                              value={set.actual_duration_sec ?? ''}
                              placeholder={
                                set.prescribed_duration_sec
                                  ? String(set.prescribed_duration_sec)
                                  : 'Sec'
                              }
                              onChange={(e) =>
                                updateSetField(ex.id, set.id, {
                                  actual_duration_sec:
                                    e.target.value === '' ? null : Number(e.target.value),
                                })
                              }
                              className="h-11 pr-9 text-center font-bold"
                            />
                            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-muted-foreground">
                              sec
                            </span>
                          </div>
                        )}

                        {/* Distance Input */}
                        {ex.measurement_type === 'distance_duration' && (
                          <div className="relative flex-1 min-w-[100px]">
                            <Input
                              type="number"
                              inputMode="decimal"
                              min={0}
                              aria-label={`Set ${set.set_number} distance in meters`}
                              value={set.actual_distance_m ?? ''}
                              placeholder={
                                set.prescribed_distance_m
                                  ? String(set.prescribed_distance_m)
                                  : 'Meters'
                              }
                              onChange={(e) =>
                                updateSetField(ex.id, set.id, {
                                  actual_distance_m:
                                    e.target.value === '' ? null : Number(e.target.value),
                                })
                              }
                              className="h-11 pr-8 text-center font-bold"
                            />
                            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-muted-foreground">
                              m
                            </span>
                          </div>
                        )}

                        {/* RPE quick input */}
                        <div className="relative w-18 shrink-0">
                          <Input
                            type="number"
                            inputMode="decimal"
                            min={1}
                            max={10}
                            step="0.5"
                            aria-label={`Set ${set.set_number} RPE`}
                            value={set.rpe ?? ''}
                            placeholder="RPE"
                            onChange={(e) =>
                              updateSetField(ex.id, set.id, {
                                rpe: e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                            className="h-11 text-center text-xs"
                          />
                        </div>

                        {/* Big One-Handed Complete Button */}
                        <button
                          type="button"
                          onClick={() => toggleSetComplete(ex, set)}
                          aria-label={
                            set.is_completed
                              ? `Mark set ${set.set_number} incomplete`
                              : `Complete set ${set.set_number}`
                          }
                          className={`flex h-11 w-12 shrink-0 items-center justify-center rounded-lg font-bold transition-all cursor-pointer ${
                            set.is_completed
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'border border-layer-line bg-layer text-muted-foreground-1 hover:border-primary hover:text-primary'
                          }`}
                        >
                          <Check className="h-5 w-5" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                <div className="flex items-center justify-between pt-1">
                  <Button type="button" variant="soft" size="sm" onClick={() => addExtraSet(ex)}>
                    <Plus className="h-3.5 w-3.5" /> Add Set
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => startRestTimer(ex.prescribed_rest_seconds || 90)}
                  >
                    <Timer className="h-3.5 w-3.5" /> Rest ({ex.prescribed_rest_seconds || restTotalSec}s)
                  </Button>
                </div>
              </CardContent>
            )}
          </Card>
        );
      })}

      {/* Session Notes & Actions */}
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="space-y-1.5">
            <label htmlFor="session-notes" className="text-xs font-semibold text-muted-foreground">
              {isTrainerViewer
                ? 'Session notes (visible to client, optional)'
                : 'Workout notes for your trainer (optional)'}
            </label>
            <Textarea
              id="session-notes"
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              placeholder="How did energy, form, and weight feel today?"
              className="min-h-[70px]"
            />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="outline"
              className="flex-1"
              size="lg"
              onClick={() => {
                toast.info(
                  isTrainerViewer
                    ? 'Session paused — resume anytime from the client profile'
                    : 'Workout paused — resume anytime from Home or Workouts'
                );
                navigate(backToHomePath);
              }}
            >
              <Pause className="h-4 w-4" /> Pause &amp; Exit
            </Button>
            <Button
              className="flex-1"
              size="lg"
              disabled={finishing}
              onClick={() => {
                if (incompleteWorkingSets > 0) {
                  setFinishModalOpen(true);
                } else {
                  handleCompleteWorkout();
                }
              }}
            >
              <CheckCircle2 className="h-4 w-4" />
              {finishing ? 'Finishing...' : 'Complete Workout'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Confirm Incomplete Sets Modal */}
      <Dialog open={finishModalOpen} onOpenChange={setFinishModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Finish with incomplete sets?</DialogTitle>
            <DialogDescription>
              You still have <strong>{incompleteWorkingSets}</strong> incomplete working set
              {incompleteWorkingSets === 1 ? '' : 's'}. You can finish now and save only your
              completed sets, or go back and finish them.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFinishModalOpen(false)}>
              Keep logging
            </Button>
            <Button onClick={handleCompleteWorkout} disabled={finishing}>
              {finishing ? 'Completing...' : 'Finish Workout Anyway'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {deleteSessionModal}
    </div>
  );
}
