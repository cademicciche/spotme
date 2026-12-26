import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type { ClientInvitation, InvitationPreview } from '@/types/database';
import {
  indexById,
  toErrorMessage,
  triggerTransactionalEmailDispatch,
} from '@/stores/helpers';

export interface CreateInvitationResult {
  invitation_id: string;
  raw_token: string;
  expires_at: string;
}

export interface AcceptInvitationResult {
  trainer_id: string;
  client_id: string;
  assignment_id: string | null;
}

interface ClientInvitationsStoreState {
  byId: Record<string, ClientInvitation>;
  idsByTrainerId: Record<string, string[]>;
  pendingCountByTrainerId: Record<string, number>;
  previewByToken: Record<string, InvitationPreview | null | undefined>;
  loading: boolean;
  previewLoading: boolean;
  saving: boolean;
  error: string | null;

  fetchByTrainer: (trainerId: string) => Promise<ClientInvitation[]>;
  fetchPendingCountByTrainer: (trainerId: string) => Promise<number>;
  createInvitation: (params: {
    trainerId?: string;
    invitee_name: string;
    invitee_email: string;
    initial_plan_id?: string | null;
    expires_in_hours?: number;
  }) => Promise<CreateInvitationResult>;
  resendInvitation: (
    invitationId: string,
    trainerId?: string,
    expiresInHours?: number
  ) => Promise<CreateInvitationResult>;
  revokeInvitation: (invitationId: string, trainerId?: string) => Promise<void>;
  previewInvitation: (rawToken: string) => Promise<InvitationPreview | null>;
  acceptInvitation: (rawToken: string) => Promise<AcceptInvitationResult>;
  reset: () => void;
}

const initialState = {
  byId: {} as Record<string, ClientInvitation>,
  idsByTrainerId: {} as Record<string, string[]>,
  pendingCountByTrainerId: {} as Record<string, number>,
  previewByToken: {} as Record<string, InvitationPreview | null | undefined>,
  loading: false,
  previewLoading: false,
  saving: false,
  error: null as string | null,
};

function countActivePending(rows: ClientInvitation[]): number {
  const now = Date.now();
  return rows.filter(
    (inv) => inv.status === 'pending' && new Date(inv.expires_at).getTime() > now
  ).length;
}

export const useClientInvitationsStore = create<ClientInvitationsStoreState>((set, get) => ({
  ...initialState,

  fetchByTrainer: async (trainerId) => {
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('client_invitations')
        .select('*, initial_plan:workout_plans(id, name)')
        .eq('trainer_id', trainerId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      const rows = (data ?? []) as ClientInvitation[];
      set((state) => ({
        byId: indexById(rows, state.byId),
        idsByTrainerId: {
          ...state.idsByTrainerId,
          [trainerId]: rows.map((r) => r.id),
        },
        pendingCountByTrainerId: {
          ...state.pendingCountByTrainerId,
          [trainerId]: countActivePending(rows),
        },
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load invitations');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  fetchPendingCountByTrainer: async (trainerId) => {
    try {
      const { count, error } = await supabase
        .from('client_invitations')
        .select('id', { count: 'exact', head: true })
        .eq('trainer_id', trainerId)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString());

      if (error) throw error;
      const total = count ?? 0;
      set((state) => ({
        pendingCountByTrainerId: {
          ...state.pendingCountByTrainerId,
          [trainerId]: total,
        },
      }));
      return total;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to count pending invitations');
      set({ error: msg });
      throw err;
    }
  },

  createInvitation: async ({
    trainerId,
    invitee_name,
    invitee_email,
    initial_plan_id = null,
    expires_in_hours = 168,
  }) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase.rpc('create_client_invitation', {
        p_invitee_name: invitee_name.trim(),
        p_invitee_email: invitee_email.trim().toLowerCase(),
        p_initial_plan_id: initial_plan_id || null,
        p_expires_in_hours: expires_in_hours,
      });

      if (error) throw error;
      const result = data as CreateInvitationResult;
      triggerTransactionalEmailDispatch();

      if (trainerId) {
        await get().fetchByTrainer(trainerId).catch(() => {});
      }
      set({ saving: false });
      return result;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to create invitation');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  resendInvitation: async (invitationId, trainerId, expiresInHours = 168) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase.rpc('resend_client_invitation', {
        p_invitation_id: invitationId,
        p_expires_in_hours: expiresInHours,
      });

      if (error) throw error;
      const result = data as CreateInvitationResult;
      triggerTransactionalEmailDispatch();

      const resolvedTrainerId = trainerId ?? get().byId[invitationId]?.trainer_id;
      if (resolvedTrainerId) {
        await get().fetchByTrainer(resolvedTrainerId).catch(() => {});
      }
      set({ saving: false });
      return result;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to resend invitation');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  revokeInvitation: async (invitationId, trainerId) => {
    set({ saving: true, error: null });
    try {
      const { error } = await supabase.rpc('revoke_client_invitation', {
        p_invitation_id: invitationId,
      });
      if (error) throw error;

      set((state) => {
        const existing = state.byId[invitationId];
        if (!existing) return { saving: false };
        const updated: ClientInvitation = {
          ...existing,
          status: 'revoked',
          revoked_at: new Date().toISOString(),
        };
        const nextById = { ...state.byId, [invitationId]: updated };
        const resolvedTrainerId = trainerId ?? existing.trainer_id;
        const ids = state.idsByTrainerId[resolvedTrainerId] ?? [];
        const trainerRows = ids
          .map((id) => nextById[id])
          .filter((x): x is ClientInvitation => Boolean(x));

        return {
          byId: nextById,
          pendingCountByTrainerId: {
            ...state.pendingCountByTrainerId,
            [resolvedTrainerId]: countActivePending(trainerRows),
          },
          saving: false,
        };
      });
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to revoke invitation');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  previewInvitation: async (rawToken) => {
    set({ previewLoading: true, error: null });
    try {
      const { data, error } = await supabase.rpc('preview_client_invitation', {
        p_raw_token: rawToken,
      });
      if (error) throw error;
      const preview = (data as InvitationPreview | null) ?? null;
      set((state) => ({
        previewByToken: {
          ...state.previewByToken,
          [rawToken]: preview,
        },
        previewLoading: false,
      }));
      return preview;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load invitation');
      set({ previewLoading: false, error: msg });
      throw err;
    }
  },

  acceptInvitation: async (rawToken) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase.rpc('accept_client_invitation', {
        p_raw_token: rawToken,
      });
      if (error) throw error;
      const result = data as AcceptInvitationResult;
      set({ saving: false });
      return result;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to accept invitation');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  reset: () => set({ ...initialState }),
}));
