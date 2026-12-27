import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { deleteUserAccount } from '@/lib/accountDeletion';
import { clearOfflineQueue } from '@/lib/offlineQueue';
import { getAppOrigin, isSupabaseConfigured, supabase } from '@/lib/supabase';
import { detectBrowserTimezone } from '@/lib/timezone';
import { resetAllStores, useProfilesStore } from '@/stores';
import type { Profile } from '@/types/database';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  isConfigured: boolean;
  refreshProfile: () => Promise<Profile | null>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUpTrainer: (params: {
    email: string;
    password: string;
    fullName: string;
  }) => Promise<{ error: Error | null; needsVerification: boolean }>;
  signUpClient: (params: {
    email: string;
    password: string;
    fullName: string;
    inviteToken?: string;
  }) => Promise<{ error: Error | null; needsVerification: boolean }>;
  requestPasswordReset: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  const userId = session?.user?.id ?? null;
  const profile = useProfilesStore((s) => (userId ? (s.byId[userId] ?? null) : null));

  const fetchProfile = useCallback(async (id: string): Promise<Profile | null> => {
    try {
      return await useProfilesStore.getState().fetchProfileById(id);
    } catch (err) {
      console.error('Failed to load profile:', err instanceof Error ? err.message : err);
      return null;
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.user?.id) return null;
    return fetchProfile(session.user.id);
  }, [fetchProfile, session?.user?.id]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        await fetchProfile(data.session.user.id);
      } else {
        resetAllStores();
      }
      if (mounted) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        // Defer DB fetch outside auth callback to avoid lock contention
        setTimeout(() => {
          fetchProfile(nextSession.user.id);
        }, 0);
      } else {
        resetAllStores();
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [fetchProfile]);

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (!error && data.user) {
      await fetchProfile(data.user.id);
    }
    return { error: error ? new Error(error.message) : null };
  };

  const signUpTrainer = async ({
    email,
    password,
    fullName,
  }: {
    email: string;
    password: string;
    fullName: string;
  }) => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        emailRedirectTo: `${getAppOrigin()}/login`,
        data: {
          role: 'trainer',
          full_name: fullName.trim(),
          timezone: detectBrowserTimezone(),
        },
      },
    });
    if (!error && data.session?.user) {
      await fetchProfile(data.session.user.id);
    }
    return {
      error: error ? new Error(error.message) : null,
      needsVerification: Boolean(!error && data.user && !data.session),
    };
  };

  const signUpClient = async ({
    email,
    password,
    fullName,
    inviteToken,
  }: {
    email: string;
    password: string;
    fullName: string;
    inviteToken?: string;
  }) => {
    const redirectTo = inviteToken
      ? `${getAppOrigin()}/invite/${inviteToken}`
      : `${getAppOrigin()}/login`;
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        emailRedirectTo: redirectTo,
        data: {
          role: 'client',
          full_name: fullName.trim(),
          timezone: detectBrowserTimezone(),
        },
      },
    });
    if (!error && data.session?.user) {
      await fetchProfile(data.session.user.id);
    }
    return {
      error: error ? new Error(error.message) : null,
      needsVerification: Boolean(!error && data.user && !data.session),
    };
  };

  const requestPasswordReset = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${getAppOrigin()}/reset-password`,
    });
    return { error: error ? new Error(error.message) : null };
  };

  const updatePassword = async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    return { error: error ? new Error(error.message) : null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    resetAllStores();
  };

  const deleteAccount = async () => {
    const activeUserId = session?.user?.id ?? profile?.id;
    if (!activeUserId) {
      throw new Error('You must be signed in to delete your account.');
    }

    await deleteUserAccount({
      userId: activeUserId,
      avatarUrl: profile?.avatar_url,
    });

    clearOfflineQueue();
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // Server session is already invalidated once auth.users is removed
    }
    setSession(null);
    resetAllStores();
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        isConfigured: isSupabaseConfigured,
        refreshProfile,
        signIn,
        signUpTrainer,
        signUpClient,
        requestPasswordReset,
        updatePassword,
        signOut,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
