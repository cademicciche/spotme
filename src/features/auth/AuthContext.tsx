import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getAppOrigin, isSupabaseConfigured, supabase } from '@/lib/supabase';
import { detectBrowserTimezone } from '@/lib/timezone';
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
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  const fetchProfile = useCallback(async (userId: string): Promise<Profile | null> => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('Failed to load profile:', error.message);
      return null;
    }
    const typed = (data as Profile | null) ?? null;
    setProfile(typed);
    return typed;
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
        setProfile(null);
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
        setProfile(null);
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
    setProfile(null);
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
