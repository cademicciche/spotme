import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type { PlanAssignment, SessionMode } from '@/types/database';
import {
  indexById,
  toErrorMessage,
  triggerTransactionalEmailDispatch,
} from '@/stores/helpers';
import { useWorkoutPlansStore } from '@/stores/workoutPlansStore';

interface PlanAssignmentsStoreState {
  byId: Record<string, PlanAssignment>;
  idsByClientId: Record<string, string[]>;
  loading: boolean;
  saving: boolean;
  error: string | null;

  fetchByClient: (
    clientId: string,
    opts?: { includeDays?: boolean }
  ) => Promise<PlanAssignment[]>;
  assignWorkoutPlan: (params: {
    plan_id: string;
    client_id: string;
    trainer_id?: string;
    start_date?: string;
    notes?: string;
    day_overrides?: Record<string, unknown>;
  }) => Promise<string>;
  setPlanDaySessionMode: (params: {
    assignmentId: string;
    planDayId: string;
    sessionMode: SessionMode;
  }) => Promise<void>;
  unassignWorkoutPlan: (params: {
    assignmentId: string;
    clientId?: string;
    trainerId?: string;
  }) => Promise<void>;
  removeAssignmentsForPlan: (planId: string) => void;
  reset: () => void;
}

const initialState = {
  byId: {} as Record<string, PlanAssignment>,
  idsByClientId: {} as Record<string, string[]>,
  loading: false,
  saving: false,
  error: null as string | null,
};

export const usePlanAssignmentsStore = create<PlanAssignmentsStoreState>((set, get) => ({
  ...initialState,

  fetchByClient: async (clientId, opts) => {
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('plan_assignments')
        .select(
          '*, workout_plans(*), plan_versions(*), trainer:profiles!plan_assignments_trainer_id_fkey(id, full_name)'
        )
        .eq('client_id', clientId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      const rows = (data ?? []) as PlanAssignment[];

      if (opts?.includeDays) {
        const activeVersionIds = Array.from(
          new Set(rows.filter((a) => a.status === 'active').map((a) => a.plan_version_id))
        );
        await Promise.all(
          activeVersionIds.map((vid) =>
            useWorkoutPlansStore.getState().fetchDaysByVersionId(vid)
          )
        );
      }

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
      const msg = toErrorMessage(err, 'Failed to load plan assignments');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  assignWorkoutPlan: async ({
    plan_id,
    client_id,
    trainer_id,
    start_date,
    notes = '',
    day_overrides,
  }) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase.rpc('assign_workout_plan', {
        p_plan_id: plan_id,
        p_client_id: client_id,
        p_start_date: start_date,
        p_notes: notes.trim(),
        ...(day_overrides ? { p_day_overrides: day_overrides } : {}),
      });
      if (error) throw error;

      triggerTransactionalEmailDispatch();

      await Promise.all([
        get().fetchByClient(client_id).catch(() => {}),
        trainer_id
          ? useWorkoutPlansStore.getState().fetchPlansByTrainer(trainer_id).catch(() => {})
          : Promise.resolve(),
      ]);

      set({ saving: false });
      return data as string;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to assign workout plan');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  setPlanDaySessionMode: async ({ assignmentId, planDayId, sessionMode }) => {
    set({ saving: true, error: null });
    try {
      const existing = get().byId[assignmentId];
      const currentOverrides =
        existing?.day_overrides && typeof existing.day_overrides === 'object'
          ? existing.day_overrides
          : {};
      const currentModes =
        (currentOverrides as { session_modes?: Record<string, SessionMode> }).session_modes ?? {};

      const nextOverrides: Record<string, unknown> = {
        ...currentOverrides,
        session_modes: {
          ...currentModes,
          [planDayId]: sessionMode,
        },
      };

      const { error } = await supabase
        .from('plan_assignments')
        .update({ day_overrides: nextOverrides })
        .eq('id', assignmentId);
      if (error) throw error;

      set((state) => {
        const current = state.byId[assignmentId];
        if (!current) return { saving: false };
        return {
          byId: {
            ...state.byId,
            [assignmentId]: {
              ...current,
              day_overrides: nextOverrides,
            },
          },
          saving: false,
        };
      });
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to update session mode');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  unassignWorkoutPlan: async ({ assignmentId, clientId, trainerId }) => {
    set({ saving: true, error: null });
    try {
      const existing = get().byId[assignmentId];
      const { error } = await supabase.rpc('unassign_workout_plan', {
        p_assignment_id: assignmentId,
      });
      if (error) throw error;

      const resolvedClientId = clientId ?? existing?.client_id;
      const resolvedTrainerId = trainerId ?? existing?.trainer_id;

      set((state) => {
        const nextById = { ...state.byId };
        delete nextById[assignmentId];

        const nextIdsByClientId: Record<string, string[]> = {};
        for (const [cid, ids] of Object.entries(state.idsByClientId)) {
          nextIdsByClientId[cid] = ids.filter((id) => id !== assignmentId);
        }

        return {
          byId: nextById,
          idsByClientId: nextIdsByClientId,
          saving: false,
        };
      });

      if (resolvedTrainerId) {
        useWorkoutPlansStore.getState().fetchPlansByTrainer(resolvedTrainerId).catch(() => {});
      }
      if (resolvedClientId) {
        // Keep client assignments synced if other records exist
        get().fetchByClient(resolvedClientId, { includeDays: true }).catch(() => {});
      }
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to unassign workout plan');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  removeAssignmentsForPlan: (planId) => {
    set((state) => {
      const removedIds = new Set(
        Object.values(state.byId)
          .filter((a) => a.plan_id === planId)
          .map((a) => a.id)
      );
      if (removedIds.size === 0) return state;

      const nextById = { ...state.byId };
      for (const id of removedIds) {
        delete nextById[id];
      }

      const nextIdsByClientId: Record<string, string[]> = {};
      for (const [cid, ids] of Object.entries(state.idsByClientId)) {
        nextIdsByClientId[cid] = ids.filter((id) => !removedIds.has(id));
      }

      return {
        byId: nextById,
        idsByClientId: nextIdsByClientId,
      };
    });
  },

  reset: () => set({ ...initialState }),
}));
