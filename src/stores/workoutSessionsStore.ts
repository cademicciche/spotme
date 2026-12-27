import { create } from 'zustand';
import {
  enqueueSetUpdate,
  flushOfflineQueue,
  loadOfflineQueue,
  removeSessionFromOfflineQueue,
  type SyncState,
} from '@/lib/offlineQueue';
import { supabase } from '@/lib/supabase';
import { formatDuration, formatWeight } from '@/lib/units';
import type {
  SessionMode,
  WeightUnit,
  WorkoutExercise,
  WorkoutFeedback,
  WorkoutSession,
  WorkoutSet,
} from '@/types/database';
import {
  indexById,
  toErrorMessage,
  triggerTransactionalEmailDispatch,
} from '@/stores/helpers';

export interface PrSetSummary {
  id: string;
  actual_weight_kg: number | null;
  actual_reps: number | null;
  completed_at: string | null;
  workout_exercises: { exercise_name: string };
}

export type RealtimeConnectionStatus = 'connecting' | 'live' | 'disconnected';

export interface CompletionSummary {
  session_id: string;
  duration_seconds: number;
  total_volume_kg: number;
  total_working_sets: number;
  total_reps: number;
  pr_count: number;
}

export interface WorkoutSessionWithPrSets extends WorkoutSession {
  workout_sets?: Array<{ id: string; is_pr: boolean }>;
}

function sortExercisesAndSets(exercises: WorkoutExercise[]): WorkoutExercise[] {
  return [...exercises]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((ex) => ({
      ...ex,
      workout_sets: [...(ex.workout_sets ?? [])].sort((a, b) => a.set_number - b.set_number),
    }));
}

function mergeSession(
  prev: WorkoutSessionWithPrSets | undefined,
  next: WorkoutSessionWithPrSets
): WorkoutSessionWithPrSets {
  if (!prev) {
    return next.workout_exercises
      ? { ...next, workout_exercises: sortExercisesAndSets(next.workout_exercises) }
      : next;
  }
  return {
    ...prev,
    ...next,
    client: next.client ?? prev.client,
    trainer: next.trainer ?? prev.trainer,
    workout_exercises: next.workout_exercises
      ? sortExercisesAndSets(next.workout_exercises)
      : prev.workout_exercises,
    workout_feedback: next.workout_feedback ?? prev.workout_feedback,
    workout_sets: next.workout_sets ?? prev.workout_sets,
  };
}

function toNullableNumber(val: unknown): number | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isNaN(num) ? null : num;
}

function normalizeSetNumericFields<T extends Partial<WorkoutSet>>(record: T): T {
  const next = { ...record };
  if ('actual_weight_kg' in next) next.actual_weight_kg = toNullableNumber(next.actual_weight_kg) ?? null;
  if ('actual_reps' in next) next.actual_reps = toNullableNumber(next.actual_reps) ?? null;
  if ('actual_duration_sec' in next) next.actual_duration_sec = toNullableNumber(next.actual_duration_sec) ?? null;
  if ('actual_distance_m' in next) next.actual_distance_m = toNullableNumber(next.actual_distance_m) ?? null;
  if ('prescribed_weight_kg' in next) next.prescribed_weight_kg = toNullableNumber(next.prescribed_weight_kg) ?? null;
  if ('rpe' in next) next.rpe = toNullableNumber(next.rpe) ?? null;
  if ('rir' in next) next.rir = toNullableNumber(next.rir) ?? null;
  return next;
}

function normalizeSessionNumericFields<T extends Partial<WorkoutSession>>(record: T): T {
  const next = { ...record };
  if ('total_volume_kg' in next && next.total_volume_kg !== undefined) {
    next.total_volume_kg = Number(next.total_volume_kg) || 0;
  }
  if ('total_working_sets' in next && next.total_working_sets !== undefined) {
    next.total_working_sets = Number(next.total_working_sets) || 0;
  }
  if ('total_reps' in next && next.total_reps !== undefined) {
    next.total_reps = Number(next.total_reps) || 0;
  }
  if ('duration_seconds' in next) {
    next.duration_seconds = toNullableNumber(next.duration_seconds) ?? null;
  }
  return next;
}

let realtimeChannelSeq = 0;

interface BroadcastChannelEntry {
  channel: ReturnType<typeof supabase.channel>;
  refs: number;
  subscribed: boolean;
  pendingPayloads: Array<{ event: string; payload: Record<string, unknown> }>;
  cleanupTimer: number | null;
  listeners: Set<(event: string, payload: unknown) => void>;
  statusListeners: Set<(status: 'live' | 'disconnected') => void>;
}

const broadcastRegistry = new Map<string, BroadcastChannelEntry>();
const lastRestTimerBroadcastAt = new Map<string, number>();

function retainBroadcastChannel(topic: string): BroadcastChannelEntry | null {
  if (typeof supabase.channel !== 'function') return null;

  const existing = broadcastRegistry.get(topic);
  if (existing) {
    if (existing.cleanupTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(existing.cleanupTimer);
      existing.cleanupTimer = null;
    }
    existing.refs += 1;
    return existing;
  }

  const ch = supabase.channel(topic, {
    config: { broadcast: { self: false, ack: false } },
  });
  const entry: BroadcastChannelEntry = {
    channel: ch,
    refs: 1,
    subscribed: false,
    pendingPayloads: [],
    cleanupTimer: null,
    listeners: new Set(),
    statusListeners: new Set(),
  };
  broadcastRegistry.set(topic, entry);

  const wireEvents = [
    'set_updated',
    'set_added',
    'exercise_updated',
    'session_updated',
    'session_deleted',
    'session_changed',
    'rest_timer_updated',
  ];
  for (const ev of wireEvents) {
    ch.on('broadcast', { event: ev }, ({ payload }) => {
      for (const listener of entry.listeners) {
        listener(ev, payload);
      }
    });
  }

  ch.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      entry.subscribed = true;
      for (const cb of entry.statusListeners) cb('live');
      const queued = entry.pendingPayloads.splice(0, entry.pendingPayloads.length);
      for (const item of queued) {
        if (typeof entry.channel.send === 'function') {
          entry.channel
            .send({ type: 'broadcast', event: item.event, payload: item.payload })
            .catch(() => {});
        }
      }
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      entry.subscribed = false;
      for (const cb of entry.statusListeners) cb('disconnected');
    }
  });

  return entry;
}

function subscribeBroadcastListener(
  topic: string,
  onEvent: (event: string, payload: unknown) => void,
  onStatus?: (status: 'live' | 'disconnected') => void
): () => void {
  const entry = retainBroadcastChannel(topic);
  if (!entry) return () => {};
  entry.listeners.add(onEvent);
  if (onStatus) {
    entry.statusListeners.add(onStatus);
    if (entry.subscribed) {
      onStatus('live');
    }
  }
  return () => {
    entry.listeners.delete(onEvent);
    if (onStatus) entry.statusListeners.delete(onStatus);
    releaseBroadcastChannel(topic);
  };
}

function releaseBroadcastChannel(topic: string) {
  const entry = broadcastRegistry.get(topic);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  if (entry.refs === 0) {
    const teardown = () => {
      const latest = broadcastRegistry.get(topic);
      if (!latest || latest.refs > 0) return;
      broadcastRegistry.delete(topic);
      if (typeof supabase.removeChannel === 'function') {
        supabase.removeChannel(latest.channel);
      }
    };
    if (typeof window !== 'undefined') {
      entry.cleanupTimer = window.setTimeout(teardown, 250);
    } else {
      teardown();
    }
  }
}

function emitBroadcast(topic: string, event: string, payload: Record<string, unknown>) {
  if (typeof supabase.channel !== 'function') return;
  const entry = retainBroadcastChannel(topic);
  if (!entry) return;

  if (entry.subscribed && typeof entry.channel.send === 'function') {
    entry.channel
      .send({ type: 'broadcast', event, payload })
      .catch(() => {});
  } else {
    entry.pendingPayloads.push({ event, payload });
  }

  // Release our transient ref after allowing time to subscribe/flush
  if (typeof window !== 'undefined') {
    window.setTimeout(() => releaseBroadcastChannel(topic), 2500);
  } else {
    releaseBroadcastChannel(topic);
  }
}

interface WorkoutSessionsStoreState {
  byId: Record<string, WorkoutSessionWithPrSets>;
  idsByQueryKey: Record<string, string[]>;
  recentPrSets: PrSetSummary[];
  prevPerformanceByKey: Record<string, Record<string, string>>;
  syncState: SyncState;
  pendingQueueCount: number;
  loading: boolean;
  detailLoading: boolean;
  saving: boolean;
  error: string | null;

  fetchTrainerRecentCompleted: (
    trainerId: string,
    sinceIso: string,
    limit?: number
  ) => Promise<WorkoutSessionWithPrSets[]>;
  fetchTrainerScheduled: (trainerId: string, limit?: number) => Promise<WorkoutSessionWithPrSets[]>;
  fetchTrainerInRange: (
    trainerId: string,
    sinceIso: string,
    queryKey: string
  ) => Promise<WorkoutSessionWithPrSets[]>;
  fetchByClient: (
    clientId: string,
    opts?: {
      queryKey?: string;
      sinceIso?: string;
      scheduledOnly?: boolean;
      includeExercisesAndSets?: boolean;
      includeFeedback?: boolean;
      includePrSets?: boolean;
      includeTrainer?: boolean;
      silent?: boolean;
      orderBy?: 'created_at' | 'completed_at';
      ascending?: boolean;
      limit?: number;
    }
  ) => Promise<WorkoutSessionWithPrSets[]>;
  fetchSessionById: (
    sessionId: string,
    opts?: { includeFeedback?: boolean; applyOfflineOverlay?: boolean; silent?: boolean }
  ) => Promise<WorkoutSessionWithPrSets>;
  fetchRecentPrSets: (limit?: number) => Promise<PrSetSummary[]>;
  fetchPreviousExercisePerformance: (params: {
    clientId: string;
    sessionId: string;
    exerciseIds: string[];
    unit: WeightUnit;
  }) => Promise<Record<string, string>>;

  startWorkoutSession: (params: {
    plan_assignment_id: string;
    plan_day_id: string;
    scheduled_date: string;
    client_id?: string;
  }) => Promise<string>;
  joinSessionBroadcast: (sessionId: string) => () => void;
  updateSessionRestTimer: (sessionId: string, restTimerEndsAt: string | null) => Promise<void>;
  updateWorkoutSetLocal: (
    sessionId: string,
    exerciseId: string,
    setId: string,
    patch: Partial<WorkoutSet>
  ) => void;
  persistWorkoutSet: (
    sessionId: string,
    setId: string,
    patch: Partial<WorkoutSet>
  ) => Promise<void>;
  addWorkoutSet: (sessionId: string, exercise: WorkoutExercise) => Promise<WorkoutSet>;
  toggleSkipWorkoutExercise: (
    sessionId: string,
    exerciseId: string,
    isSkipped: boolean
  ) => Promise<void>;
  syncOfflineQueue: () => Promise<{ synced: number; remaining: number }>;
  setSyncState: (state: SyncState) => void;
  completeWorkoutSession: (sessionId: string, clientNotes: string) => Promise<CompletionSummary>;
  setWorkoutSessionMode: (sessionId: string, sessionMode: SessionMode) => Promise<WorkoutSession>;
  deleteUnfinishedSession: (sessionId: string) => Promise<void>;
  applyRealtimeSessionUpdate: (sessionRow: Partial<WorkoutSession> & { id: string }) => void;
  applyRealtimeSessionDelete: (sessionId: string) => void;
  applyRealtimeExerciseChange: (
    sessionId: string,
    eventType: 'INSERT' | 'UPDATE' | 'DELETE',
    record: Partial<WorkoutExercise> & { id?: string }
  ) => void;
  applyRealtimeSetChange: (
    sessionId: string,
    eventType: 'INSERT' | 'UPDATE' | 'DELETE',
    record: Partial<WorkoutSet> & { id?: string; workout_exercise_id?: string }
  ) => void;
  subscribeToSession: (
    sessionId: string,
    onStatusChange?: (status: RealtimeConnectionStatus) => void,
    onSessionDeleted?: () => void
  ) => () => void;
  subscribeToClientSessions: (clientId: string, queryKey?: string) => () => void;
  appendFeedbackToSession: (sessionId: string, feedback: WorkoutFeedback) => void;
  reset: () => void;
}

function getInitialState() {
  return {
    byId: {} as Record<string, WorkoutSessionWithPrSets>,
    idsByQueryKey: {} as Record<string, string[]>,
    recentPrSets: [] as PrSetSummary[],
    prevPerformanceByKey: {} as Record<string, Record<string, string>>,
    syncState: 'saved' as SyncState,
    pendingQueueCount: typeof window !== 'undefined' ? loadOfflineQueue().length : 0,
    loading: false,
    detailLoading: false,
    saving: false,
    error: null as string | null,
  };
}

export const useWorkoutSessionsStore = create<WorkoutSessionsStoreState>((set, get) => ({
  ...getInitialState(),

  fetchTrainerRecentCompleted: async (trainerId, sinceIso, limit = 8) => {
    const queryKey = `trainer-recent-completed:${trainerId}`;
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('workout_sessions')
        .select('*, client:profiles!workout_sessions_client_id_fkey(id, full_name, avatar_url)')
        .eq('trainer_id', trainerId)
        .eq('status', 'completed')
        .gte('completed_at', sinceIso)
        .order('completed_at', { ascending: false })
        .limit(limit);

      if (error) throw error;
      const rows = (data ?? []) as WorkoutSessionWithPrSets[];
      set((state) => ({
        byId: indexById(rows, state.byId, mergeSession),
        idsByQueryKey: { ...state.idsByQueryKey, [queryKey]: rows.map((r) => r.id) },
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load recent workouts');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  fetchTrainerScheduled: async (trainerId, limit = 100) => {
    const queryKey = `trainer-scheduled:${trainerId}`;
    try {
      const { data, error } = await supabase
        .from('workout_sessions')
        .select(
          'id, client_id, trainer_id, title, scheduled_date, status, session_mode, client:profiles!workout_sessions_client_id_fkey(id, full_name)'
        )
        .eq('trainer_id', trainerId)
        .not('scheduled_date', 'is', null)
        .limit(limit);

      if (error) throw error;
      const rows = (data ?? []) as unknown as WorkoutSessionWithPrSets[];
      set((state) => ({
        byId: indexById(rows, state.byId, mergeSession),
        idsByQueryKey: { ...state.idsByQueryKey, [queryKey]: rows.map((r) => r.id) },
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load scheduled workouts');
      set({ error: msg });
      throw err;
    }
  },

  fetchTrainerInRange: async (trainerId, sinceIso, queryKey) => {
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('workout_sessions')
        .select('*, workout_sets(id, is_pr)')
        .eq('trainer_id', trainerId)
        .gte('created_at', sinceIso);

      if (error) throw error;
      const rows = (data ?? []) as WorkoutSessionWithPrSets[];
      set((state) => ({
        byId: indexById(rows, state.byId, mergeSession),
        idsByQueryKey: { ...state.idsByQueryKey, [queryKey]: rows.map((r) => r.id) },
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load trainer workout analytics');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  fetchByClient: async (clientId, opts = {}) => {
    const queryKey = opts.queryKey ?? `client:${clientId}`;
    if (!opts.silent) {
      set({ loading: true, error: null });
    }
    try {
      const parts = ['*'];
      if (opts.includeTrainer) {
        parts.push('trainer:profiles!workout_sessions_trainer_id_fkey(id, full_name, avatar_url)');
      }
      if (opts.includeExercisesAndSets) {
        parts.push('workout_exercises(*, workout_sets(*))');
      } else if (opts.includePrSets) {
        parts.push('workout_sets(id, is_pr)');
      }
      if (opts.includeFeedback) {
        parts.push(
          'workout_feedback(*, trainer:profiles!workout_feedback_trainer_id_fkey(id, full_name, avatar_url))'
        );
      }
      const selectClause = parts.join(', ');

      let query = supabase
        .from('workout_sessions')
        .select(selectClause)
        .eq('client_id', clientId);

      if (opts.scheduledOnly) {
        query = query.not('scheduled_date', 'is', null);
      }
      if (opts.sinceIso) {
        query = query.gte('created_at', opts.sinceIso);
      }

      const orderCol = opts.orderBy ?? 'created_at';
      query = query.order(orderCol, { ascending: opts.ascending ?? false });

      if (opts.limit) {
        query = query.limit(opts.limit);
      }

      const { data, error } = await query;
      if (error) throw error;

      const rows = (data ?? []) as unknown as WorkoutSessionWithPrSets[];
      set((state) => ({
        byId: indexById(rows, state.byId, mergeSession),
        idsByQueryKey: { ...state.idsByQueryKey, [queryKey]: rows.map((r) => r.id) },
        ...(opts.silent ? {} : { loading: false }),
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load workout sessions');
      if (!opts.silent) {
        set({ loading: false, error: msg });
      }
      throw err;
    }
  },

  fetchSessionById: async (sessionId, opts = {}) => {
    const fetchStartedAt = Date.now();
    if (!opts.silent) {
      set({ detailLoading: true, error: null });
    }
    try {
      const selectClause = opts.includeFeedback
        ? '*, client:profiles!workout_sessions_client_id_fkey(id, full_name, avatar_url), trainer:profiles!workout_sessions_trainer_id_fkey(id, full_name, avatar_url), workout_exercises(*, workout_sets(*)), workout_feedback(*, trainer:profiles!workout_feedback_trainer_id_fkey(id, full_name))'
        : '*, client:profiles!workout_sessions_client_id_fkey(id, full_name, avatar_url), trainer:profiles!workout_sessions_trainer_id_fkey(id, full_name, avatar_url), workout_exercises(*, workout_sets(*))';

      const { data, error } = await supabase
        .from('workout_sessions')
        .select(selectClause)
        .eq('id', sessionId)
        .single();

      if (error) throw error;
      let session = data as unknown as WorkoutSessionWithPrSets;

      if (session.workout_exercises) {
        let sorted = sortExercisesAndSets(session.workout_exercises);
        if (opts.applyOfflineOverlay) {
          const queued = loadOfflineQueue();
          const queueMap = new Map(queued.map((q) => [q.id, q.patch]));
          sorted = sorted.map((ex) => ({
            ...ex,
            workout_sets: (ex.workout_sets ?? []).map((s) => {
              const pending = queueMap.get(s.id);
              return pending ? { ...s, ...pending } : s;
            }),
          }));
        }
        session = { ...session, workout_exercises: sorted };
      }

      set((state) => {
        const prev = state.byId[session.id];
        const lastBroadcastAt = lastRestTimerBroadcastAt.get(session.id);
        const keepPrevRestTimer =
          prev !== undefined &&
          (!('rest_timer_ends_at' in session) ||
            (lastBroadcastAt !== undefined && fetchStartedAt < lastBroadcastAt + 2000));
        const merged = mergeSession(prev, session);
        if (keepPrevRestTimer) {
          merged.rest_timer_ends_at = prev.rest_timer_ends_at;
        }
        return {
          byId: { ...state.byId, [session.id]: merged },
          pendingQueueCount: typeof window !== 'undefined' ? loadOfflineQueue().length : 0,
          ...(opts.silent ? {} : { detailLoading: false }),
        };
      });
      return session;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load workout session');
      if (!opts.silent) {
        set({ detailLoading: false, error: msg });
      }
      throw err;
    }
  },

  fetchRecentPrSets: async (limit = 4) => {
    try {
      const { data, error } = await supabase
        .from('workout_sets')
        .select(
          'id, actual_weight_kg, actual_reps, completed_at, workout_exercises!inner(exercise_name)'
        )
        .eq('is_pr', true)
        .order('completed_at', { ascending: false })
        .limit(limit);

      if (error) throw error;
      const rows = (data ?? []) as unknown as PrSetSummary[];
      set({ recentPrSets: rows });
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load recent personal records');
      set({ error: msg });
      throw err;
    }
  },

  fetchPreviousExercisePerformance: async ({ clientId, sessionId, exerciseIds, unit }) => {
    if (exerciseIds.length === 0) return {};
    const cacheKey = `${sessionId}:${unit}`;
    try {
      const { data, error } = await supabase
        .from('workout_exercises')
        .select(
          'exercise_id, workout_sets(actual_weight_kg, actual_reps, actual_duration_sec, set_type, is_completed), workout_sessions!inner(id, client_id, status, completed_at)'
        )
        .in('exercise_id', exerciseIds)
        .eq('workout_sessions.client_id', clientId)
        .eq('workout_sessions.status', 'completed')
        .neq('workout_sessions.id', sessionId)
        .order('completed_at', { referencedTable: 'workout_sessions', ascending: false })
        .limit(40);

      if (error) throw error;

      const map: Record<string, string> = {};
      for (const row of (data ?? []) as unknown as Array<{
        exercise_id: string;
        workout_sets: WorkoutSet[];
      }>) {
        if (map[row.exercise_id]) continue;
        const best = row.workout_sets
          .filter((s) => s.set_type === 'working' && s.is_completed)
          .sort((a, b) => (b.actual_weight_kg ?? 0) - (a.actual_weight_kg ?? 0))[0];
        if (best) {
          if (best.actual_weight_kg != null && best.actual_reps != null) {
            map[row.exercise_id] =
              `${formatWeight(best.actual_weight_kg, unit)} × ${best.actual_reps}`;
          } else if (best.actual_reps != null) {
            map[row.exercise_id] = `${best.actual_reps} reps`;
          } else if (best.actual_duration_sec != null) {
            map[row.exercise_id] = formatDuration(best.actual_duration_sec);
          }
        }
      }

      set((state) => ({
        prevPerformanceByKey: {
          ...state.prevPerformanceByKey,
          [cacheKey]: map,
        },
      }));
      return map;
    } catch {
      return {};
    }
  },

  startWorkoutSession: async ({ plan_assignment_id, plan_day_id, scheduled_date, client_id }) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase.rpc('start_workout_session', {
        p_plan_assignment_id: plan_assignment_id,
        p_plan_day_id: plan_day_id,
        p_scheduled_date: scheduled_date,
      });
      if (error) throw error;
      const sessionId = data as string;
      if (client_id) {
        emitBroadcast(`live-client-bc:${client_id}`, 'session_changed', {
          session_id: sessionId,
          status: 'in_progress',
        });
      }
      set({ saving: false });
      return sessionId;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to start workout session');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  joinSessionBroadcast: (sessionId) => {
    const topic = `live-session-bc:${sessionId}`;
    retainBroadcastChannel(topic);
    return () => releaseBroadcastChannel(topic);
  },

  updateSessionRestTimer: async (sessionId, restTimerEndsAt) => {
    const existing = get().byId[sessionId];
    lastRestTimerBroadcastAt.set(sessionId, Date.now());

    set((state) => {
      const session = state.byId[sessionId];
      if (!session) return state;
      return {
        byId: {
          ...state.byId,
          [sessionId]: {
            ...session,
            rest_timer_ends_at: restTimerEndsAt,
          },
        },
      };
    });

    if (existing?.session_mode === 'trainer_led') {
      emitBroadcast(`live-session-bc:${sessionId}`, 'rest_timer_updated', {
        id: sessionId,
        rest_timer_ends_at: restTimerEndsAt,
      });
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    try {
      const query = supabase.from('workout_sessions');
      if (query && typeof query.update === 'function') {
        await query
          .update({ rest_timer_ends_at: restTimerEndsAt })
          .eq('id', sessionId);
      }
    } catch {
      // Non-blocking: local countdown and Realtime Broadcast remain active
    }
  },

  updateWorkoutSetLocal: (sessionId, exerciseId, setId, patch) => {
    set((state) => {
      const session = state.byId[sessionId];
      if (!session?.workout_exercises) return state;
      return {
        byId: {
          ...state.byId,
          [sessionId]: {
            ...session,
            workout_exercises: session.workout_exercises.map((ex) =>
              ex.id !== exerciseId
                ? ex
                : {
                    ...ex,
                    workout_sets: (ex.workout_sets ?? []).map((s) =>
                      s.id === setId ? { ...s, ...patch } : s
                    ),
                  }
            ),
          },
        },
      };
    });
  },

  persistWorkoutSet: async (sessionId, setId, patch) => {
    const dbPatch = {
      actual_weight_kg: patch.actual_weight_kg,
      actual_reps: patch.actual_reps,
      actual_duration_sec: patch.actual_duration_sec,
      actual_distance_m: patch.actual_distance_m,
      rpe: patch.rpe,
      rir: patch.rir,
      is_completed: patch.is_completed,
      completed_at: patch.completed_at,
      notes: patch.notes,
    };
    const cleanPatch = Object.fromEntries(
      Object.entries(dbPatch).filter(([, v]) => v !== undefined)
    );

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const q = enqueueSetUpdate({ id: setId, sessionId, patch: cleanPatch });
      set({ pendingQueueCount: q.length, syncState: 'offline' });
      return;
    }

    set({ syncState: 'saving' });
    const { data, error } = await supabase
      .from('workout_sets')
      .update(cleanPatch)
      .eq('id', setId)
      .select('id, workout_exercise_id')
      .maybeSingle();

    if (error) {
      const isPermissionError =
        (error as { code?: string }).code === '42501' ||
        /permission|policy|not authorized/i.test(error.message ?? '');
      if (isPermissionError) {
        set({ syncState: 'error', error: 'You do not have permission to edit this session' });
        get().fetchSessionById(sessionId, { silent: true }).catch(() => {});
        return;
      }
      const q = enqueueSetUpdate({ id: setId, sessionId, patch: cleanPatch });
      set({
        pendingQueueCount: q.length,
        syncState: typeof navigator !== 'undefined' && navigator.onLine ? 'error' : 'offline',
      });
    } else if (!data) {
      // RLS filtered out the UPDATE (0 rows affected) -> revert local state from server
      set({ syncState: 'error', error: 'You do not have permission to edit this session' });
      get().fetchSessionById(sessionId, { silent: true }).catch(() => {});
    } else {
      set({ syncState: 'saved' });
      emitBroadcast(`live-session-bc:${sessionId}`, 'set_updated', {
        id: setId,
        workout_exercise_id: (data as { workout_exercise_id?: string }).workout_exercise_id,
        ...cleanPatch,
      });
    }
  },

  addWorkoutSet: async (sessionId, exercise) => {
    const existing = exercise.workout_sets ?? [];
    const last = existing[existing.length - 1];
    const nextNum = existing.length + 1;

    const { data, error } = await supabase
      .from('workout_sets')
      .insert({
        workout_exercise_id: exercise.id,
        session_id: sessionId,
        set_number: nextNum,
        set_type: 'working',
        prescribed_reps: last?.prescribed_reps ?? null,
        prescribed_weight_kg: last?.prescribed_weight_kg ?? exercise.prescribed_weight_kg,
        prescribed_duration_sec:
          last?.prescribed_duration_sec ?? exercise.prescribed_duration_sec,
        prescribed_distance_m: last?.prescribed_distance_m ?? exercise.prescribed_distance_m,
        actual_weight_kg: last?.actual_weight_kg ?? null,
        actual_reps: last?.actual_reps ?? null,
      })
      .select()
      .single();

    if (error || !data) {
      throw error ?? new Error('Could not add set');
    }

    const created = data as WorkoutSet;
    set((state) => {
      const session = state.byId[sessionId];
      if (!session?.workout_exercises) return state;
      return {
        byId: {
          ...state.byId,
          [sessionId]: {
            ...session,
            workout_exercises: session.workout_exercises.map((item) =>
              item.id === exercise.id
                ? { ...item, workout_sets: [...(item.workout_sets ?? []), created] }
                : item
            ),
          },
        },
      };
    });
    emitBroadcast(`live-session-bc:${sessionId}`, 'set_added', created as unknown as Record<string, unknown>);
    return created;
  },

  toggleSkipWorkoutExercise: async (sessionId, exerciseId, isSkipped) => {
    set((state) => {
      const session = state.byId[sessionId];
      if (!session?.workout_exercises) return state;
      return {
        byId: {
          ...state.byId,
          [sessionId]: {
            ...session,
            workout_exercises: session.workout_exercises.map((item) =>
              item.id === exerciseId ? { ...item, is_skipped: isSkipped } : item
            ),
          },
        },
      };
    });

    const { data, error } = await supabase
      .from('workout_exercises')
      .update({ is_skipped: isSkipped })
      .eq('id', exerciseId)
      .select('id')
      .maybeSingle();
    if (error || !data) {
      get().fetchSessionById(sessionId, { silent: true }).catch(() => {});
      throw error ?? new Error('You do not have permission to update this exercise');
    }
    emitBroadcast(`live-session-bc:${sessionId}`, 'exercise_updated', {
      id: exerciseId,
      is_skipped: isSkipped,
    });
  },

  syncOfflineQueue: async () => {
    if (loadOfflineQueue().length === 0) {
      set({ pendingQueueCount: 0, syncState: 'saved' });
      return { synced: 0, remaining: 0 };
    }
    set({ syncState: 'retrying' });
    const res = await flushOfflineQueue();
    set({
      pendingQueueCount: res.remaining,
      syncState:
        res.remaining === 0
          ? 'saved'
          : typeof navigator !== 'undefined' && navigator.onLine
            ? 'error'
            : 'offline',
    });
    return res;
  },

  setSyncState: (syncState) => set({ syncState }),

  completeWorkoutSession: async (sessionId, clientNotes) => {
    set({ saving: true, error: null });
    try {
      if (loadOfflineQueue().length > 0) {
        const res = await flushOfflineQueue();
        set({ pendingQueueCount: res.remaining });
        if (res.remaining > 0) {
          set({ saving: false });
          throw new Error('You are offline with unsynced sets. Reconnect before finishing.');
        }
      }

      const { data, error } = await supabase.rpc('complete_workout_session', {
        p_session_id: sessionId,
        p_client_notes: clientNotes.trim(),
      });
      if (error) throw error;

      const summary = data as CompletionSummary;
      triggerTransactionalEmailDispatch();

      const completedAtIso = new Date().toISOString();
      const targetClientId = get().byId[sessionId]?.client_id;
      emitBroadcast(`live-session-bc:${sessionId}`, 'session_updated', {
        id: sessionId,
        status: 'completed',
        completed_at: completedAtIso,
        rest_timer_ends_at: null,
        duration_seconds: summary.duration_seconds,
        total_volume_kg: summary.total_volume_kg,
        total_working_sets: summary.total_working_sets,
        total_reps: summary.total_reps,
        client_notes: clientNotes.trim(),
      });
      if (targetClientId) {
        emitBroadcast(`live-client-bc:${targetClientId}`, 'session_changed', {
          session_id: sessionId,
          status: 'completed',
        });
      }

      set((state) => {
        const existing = state.byId[sessionId];
        return {
          byId: existing
            ? {
                ...state.byId,
                [sessionId]: {
                  ...existing,
                  status: 'completed',
                  completed_at: completedAtIso,
                  rest_timer_ends_at: null,
                  duration_seconds: summary.duration_seconds,
                  total_volume_kg: summary.total_volume_kg,
                  total_working_sets: summary.total_working_sets,
                  total_reps: summary.total_reps,
                  client_notes: clientNotes.trim(),
                },
              }
            : state.byId,
          saving: false,
        };
      });

      return summary;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to complete workout');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  setWorkoutSessionMode: async (sessionId, sessionMode) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase.rpc('set_workout_session_mode', {
        p_session_id: sessionId,
        p_session_mode: sessionMode,
      });
      if (error) throw error;
      const updated = data as WorkoutSession;
      emitBroadcast(`live-session-bc:${updated.id}`, 'session_updated', {
        id: updated.id,
        session_mode: updated.session_mode,
      });
      emitBroadcast(`live-client-bc:${updated.client_id}`, 'session_changed', {
        session_id: updated.id,
        session_mode: updated.session_mode,
      });
      set((state) => ({
        byId: {
          ...state.byId,
          [updated.id]: mergeSession(state.byId[updated.id], updated),
        },
        saving: false,
      }));
      return updated;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to update session mode');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  deleteUnfinishedSession: async (sessionId) => {
    set({ saving: true, error: null });
    try {
      const existing = get().byId[sessionId];
      const { error } = await supabase.rpc('delete_unfinished_workout_session', {
        p_session_id: sessionId,
      });
      if (error) throw error;

      const remainingQueue = removeSessionFromOfflineQueue(sessionId);

      emitBroadcast(`live-session-bc:${sessionId}`, 'session_deleted', {
        id: sessionId,
      });
      if (existing?.client_id) {
        emitBroadcast(`live-client-bc:${existing.client_id}`, 'session_changed', {
          session_id: sessionId,
          deleted: true,
        });
      }

      set((state) => {
        const nextById = { ...state.byId };
        delete nextById[sessionId];

        const nextIdsByQueryKey: Record<string, string[]> = {};
        for (const [qk, ids] of Object.entries(state.idsByQueryKey)) {
          nextIdsByQueryKey[qk] = ids.filter((id) => id !== sessionId);
        }

        return {
          byId: nextById,
          idsByQueryKey: nextIdsByQueryKey,
          pendingQueueCount: remainingQueue.length,
          saving: false,
        };
      });
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to delete workout session');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  applyRealtimeSessionUpdate: (sessionRow) => {
    const normalized = normalizeSessionNumericFields(sessionRow);
    set((state) => {
      const existing = state.byId[normalized.id];
      if (!existing) return state;
      return {
        byId: {
          ...state.byId,
          [normalized.id]: {
            ...existing,
            ...normalized,
          },
        },
      };
    });
  },

  applyRealtimeSessionDelete: (sessionId) => {
    set((state) => {
      const nextById = { ...state.byId };
      delete nextById[sessionId];
      const nextIdsByQueryKey: Record<string, string[]> = {};
      for (const [qk, ids] of Object.entries(state.idsByQueryKey)) {
        nextIdsByQueryKey[qk] = ids.filter((id) => id !== sessionId);
      }
      return {
        byId: nextById,
        idsByQueryKey: nextIdsByQueryKey,
      };
    });
  },

  applyRealtimeExerciseChange: (sessionId, eventType, record) => {
    set((state) => {
      const session = state.byId[sessionId];
      if (!session || !record.id) return state;
      const currentExercises = session.workout_exercises ?? [];
      let nextExercises: WorkoutExercise[];

      if (eventType === 'DELETE') {
        nextExercises = currentExercises.filter((ex) => ex.id !== record.id);
      } else {
        const exists = currentExercises.some((ex) => ex.id === record.id);
        if (exists) {
          nextExercises = currentExercises.map((ex) =>
            ex.id === record.id ? { ...ex, ...record } : ex
          );
        } else {
          nextExercises = [
            ...currentExercises,
            { ...(record as WorkoutExercise), workout_sets: [] },
          ];
        }
      }

      return {
        byId: {
          ...state.byId,
          [sessionId]: {
            ...session,
            workout_exercises: sortExercisesAndSets(nextExercises),
          },
        },
      };
    });
  },

  applyRealtimeSetChange: (sessionId, eventType, record) => {
    const normalized = normalizeSetNumericFields(record);
    set((state) => {
      const session = state.byId[sessionId];
      if (!session?.workout_exercises || !normalized.id) return state;

      const nextExercises = session.workout_exercises.map((ex) => {
        const sets = ex.workout_sets ?? [];
        if (eventType === 'DELETE') {
          if (!sets.some((s) => s.id === normalized.id)) return ex;
          return {
            ...ex,
            workout_sets: sets.filter((s) => s.id !== normalized.id),
          };
        }

        if (normalized.workout_exercise_id && ex.id !== normalized.workout_exercise_id) {
          return ex;
        }

        const hasSet = sets.some((s) => s.id === normalized.id);
        if (hasSet) {
          return {
            ...ex,
            workout_sets: sets
              .map((s) => (s.id === normalized.id ? { ...s, ...normalized } : s))
              .sort((a, b) => a.set_number - b.set_number),
          };
        }

        if (normalized.workout_exercise_id === ex.id) {
          return {
            ...ex,
            workout_sets: [...sets, normalized as WorkoutSet].sort(
              (a, b) => a.set_number - b.set_number
            ),
          };
        }
        return ex;
      });

      return {
        byId: {
          ...state.byId,
          [sessionId]: {
            ...session,
            workout_exercises: nextExercises,
          },
        },
      };
    });
  },

  subscribeToSession: (sessionId, onStatusChange, onSessionDeleted) => {
    if (typeof supabase.channel !== 'function') {
      return () => {};
    }

    onStatusChange?.('connecting');
    const seq = ++realtimeChannelSeq;
    let pgLive = false;
    let bcLive = false;
    const reportStatus = () => {
      if (pgLive || bcLive) {
        onStatusChange?.('live');
      }
    };

    // 1. Postgres Changes subscription (unique channel name avoids StrictMode removeChannel race)
    const pgChannel = supabase
      .channel(`workout-session-pg:${sessionId}:${seq}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'workout_sessions',
          filter: `id=eq.${sessionId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            get().applyRealtimeSessionDelete(sessionId);
            onSessionDeleted?.();
            return;
          }
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const next = payload.new as Partial<WorkoutSession> & { id?: string };
            if (next.id) {
              get().applyRealtimeSessionUpdate(next as Partial<WorkoutSession> & { id: string });
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'workout_exercises',
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const eventType = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE';
          const record = (eventType === 'DELETE' ? payload.old : payload.new) as Partial<WorkoutExercise> & {
            id?: string;
          };
          get().applyRealtimeExerciseChange(sessionId, eventType, record);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'workout_sets',
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const eventType = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE';
          const record = (eventType === 'DELETE' ? payload.old : payload.new) as Partial<WorkoutSet> & {
            id?: string;
            workout_exercise_id?: string;
          };
          get().applyRealtimeSetChange(sessionId, eventType, record);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          pgLive = true;
          reportStatus();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          pgLive = false;
          if (!bcLive) onStatusChange?.('disconnected');
        }
      });

    // 2. Low-latency Realtime Broadcast channel (StrictMode-safe via ref-counted registry)
    const releaseBc = subscribeBroadcastListener(
      `live-session-bc:${sessionId}`,
      (event, payload) => {
        if (!payload || typeof payload !== 'object') return;
        if (event === 'set_updated') {
          get().applyRealtimeSetChange(
            sessionId,
            'UPDATE',
            payload as Partial<WorkoutSet> & { id?: string; workout_exercise_id?: string }
          );
        } else if (event === 'set_added') {
          get().applyRealtimeSetChange(
            sessionId,
            'INSERT',
            payload as Partial<WorkoutSet> & { id?: string; workout_exercise_id?: string }
          );
        } else if (event === 'exercise_updated') {
          get().applyRealtimeExerciseChange(
            sessionId,
            'UPDATE',
            payload as Partial<WorkoutExercise> & { id?: string }
          );
        } else if (event === 'session_deleted') {
          get().applyRealtimeSessionDelete(sessionId);
          onSessionDeleted?.();
        } else if (event === 'rest_timer_updated') {
          if ('rest_timer_ends_at' in payload) {
            const rawEndsAt = (payload as { rest_timer_ends_at?: unknown }).rest_timer_ends_at;
            lastRestTimerBroadcastAt.set(sessionId, Date.now());
            get().applyRealtimeSessionUpdate({
              id: sessionId,
              rest_timer_ends_at: typeof rawEndsAt === 'string' ? rawEndsAt : null,
            });
          }
        } else if (event === 'session_updated') {
          if ('id' in payload) {
            get().applyRealtimeSessionUpdate(
              payload as Partial<WorkoutSession> & { id: string }
            );
          }
          get().fetchSessionById(sessionId, { silent: true }).catch(() => {});
        }
      },
      (bcStatus) => {
        bcLive = bcStatus === 'live';
        if (bcLive) {
          reportStatus();
        } else if (!pgLive) {
          onStatusChange?.('disconnected');
        }
      }
    );

    return () => {
      releaseBc();
      if (typeof supabase.removeChannel === 'function') {
        supabase.removeChannel(pgChannel);
      }
    };
  },

  subscribeToClientSessions: (clientId, queryKey) => {
    if (typeof supabase.channel !== 'function') {
      return () => {};
    }

    const seq = ++realtimeChannelSeq;
    const refreshClientList = () => {
      if (!queryKey) return;
      get()
        .fetchByClient(clientId, {
          queryKey,
          includeTrainer: true,
          includeExercisesAndSets: queryKey.startsWith('client-home:'),
          includePrSets: queryKey.startsWith('client-history:'),
          silent: true,
          limit: 40,
        })
        .catch(() => {});
    };

    const pgChannel = supabase
      .channel(`client-sessions-pg:${clientId}:${seq}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'workout_sessions',
          filter: `client_id=eq.${clientId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string };
            if (oldRow?.id) {
              get().applyRealtimeSessionDelete(oldRow.id);
            }
            refreshClientList();
            return;
          }
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = normalizeSessionNumericFields(
              payload.new as WorkoutSessionWithPrSets
            );
            if (!row?.id) return;
            set((state) => {
              const nextById = {
                ...state.byId,
                [row.id]: mergeSession(state.byId[row.id], row),
              };
              if (!queryKey) {
                return { byId: nextById };
              }
              const existingIds = state.idsByQueryKey[queryKey] ?? [];
              const nextIds = existingIds.includes(row.id)
                ? existingIds
                : [row.id, ...existingIds];
              return {
                byId: nextById,
                idsByQueryKey: {
                  ...state.idsByQueryKey,
                  [queryKey]: nextIds,
                },
              };
            });
            refreshClientList();
          }
        }
      )
      .subscribe();

    const releaseBc = subscribeBroadcastListener(
      `live-client-bc:${clientId}`,
      (event) => {
        if (event === 'session_changed') {
          refreshClientList();
        }
      }
    );

    return () => {
      releaseBc();
      if (typeof supabase.removeChannel === 'function') {
        supabase.removeChannel(pgChannel);
      }
    };
  },

  appendFeedbackToSession: (sessionId, feedback) => {
    set((state) => {
      const existing = state.byId[sessionId];
      if (!existing) return state;
      const prevFeedback = existing.workout_feedback ?? [];
      if (prevFeedback.some((f) => f.id === feedback.id)) return state;
      return {
        byId: {
          ...state.byId,
          [sessionId]: {
            ...existing,
            workout_feedback: [...prevFeedback, feedback],
          },
        },
      };
    });
  },

  reset: () => {
    lastRestTimerBroadcastAt.clear();
    set(getInitialState());
  },
}));
