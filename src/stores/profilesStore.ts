import { create } from 'zustand';
import {
  AVATAR_BUCKET,
  AVATAR_CACHE_CONTROL,
  buildAvatarObjectPath,
  extractAvatarStoragePath,
  processAvatarImage,
} from '@/lib/avatars';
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
  uploadingAvatar: boolean;
  error: string | null;

  fetchProfileById: (userId: string) => Promise<Profile | null>;
  updateProfile: (userId: string, patch: ProfileUpdatePatch) => Promise<Profile>;
  uploadAvatar: (
    userId: string,
    file: File,
    previousAvatarUrl?: string | null
  ) => Promise<Profile>;
  removeAvatar: (userId: string, currentAvatarUrl?: string | null) => Promise<Profile>;
  upsertLocalProfile: (profile: Profile) => void;
  reset: () => void;
}

const initialState = {
  byId: {} as Record<string, Profile>,
  loading: false,
  saving: false,
  uploadingAvatar: false,
  error: null as string | null,
};

async function bestEffortRemoveAvatarObject(userId: string, objectPath: string | null) {
  if (!objectPath || !objectPath.startsWith(`${userId}/`)) return;
  try {
    await supabase.storage.from(AVATAR_BUCKET).remove([objectPath]);
  } catch {
    // Cleanup failure should never fail the profile update
  }
}

export const useProfilesStore = create<ProfilesStoreState>((set, get) => ({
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

  uploadAvatar: async (userId, file, previousAvatarUrl) => {
    set({ uploadingAvatar: true, error: null });
    let uploadedPath: string | null = null;

    try {
      const processed = await processAvatarImage(file);
      const objectPath = buildAvatarObjectPath(userId, processed.extension);
      const oldUrl =
        previousAvatarUrl !== undefined
          ? previousAvatarUrl
          : (get().byId[userId]?.avatar_url ?? null);
      const oldPath = extractAvatarStoragePath(oldUrl);

      const { error: uploadError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(objectPath, processed.blob, {
          contentType: processed.contentType,
          cacheControl: AVATAR_CACHE_CONTROL,
          upsert: false,
        });

      if (uploadError) throw uploadError;
      uploadedPath = objectPath;

      const { data: publicUrlData } = supabase.storage
        .from(AVATAR_BUCKET)
        .getPublicUrl(objectPath);

      const { data, error: dbError } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrlData.publicUrl })
        .eq('id', userId)
        .select('*')
        .single();

      if (dbError) {
        await bestEffortRemoveAvatarObject(userId, uploadedPath);
        throw dbError;
      }

      const updated = data as Profile;
      set((state) => ({
        byId: { ...state.byId, [updated.id]: updated },
        uploadingAvatar: false,
      }));

      if (oldPath && oldPath !== objectPath) {
        void bestEffortRemoveAvatarObject(userId, oldPath);
      }

      return updated;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to upload avatar');
      set({ uploadingAvatar: false, error: msg });
      throw err;
    }
  },

  removeAvatar: async (userId, currentAvatarUrl) => {
    set({ uploadingAvatar: true, error: null });
    try {
      const oldUrl =
        currentAvatarUrl !== undefined
          ? currentAvatarUrl
          : (get().byId[userId]?.avatar_url ?? null);
      const oldPath = extractAvatarStoragePath(oldUrl);

      const { data, error } = await supabase
        .from('profiles')
        .update({ avatar_url: null })
        .eq('id', userId)
        .select('*')
        .single();

      if (error) throw error;
      const updated = data as Profile;
      set((state) => ({
        byId: { ...state.byId, [updated.id]: updated },
        uploadingAvatar: false,
      }));

      if (oldPath) {
        void bestEffortRemoveAvatarObject(userId, oldPath);
      }

      return updated;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to remove avatar');
      set({ uploadingAvatar: false, error: msg });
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
