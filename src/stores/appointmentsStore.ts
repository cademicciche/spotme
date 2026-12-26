import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type { Appointment, AppointmentStatus, RecurrenceRule } from '@/types/database';
import {
  indexById,
  toErrorMessage,
  triggerTransactionalEmailDispatch,
} from '@/stores/helpers';

export interface BookAppointmentInput {
  trainer_id: string;
  client_id: string;
  starts_at: string;
  ends_at: string;
  title?: string;
  location?: string;
  meeting_url?: string;
  shared_notes?: string;
  recurrence_rule?: RecurrenceRule | null;
  recurrence_count?: number;
  refreshScope?: 'trainer' | 'client';
}

export type BusyAppointmentWindow = Pick<Appointment, 'starts_at' | 'ends_at' | 'status'>;

function mergeAppointment(prev: Appointment | undefined, next: Appointment): Appointment {
  if (!prev) return next;
  return {
    ...prev,
    ...next,
    client: next.client ?? prev.client,
    trainer: next.trainer ?? prev.trainer,
  };
}

interface AppointmentsStoreState {
  byId: Record<string, Appointment>;
  idsByQueryKey: Record<string, string[]>;
  busyByTrainerId: Record<string, BusyAppointmentWindow[]>;
  privateNotesByAppointmentId: Record<string, string>;
  loading: boolean;
  busyLoading: boolean;
  saving: boolean;
  error: string | null;

  fetchByTrainer: (
    trainerId: string,
    opts?: {
      queryKey?: string;
      sinceIso?: string;
      upcomingOnly?: boolean;
      limit?: number;
    }
  ) => Promise<Appointment[]>;
  fetchByClient: (
    clientId: string,
    opts?: {
      queryKey?: string;
      upcomingOnly?: boolean;
      ascending?: boolean;
      limit?: number;
    }
  ) => Promise<Appointment[]>;
  fetchTrainerBusySlots: (trainerId: string) => Promise<BusyAppointmentWindow[]>;
  fetchPrivateNote: (appointmentId: string) => Promise<string>;
  savePrivateNote: (appointmentId: string, trainerId: string, notes: string) => Promise<void>;
  bookAppointment: (input: BookAppointmentInput) => Promise<void>;
  rescheduleAppointment: (params: {
    appointment_id: string;
    new_starts_at: string;
    new_ends_at: string;
  }) => Promise<Appointment>;
  cancelAppointment: (params: {
    appointment_id: string;
    reason?: string;
  }) => Promise<Appointment>;
  updateAppointmentStatus: (id: string, status: AppointmentStatus) => Promise<void>;
  reset: () => void;
}

const initialState = {
  byId: {} as Record<string, Appointment>,
  idsByQueryKey: {} as Record<string, string[]>,
  busyByTrainerId: {} as Record<string, BusyAppointmentWindow[]>,
  privateNotesByAppointmentId: {} as Record<string, string>,
  loading: false,
  busyLoading: false,
  saving: false,
  error: null as string | null,
};

export const useAppointmentsStore = create<AppointmentsStoreState>((set, get) => ({
  ...initialState,

  fetchByTrainer: async (trainerId, opts = {}) => {
    const queryKey = opts.queryKey ?? `trainer:${trainerId}`;
    set({ loading: true, error: null });
    try {
      let query = supabase
        .from('appointments')
        .select(
          '*, client:profiles!appointments_client_id_fkey(id, full_name, email, avatar_url, timezone)'
        )
        .eq('trainer_id', trainerId);

      if (opts.upcomingOnly) {
        query = query.eq('status', 'scheduled').gte('starts_at', new Date().toISOString());
      } else if (opts.sinceIso) {
        query = query.gte('starts_at', opts.sinceIso);
      }

      query = query.order('starts_at', { ascending: true });
      if (opts.limit) {
        query = query.limit(opts.limit);
      }

      const { data, error } = await query;
      if (error) throw error;

      const rows = (data ?? []) as Appointment[];
      set((state) => ({
        byId: indexById(rows, state.byId, mergeAppointment),
        idsByQueryKey: { ...state.idsByQueryKey, [queryKey]: rows.map((r) => r.id) },
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load appointments');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  fetchByClient: async (clientId, opts = {}) => {
    const queryKey = opts.queryKey ?? `client:${clientId}`;
    set({ loading: true, error: null });
    try {
      let query = supabase
        .from('appointments')
        .select(
          '*, trainer:profiles!appointments_trainer_id_fkey(id, full_name, email, avatar_url, timezone)'
        )
        .eq('client_id', clientId);

      if (opts.upcomingOnly) {
        query = query.eq('status', 'scheduled').gte('starts_at', new Date().toISOString());
      }

      query = query.order('starts_at', { ascending: opts.ascending ?? true });
      if (opts.limit) {
        query = query.limit(opts.limit);
      }

      const { data, error } = await query;
      if (error) throw error;

      const rows = (data ?? []) as Appointment[];
      set((state) => ({
        byId: indexById(rows, state.byId, mergeAppointment),
        idsByQueryKey: { ...state.idsByQueryKey, [queryKey]: rows.map((r) => r.id) },
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load appointments');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  fetchTrainerBusySlots: async (trainerId) => {
    set({ busyLoading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('appointments')
        .select('starts_at, ends_at, status')
        .eq('trainer_id', trainerId)
        .neq('status', 'cancelled')
        .gte('ends_at', new Date().toISOString());

      if (error) throw error;
      const busy = (data ?? []) as BusyAppointmentWindow[];
      set((state) => ({
        busyByTrainerId: { ...state.busyByTrainerId, [trainerId]: busy },
        busyLoading: false,
      }));
      return busy;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load trainer busy slots');
      set({ busyLoading: false, error: msg });
      throw err;
    }
  },

  fetchPrivateNote: async (appointmentId) => {
    const { data, error } = await supabase
      .from('appointment_private_notes')
      .select('notes')
      .eq('appointment_id', appointmentId)
      .maybeSingle();

    if (error) throw error;
    const notes = data?.notes ?? '';
    set((state) => ({
      privateNotesByAppointmentId: {
        ...state.privateNotesByAppointmentId,
        [appointmentId]: notes,
      },
    }));
    return notes;
  },

  savePrivateNote: async (appointmentId, trainerId, notes) => {
    set({ saving: true, error: null });
    try {
      const { error } = await supabase.from('appointment_private_notes').upsert({
        appointment_id: appointmentId,
        trainer_id: trainerId,
        notes,
      });
      if (error) throw error;
      set((state) => ({
        privateNotesByAppointmentId: {
          ...state.privateNotesByAppointmentId,
          [appointmentId]: notes,
        },
        saving: false,
      }));
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to save private note');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  bookAppointment: async (input) => {
    set({ saving: true, error: null });
    try {
      const { error } = await supabase.rpc('book_appointment', {
        p_trainer_id: input.trainer_id,
        p_client_id: input.client_id,
        p_starts_at: input.starts_at,
        p_ends_at: input.ends_at,
        p_title: input.title?.trim() || 'Training Session',
        p_location: input.location?.trim() ?? '',
        p_meeting_url: input.meeting_url?.trim() ?? '',
        p_shared_notes: input.shared_notes?.trim() ?? '',
        p_recurrence_rule: input.recurrence_rule ?? null,
        p_recurrence_count: input.recurrence_rule ? (input.recurrence_count ?? 1) : 1,
      });
      if (error) throw error;

      triggerTransactionalEmailDispatch();

      if (input.refreshScope === 'client') {
        await Promise.all([
          get().fetchByClient(input.client_id).catch(() => {}),
          get().fetchTrainerBusySlots(input.trainer_id).catch(() => {}),
        ]);
      } else {
        await get().fetchByTrainer(input.trainer_id).catch(() => {});
      }

      set({ saving: false });
    } catch (err) {
      if (input.refreshScope === 'client') {
        get().fetchTrainerBusySlots(input.trainer_id).catch(() => {});
      }
      const msg = toErrorMessage(err, 'Booking conflict or error');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  rescheduleAppointment: async ({ appointment_id, new_starts_at, new_ends_at }) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase.rpc('reschedule_appointment', {
        p_appointment_id: appointment_id,
        p_new_starts_at: new_starts_at,
        p_new_ends_at: new_ends_at,
      });
      if (error) throw error;

      triggerTransactionalEmailDispatch();
      const updated = data as Appointment;
      set((state) => ({
        byId: {
          ...state.byId,
          [updated.id]: mergeAppointment(state.byId[updated.id], updated),
        },
        saving: false,
      }));
      return updated;
    } catch (err) {
      const msg = toErrorMessage(err, 'Could not reschedule appointment');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  cancelAppointment: async ({ appointment_id, reason = '' }) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase.rpc('cancel_appointment', {
        p_appointment_id: appointment_id,
        p_reason: reason.trim(),
      });
      if (error) throw error;

      triggerTransactionalEmailDispatch();
      const updated = data as Appointment;
      set((state) => ({
        byId: {
          ...state.byId,
          [updated.id]: mergeAppointment(state.byId[updated.id], updated),
        },
        saving: false,
      }));
      return updated;
    } catch (err) {
      const msg = toErrorMessage(err, 'Could not cancel appointment');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  updateAppointmentStatus: async (id, status) => {
    set({ saving: true, error: null });
    try {
      const { error } = await supabase.from('appointments').update({ status }).eq('id', id);
      if (error) throw error;

      set((state) => {
        const existing = state.byId[id];
        if (!existing) return { saving: false };
        return {
          byId: {
            ...state.byId,
            [id]: { ...existing, status },
          },
          saving: false,
        };
      });
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to update appointment status');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  reset: () => set({ ...initialState }),
}));
