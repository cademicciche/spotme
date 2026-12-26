import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type { WorkoutFeedback } from '@/types/database';
import {
  indexById,
  toErrorMessage,
  triggerTransactionalEmailDispatch,
} from '@/stores/helpers';
import { useWorkoutSessionsStore } from '@/stores/workoutSessionsStore';

interface WorkoutFeedbackStoreState {
  byId: Record<string, WorkoutFeedback>;
  idsByClientId: Record<string, string[]>;
  loading: boolean;
  saving: boolean;
  error: string | null;

  fetchByClient: (clientId: string, limit?: number) => Promise<WorkoutFeedback[]>;
  addFeedback: (input: {
    workout_session_id: string;
    trainer_id: string;
    client_id: string;
    comment: string;
    rating?: number | null;
  }) => Promise<WorkoutFeedback>;
  reset: () => void;
}

const initialState = {
  byId: {} as Record<string, WorkoutFeedback>,
  idsByClientId: {} as Record<string, string[]>,
  loading: false,
  saving: false,
  error: null as string | null,
};

export const useWorkoutFeedbackStore = create<WorkoutFeedbackStoreState>((set) => ({
  ...initialState,

  fetchByClient: async (clientId, limit = 10) => {
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('workout_feedback')
        .select('*, trainer:profiles!workout_feedback_trainer_id_fkey(id, full_name, avatar_url)')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) throw error;
      const rows = (data ?? []) as WorkoutFeedback[];
      set((state) => ({
        byId: indexById(rows, state.byId),
        idsByClientId: {
          ...state.idsByClientId,
          [clientId]: rows.map((r) => r.id),
        },
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load workout feedback');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  addFeedback: async (input) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase
        .from('workout_feedback')
        .insert({
          workout_session_id: input.workout_session_id,
          trainer_id: input.trainer_id,
          client_id: input.client_id,
          comment: input.comment.trim(),
          ...(input.rating !== undefined ? { rating: input.rating } : {}),
        })
        .select('*, trainer:profiles!workout_feedback_trainer_id_fkey(id, full_name, avatar_url)')
        .single();

      if (error) throw error;
      const created = data as WorkoutFeedback;
      triggerTransactionalEmailDispatch();

      set((state) => {
        const existingClientIds = state.idsByClientId[input.client_id] ?? [];
        return {
          byId: { ...state.byId, [created.id]: created },
          idsByClientId: {
            ...state.idsByClientId,
            [input.client_id]: [created.id, ...existingClientIds],
          },
          saving: false,
        };
      });

      useWorkoutSessionsStore
        .getState()
        .appendFeedbackToSession(input.workout_session_id, created);

      return created;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to post feedback');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  reset: () => set({ ...initialState }),
}));
