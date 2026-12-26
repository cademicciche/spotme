import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/types/database';
import { toErrorMessage } from '@/stores/helpers';

export type ProfileUpdatePatch = Partial<
  Pick<
    Profile,
    | 'full_name'
    | 'avatar_url'
    | 'bio'
    | 'goals'
    | 'timezone'
    | 'preferred_unit'
    | 'height_cm'
    | 'onboarding_completed'
  >
>;

interface ProfilesStoreState {
  byId: Record<string, Profile>;
  loading: boolean;
  saving: boolean;
  error: string | null;

  fetchProfileById: (userId: string) => Promise<Profile | null>;
  updateProfile: (userId: string, patch: ProfileUpdatePatch) => Promise<Profile>;
  upsertLocalProfile: (profile: Profile) => void;
  reset: () => void;
}

const initialState = {
  byId: {} as Record<string, Profile>,
  loading: false,
  saving: false,
  error: null as string | null,
};

export const useProfilesStore = create<ProfilesStoreState>((set) => ({
  ...initialState,

  fetchProfileById: async (userId) => {
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) throw error;
      const typed = (data as Profile | null) ?? null;

      set((state) => ({
        byId: typed ? { ...state.byId, [typed.id]: typed } : state.byId,
        loading: false,
      }));
      return typed;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load profile');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  updateProfile: async (userId, patch) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update(patch)
        .eq('id', userId)
        .select('*')
        .single();

      if (error) throw error;
      const updated = data as Profile;
      set((state) => ({
        byId: { ...state.byId, [updated.id]: updated },
        saving: false,
      }));
      return updated;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to update profile');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  upsertLocalProfile: (profile) => {
    set((state) => ({
      byId: { ...state.byId, [profile.id]: profile },
    }));
  },

  reset: () => set({ ...initialState }),
}));
