import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type {
  AvailabilityException,
  TrainerAvailability,
  TrainerBookingSettings,
} from '@/types/database';
import { toErrorMessage } from '@/stores/helpers';

interface TrainerAvailabilityStoreState {
  availabilityByTrainerId: Record<string, TrainerAvailability[]>;
  exceptionsByTrainerId: Record<string, AvailabilityException[]>;
  bookingSettingsByTrainerId: Record<string, TrainerBookingSettings | null>;
  loading: boolean;
  saving: boolean;
  error: string | null;

  fetchAllForTrainer: (
    trainerId: string,
    opts?: { activeAvailabilityOnly?: boolean }
  ) => Promise<void>;
  seedDefaultAvailabilityIfEmpty: (trainerId: string) => Promise<void>;
  addAvailability: (input: {
    trainer_id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    is_active?: boolean;
  }) => Promise<TrainerAvailability>;
  deleteAvailability: (trainerId: string, id: string) => Promise<void>;
  addException: (input: {
    trainer_id: string;
    exception_date: string;
    is_unavailable: boolean;
    start_time: string | null;
    end_time: string | null;
    reason: string;
  }) => Promise<AvailabilityException>;
  deleteException: (trainerId: string, id: string) => Promise<void>;
  upsertBookingSettings: (
    settings: Omit<TrainerBookingSettings, 'updated_at'>
  ) => Promise<TrainerBookingSettings>;
  reset: () => void;
}

const initialState = {
  availabilityByTrainerId: {} as Record<string, TrainerAvailability[]>,
  exceptionsByTrainerId: {} as Record<string, AvailabilityException[]>,
  bookingSettingsByTrainerId: {} as Record<string, TrainerBookingSettings | null>,
  loading: false,
  saving: false,
  error: null as string | null,
};

function sortAvailability(rows: TrainerAvailability[]): TrainerAvailability[] {
  return [...rows].sort((a, b) =>
    a.day_of_week !== b.day_of_week
      ? a.day_of_week - b.day_of_week
      : a.start_time.localeCompare(b.start_time)
  );
}

function sortExceptions(rows: AvailabilityException[]): AvailabilityException[] {
  return [...rows].sort((a, b) => a.exception_date.localeCompare(b.exception_date));
}

export const useTrainerAvailabilityStore = create<TrainerAvailabilityStoreState>((set) => ({
  ...initialState,

  fetchAllForTrainer: async (trainerId, opts) => {
    set({ loading: true, error: null });
    try {
      let availQuery = supabase
        .from('trainer_availability')
        .select('*')
        .eq('trainer_id', trainerId);

      if (opts?.activeAvailabilityOnly) {
        availQuery = availQuery.eq('is_active', true);
      }

      const [availRes, excRes, settingsRes] = await Promise.all([
        availQuery.order('day_of_week').order('start_time'),
        supabase
          .from('availability_exceptions')
          .select('*')
          .eq('trainer_id', trainerId)
          .order('exception_date', { ascending: true }),
        supabase
          .from('trainer_booking_settings')
          .select('*')
          .eq('trainer_id', trainerId)
          .maybeSingle(),
      ]);

      if (availRes.error) throw availRes.error;
      if (excRes.error) throw excRes.error;
      if (settingsRes.error) throw settingsRes.error;

      set((state) => ({
        availabilityByTrainerId: {
          ...state.availabilityByTrainerId,
          [trainerId]: (availRes.data ?? []) as TrainerAvailability[],
        },
        exceptionsByTrainerId: {
          ...state.exceptionsByTrainerId,
          [trainerId]: (excRes.data ?? []) as AvailabilityException[],
        },
        bookingSettingsByTrainerId: {
          ...state.bookingSettingsByTrainerId,
          [trainerId]: (settingsRes.data as TrainerBookingSettings | null) ?? null,
        },
        loading: false,
      }));
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load trainer availability');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  seedDefaultAvailabilityIfEmpty: async (trainerId) => {
    const { count } = await supabase
      .from('trainer_availability')
      .select('id', { count: 'exact', head: true })
      .eq('trainer_id', trainerId);

    if ((count ?? 0) === 0) {
      const { data } = await supabase
        .from('trainer_availability')
        .insert(
          [1, 2, 3, 4, 5].map((dow) => ({
            trainer_id: trainerId,
            day_of_week: dow,
            start_time: '08:00',
            end_time: '17:00',
            is_active: true,
          }))
        )
        .select('*');

      if (data) {
        set((state) => ({
          availabilityByTrainerId: {
            ...state.availabilityByTrainerId,
            [trainerId]: sortAvailability(data as TrainerAvailability[]),
          },
        }));
      }
    }
  },

  addAvailability: async (input) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase
        .from('trainer_availability')
        .insert({
          trainer_id: input.trainer_id,
          day_of_week: input.day_of_week,
          start_time: input.start_time,
          end_time: input.end_time,
          is_active: input.is_active ?? true,
        })
        .select('*')
        .single();

      if (error) throw error;
      const created = data as TrainerAvailability;

      set((state) => ({
        availabilityByTrainerId: {
          ...state.availabilityByTrainerId,
          [input.trainer_id]: sortAvailability([
            ...(state.availabilityByTrainerId[input.trainer_id] ?? []),
            created,
          ]),
        },
        saving: false,
      }));
      return created;
    } catch (err) {
      const msg = toErrorMessage(err, 'Invalid time window');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  deleteAvailability: async (trainerId, id) => {
    set({ saving: true, error: null });
    try {
      const { error } = await supabase.from('trainer_availability').delete().eq('id', id);
      if (error) throw error;

      set((state) => ({
        availabilityByTrainerId: {
          ...state.availabilityByTrainerId,
          [trainerId]: (state.availabilityByTrainerId[trainerId] ?? []).filter(
            (slot) => slot.id !== id
          ),
        },
        saving: false,
      }));
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to remove availability window');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  addException: async (input) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase
        .from('availability_exceptions')
        .insert({
          trainer_id: input.trainer_id,
          exception_date: input.exception_date,
          is_unavailable: input.is_unavailable,
          start_time: input.is_unavailable ? null : input.start_time,
          end_time: input.is_unavailable ? null : input.end_time,
          reason: input.reason.trim(),
        })
        .select('*')
        .single();

      if (error) throw error;
      const created = data as AvailabilityException;

      set((state) => ({
        exceptionsByTrainerId: {
          ...state.exceptionsByTrainerId,
          [input.trainer_id]: sortExceptions([
            ...(state.exceptionsByTrainerId[input.trainer_id] ?? []),
            created,
          ]),
        },
        saving: false,
      }));
      return created;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to add exception');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  deleteException: async (trainerId, id) => {
    set({ saving: true, error: null });
    try {
      const { error } = await supabase.from('availability_exceptions').delete().eq('id', id);
      if (error) throw error;

      set((state) => ({
        exceptionsByTrainerId: {
          ...state.exceptionsByTrainerId,
          [trainerId]: (state.exceptionsByTrainerId[trainerId] ?? []).filter(
            (exc) => exc.id !== id
          ),
        },
        saving: false,
      }));
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to delete exception');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  upsertBookingSettings: async (settings) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase
        .from('trainer_booking_settings')
        .upsert(settings)
        .select('*')
        .single();

      if (error) throw error;
      const saved = data as TrainerBookingSettings;
      set((state) => ({
        bookingSettingsByTrainerId: {
          ...state.bookingSettingsByTrainerId,
          [settings.trainer_id]: saved,
        },
        saving: false,
      }));
      return saved;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to save booking rules');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  reset: () => set({ ...initialState }),
}));
