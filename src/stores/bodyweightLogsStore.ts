import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type { BodyweightLog } from '@/types/database';
import { indexById, toErrorMessage } from '@/stores/helpers';

interface BodyweightLogsStoreState {
  byId: Record<string, BodyweightLog>;
  idsByClientQuery: Record<string, string[]>;
  loading: boolean;
  saving: boolean;
  error: string | null;

  fetchByClient: (clientId: string, opts?: { sinceIso?: string; queryKey?: string }) => Promise<BodyweightLog[]>;
  logBodyweight: (input: {
    client_id: string;
    weight_kg: number;
    notes?: string;
    logged_at?: string;
  }) => Promise<BodyweightLog>;
  reset: () => void;
}

const initialState = {
  byId: {} as Record<string, BodyweightLog>,
  idsByClientQuery: {} as Record<string, string[]>,
  loading: false,
  saving: false,
  error: null as string | null,
};

export const useBodyweightLogsStore = create<BodyweightLogsStoreState>((set) => ({
  ...initialState,

  fetchByClient: async (clientId, opts) => {
    const key = opts?.queryKey ?? `${clientId}:${opts?.sinceIso ?? 'all'}`;
    set({ loading: true, error: null });
    try {
      let query = supabase
        .from('bodyweight_logs')
        .select('*')
        .eq('client_id', clientId);

      if (opts?.sinceIso) {
        query = query.gte('logged_at', opts.sinceIso);
      }

      const { data, error } = await query.order('logged_at', { ascending: true });
      if (error) throw error;

      const rows = (data ?? []) as BodyweightLog[];
      set((state) => ({
        byId: indexById(rows, state.byId),
        idsByClientQuery: {
          ...state.idsByClientQuery,
          [key]: rows.map((r) => r.id),
        },
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load bodyweight logs');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  logBodyweight: async (input) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase
        .from('bodyweight_logs')
        .insert({
          client_id: input.client_id,
          weight_kg: input.weight_kg,
          notes: input.notes ?? '',
          ...(input.logged_at ? { logged_at: input.logged_at } : {}),
        })
        .select('*')
        .single();

      if (error) throw error;
      const created = data as BodyweightLog;

      set((state) => {
        const nextQueries: Record<string, string[]> = { ...state.idsByClientQuery };
        for (const [k, ids] of Object.entries(nextQueries)) {
          if (k.startsWith(`${input.client_id}:`)) {
            nextQueries[k] = [...ids, created.id];
          }
        }
        return {
          byId: { ...state.byId, [created.id]: created },
          idsByClientQuery: nextQueries,
          saving: false,
        };
      });
      return created;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to log bodyweight');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  reset: () => set({ ...initialState }),
}));
