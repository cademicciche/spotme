import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type { Profile, RelationshipStatus, TrainerClient } from '@/types/database';
import { indexById, toErrorMessage } from '@/stores/helpers';

function mergeTrainerClient(prev: TrainerClient | undefined, next: TrainerClient): TrainerClient {
  if (!prev) return next;
  return {
    ...prev,
    ...next,
    client: next.client ?? prev.client,
    trainer: next.trainer ?? prev.trainer,
  };
}

interface TrainerClientsStoreState {
  byId: Record<string, TrainerClient>;
  idsByTrainerId: Record<string, string[]>;
  idsByClientId: Record<string, string[]>;
  activeCountByTrainerId: Record<string, number>;
  loading: boolean;
  detailLoading: boolean;
  saving: boolean;
  error: string | null;

  fetchByTrainer: (trainerId: string) => Promise<TrainerClient[]>;
  fetchActiveCountByTrainer: (trainerId: string) => Promise<number>;
  fetchRelationship: (
    trainerId: string,
    clientId: string
  ) => Promise<(TrainerClient & { client: Profile }) | null>;
  fetchByClient: (clientId: string) => Promise<TrainerClient[]>;
  updateRelationshipStatus: (
    trainerId: string,
    clientId: string,
    status: RelationshipStatus
  ) => Promise<void>;
  reset: () => void;
}

const initialState = {
  byId: {} as Record<string, TrainerClient>,
  idsByTrainerId: {} as Record<string, string[]>,
  idsByClientId: {} as Record<string, string[]>,
  activeCountByTrainerId: {} as Record<string, number>,
  loading: false,
  detailLoading: false,
  saving: false,
  error: null as string | null,
};

export const useTrainerClientsStore = create<TrainerClientsStoreState>((set) => ({
  ...initialState,

  fetchByTrainer: async (trainerId) => {
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('trainer_clients')
        .select('*, client:profiles!trainer_clients_client_id_fkey(*)')
        .eq('trainer_id', trainerId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      const rows = (data ?? []) as TrainerClient[];
      const activeCount = rows.filter((r) => r.status === 'active').length;

      set((state) => ({
        byId: indexById(rows, state.byId, mergeTrainerClient),
        idsByTrainerId: {
          ...state.idsByTrainerId,
          [trainerId]: rows.map((r) => r.id),
        },
        activeCountByTrainerId: {
          ...state.activeCountByTrainerId,
          [trainerId]: activeCount,
        },
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load clients');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  fetchActiveCountByTrainer: async (trainerId) => {
    try {
      const { count, error } = await supabase
        .from('trainer_clients')
        .select('id', { count: 'exact', head: true })
        .eq('trainer_id', trainerId)
        .eq('status', 'active');

      if (error) throw error;
      const total = count ?? 0;
      set((state) => ({
        activeCountByTrainerId: {
          ...state.activeCountByTrainerId,
          [trainerId]: total,
        },
      }));
      return total;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to count active clients');
      set({ error: msg });
      throw err;
    }
  },

  fetchRelationship: async (trainerId, clientId) => {
    set({ detailLoading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('trainer_clients')
        .select('*, client:profiles!trainer_clients_client_id_fkey(*)')
        .eq('trainer_id', trainerId)
        .eq('client_id', clientId)
        .maybeSingle();

      if (error) throw error;
      const rel = (data as (TrainerClient & { client: Profile }) | null) ?? null;

      set((state) => {
        if (!rel) return { detailLoading: false };
        const existingTrainerIds = state.idsByTrainerId[trainerId] ?? [];
        const nextTrainerIds = existingTrainerIds.includes(rel.id)
          ? existingTrainerIds
          : [rel.id, ...existingTrainerIds];
        return {
          byId: {
            ...state.byId,
            [rel.id]: mergeTrainerClient(state.byId[rel.id], rel),
          },
          idsByTrainerId: {
            ...state.idsByTrainerId,
            [trainerId]: nextTrainerIds,
          },
          detailLoading: false,
        };
      });
      return rel;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load client details');
      set({ detailLoading: false, error: msg });
      throw err;
    }
  },

  fetchByClient: async (clientId) => {
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('trainer_clients')
        .select('*, trainer:profiles!trainer_clients_trainer_id_fkey(*)')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      const rows = (data ?? []) as TrainerClient[];
      set((state) => ({
        byId: indexById(rows, state.byId, mergeTrainerClient),
        idsByClientId: {
          ...state.idsByClientId,
          [clientId]: rows.map((r) => r.id),
        },
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load linked trainers');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  updateRelationshipStatus: async (trainerId, clientId, status) => {
    set({ saving: true, error: null });
    const endedAt = status === 'ended' ? new Date().toISOString() : null;
    try {
      const { error } = await supabase
        .from('trainer_clients')
        .update({
          status,
          ended_at: endedAt,
        })
        .eq('trainer_id', trainerId)
        .eq('client_id', clientId);

      if (error) throw error;

      set((state) => {
        const nextById = { ...state.byId };
        for (const [id, row] of Object.entries(nextById)) {
          if (row.trainer_id === trainerId && row.client_id === clientId) {
            nextById[id] = { ...row, status, ended_at: endedAt };
          }
        }
        const trainerIds = state.idsByTrainerId[trainerId];
        const activeCount = trainerIds
          ? trainerIds.filter((id) => nextById[id]?.status === 'active').length
          : state.activeCountByTrainerId[trainerId] ?? 0;

        return {
          byId: nextById,
          activeCountByTrainerId: {
            ...state.activeCountByTrainerId,
            [trainerId]: activeCount,
          },
          saving: false,
        };
      });
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to update relationship status');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  reset: () => set({ ...initialState }),
}));
