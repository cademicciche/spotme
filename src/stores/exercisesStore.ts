import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type { Exercise } from '@/types/database';
import { indexById, toErrorMessage } from '@/stores/helpers';

export type ExerciseMutationPayload = Pick<
  Exercise,
  | 'owner_trainer_id'
  | 'name'
  | 'instructions'
  | 'equipment'
  | 'exercise_type'
  | 'difficulty'
  | 'measurement_type'
  | 'primary_muscles'
  | 'secondary_muscles'
  | 'demo_media_url'
>;

interface ExercisesStoreState {
  items: Exercise[];
  byId: Record<string, Exercise>;
  loading: boolean;
  saving: boolean;
  error: string | null;

  fetchExercises: () => Promise<Exercise[]>;
  saveExercise: (payload: ExerciseMutationPayload, id?: string) => Promise<Exercise>;
  archiveExercise: (id: string) => Promise<void>;
  reset: () => void;
}

const initialState = {
  items: [] as Exercise[],
  byId: {} as Record<string, Exercise>,
  loading: false,
  saving: false,
  error: null as string | null,
};

function sortByName(rows: Exercise[]): Exercise[] {
  return [...rows].sort((a, b) => a.name.localeCompare(b.name));
}

export const useExercisesStore = create<ExercisesStoreState>((set) => ({
  ...initialState,

  fetchExercises: async () => {
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('exercises')
        .select('*')
        .eq('is_archived', false)
        .order('name', { ascending: true });

      if (error) throw error;
      const rows = (data ?? []) as Exercise[];
      set({
        items: rows,
        byId: indexById(rows),
        loading: false,
      });
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load exercise library');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  saveExercise: async (payload, id) => {
    set({ saving: true, error: null });
    try {
      let saved: Exercise;
      if (id) {
        const { data, error } = await supabase
          .from('exercises')
          .update(payload)
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        saved = data as Exercise;
      } else {
        const { data, error } = await supabase
          .from('exercises')
          .insert(payload)
          .select('*')
          .single();
        if (error) throw error;
        saved = data as Exercise;
      }

      set((state) => {
        const nextById = { ...state.byId, [saved.id]: saved };
        const exists = state.items.some((e) => e.id === saved.id);
        const nextItems = exists
          ? state.items.map((e) => (e.id === saved.id ? saved : e))
          : [...state.items, saved];
        return {
          items: sortByName(nextItems),
          byId: nextById,
          saving: false,
        };
      });
      return saved;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to save exercise');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  archiveExercise: async (id) => {
    set({ saving: true, error: null });
    try {
      const { error } = await supabase
        .from('exercises')
        .update({ is_archived: true })
        .eq('id', id);
      if (error) throw error;

      set((state) => {
        const nextById = { ...state.byId };
        delete nextById[id];
        return {
          items: state.items.filter((e) => e.id !== id),
          byId: nextById,
          saving: false,
        };
      });
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to archive exercise');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  reset: () => set({ ...initialState }),
}));
