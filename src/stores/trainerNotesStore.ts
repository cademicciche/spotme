import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type { TrainerNote } from '@/types/database';
import { indexById, toErrorMessage } from '@/stores/helpers';

interface TrainerNotesStoreState {
  byId: Record<string, TrainerNote>;
  idsByPairKey: Record<string, string[]>;
  loading: boolean;
  saving: boolean;
  error: string | null;

  fetchByTrainerAndClient: (trainerId: string, clientId: string) => Promise<TrainerNote[]>;
  createNote: (input: {
    trainer_id: string;
    client_id: string;
    content: string;
    workout_session_id?: string | null;
    appointment_id?: string | null;
  }) => Promise<TrainerNote>;
  deleteNote: (noteId: string) => Promise<void>;
  reset: () => void;
}

const initialState = {
  byId: {} as Record<string, TrainerNote>,
  idsByPairKey: {} as Record<string, string[]>,
  loading: false,
  saving: false,
  error: null as string | null,
};

export function trainerNotePairKey(trainerId: string, clientId: string): string {
  return `${trainerId}:${clientId}`;
}

export const useTrainerNotesStore = create<TrainerNotesStoreState>((set) => ({
  ...initialState,

  fetchByTrainerAndClient: async (trainerId, clientId) => {
    const key = trainerNotePairKey(trainerId, clientId);
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('trainer_notes')
        .select('*')
        .eq('trainer_id', trainerId)
        .eq('client_id', clientId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      const rows = (data ?? []) as TrainerNote[];
      set((state) => ({
        byId: indexById(rows, state.byId),
        idsByPairKey: {
          ...state.idsByPairKey,
          [key]: rows.map((r) => r.id),
        },
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load private trainer notes');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  createNote: async (input) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase
        .from('trainer_notes')
        .insert({
          trainer_id: input.trainer_id,
          client_id: input.client_id,
          content: input.content.trim(),
          ...(input.workout_session_id !== undefined
            ? { workout_session_id: input.workout_session_id }
            : {}),
          ...(input.appointment_id !== undefined
            ? { appointment_id: input.appointment_id }
            : {}),
        })
        .select('*')
        .single();

      if (error) throw error;
      const created = data as TrainerNote;
      const key = trainerNotePairKey(input.trainer_id, input.client_id);

      set((state) => ({
        byId: { ...state.byId, [created.id]: created },
        idsByPairKey: {
          ...state.idsByPairKey,
          [key]: [created.id, ...(state.idsByPairKey[key] ?? [])],
        },
        saving: false,
      }));
      return created;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to save private note');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  deleteNote: async (noteId) => {
    set({ saving: true, error: null });
    try {
      const { error } = await supabase.from('trainer_notes').delete().eq('id', noteId);
      if (error) throw error;

      set((state) => {
        const nextById = { ...state.byId };
        delete nextById[noteId];
        const nextPairs: Record<string, string[]> = {};
        for (const [k, ids] of Object.entries(state.idsByPairKey)) {
          nextPairs[k] = ids.filter((id) => id !== noteId);
        }
        return {
          byId: nextById,
          idsByPairKey: nextPairs,
          saving: false,
        };
      });
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to delete private note');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  reset: () => set({ ...initialState }),
}));
