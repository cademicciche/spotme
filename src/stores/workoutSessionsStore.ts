import { create } from 'zustand';
import {
  enqueueSetUpdate,
  flushOfflineQueue,
  loadOfflineQueue,
  type SyncState,
} from '@/lib/offlineQueue';
import { supabase } from '@/lib/supabase';
import { formatDuration, formatWeight } from '@/lib/units';
import type {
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
    workout_exercises: next.workout_exercises
      ? sortExercisesAndSets(next.workout_exercises)
      : prev.workout_exercises,
    workout_feedback: next.workout_feedback ?? prev.workout_feedback,
    workout_sets: next.workout_sets ?? prev.workout_sets,
  };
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
      orderBy?: 'created_at' | 'completed_at';
      ascending?: boolean;
      limit?: number;
    }
  ) => Promise<WorkoutSessionWithPrSets[]>;
  fetchSessionById: (
    sessionId: string,
    opts?: { includeFeedback?: boolean; applyOfflineOverlay?: boolean }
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
  }) => Promise<string>;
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

export const useWorkoutSessionsStore = create<WorkoutSessionsStoreState>((set) => ({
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
          'id, client_id, trainer_id, title, scheduled_date, status, client:profiles!workout_sessions_client_id_fkey(id, full_name)'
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
    set({ loading: true, error: null });
    try {
      let selectClause = '*';
      if (opts.includeExercisesAndSets && opts.includeFeedback) {
        selectClause =
          '*, workout_exercises(*, workout_sets(*)), workout_feedback(*, trainer:profiles!workout_feedback_trainer_id_fkey(id, full_name, avatar_url))';
      } else if (opts.includeExercisesAndSets) {
        selectClause = '*, workout_exercises(*, workout_sets(*))';
      } else if (opts.includePrSets) {
        selectClause = '*, workout_sets(id, is_pr)';
      }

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
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load workout sessions');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  fetchSessionById: async (sessionId, opts = {}) => {
    set({ detailLoading: true, error: null });
    try {
      const selectClause = opts.includeFeedback
        ? '*, workout_exercises(*, workout_sets(*)), workout_feedback(*, trainer:profiles!workout_feedback_trainer_id_fkey(id, full_name))'
        : '*, workout_exercises(*, workout_sets(*))';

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

      set((state) => ({
        byId: { ...state.byId, [session.id]: mergeSession(state.byId[session.id], session) },
        pendingQueueCount: typeof window !== 'undefined' ? loadOfflineQueue().length : 0,
        detailLoading: false,
      }));
      return session;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load workout session');
      set({ detailLoading: false, error: msg });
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

  startWorkoutSession: async ({ plan_assignment_id, plan_day_id, scheduled_date }) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase.rpc('start_workout_session', {
        p_plan_assignment_id: plan_assignment_id,
        p_plan_day_id: plan_day_id,
        p_scheduled_date: scheduled_date,
      });
      if (error) throw error;
      set({ saving: false });
      return data as string;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to start workout session');
      set({ saving: false, error: msg });
      throw err;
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
    const { error } = await supabase.from('workout_sets').update(cleanPatch).eq('id', setId);
    if (error) {
      const q = enqueueSetUpdate({ id: setId, sessionId, patch: cleanPatch });
      set({
        pendingQueueCount: q.length,
        syncState: typeof navigator !== 'undefined' && navigator.onLine ? 'error' : 'offline',
      });
    } else {
      set({ syncState: 'saved' });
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

    const { error } = await supabase
      .from('workout_exercises')
      .update({ is_skipped: isSkipped })
      .eq('id', exerciseId);
    if (error) throw error;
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

      set((state) => {
        const existing = state.byId[sessionId];
        return {
          byId: existing
            ? {
                ...state.byId,
                [sessionId]: {
                  ...existing,
                  status: 'completed',
                  completed_at: new Date().toISOString(),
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

  reset: () => set(getInitialState()),
}));
