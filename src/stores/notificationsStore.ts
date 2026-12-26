import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type { NotificationItem, NotificationPreferences } from '@/types/database';
import { indexById, toErrorMessage } from '@/stores/helpers';

interface NotificationsStoreState {
  items: NotificationItem[];
  byId: Record<string, NotificationItem>;
  unreadCount: number;
  preferencesByUserId: Record<string, NotificationPreferences | null>;
  loading: boolean;
  preferencesLoading: boolean;
  saving: boolean;
  error: string | null;

  fetchByUser: (userId: string, limit?: number) => Promise<NotificationItem[]>;
  fetchUnreadCount: (userId: string) => Promise<number>;
  fetchPreferences: (userId: string) => Promise<NotificationPreferences | null>;
  markRead: (id: string) => Promise<void>;
  markAllRead: (userId: string) => Promise<void>;
  upsertPreferences: (
    userId: string,
    patch: Partial<NotificationPreferences>
  ) => Promise<NotificationPreferences>;
  reset: () => void;
}

const initialState = {
  items: [] as NotificationItem[],
  byId: {} as Record<string, NotificationItem>,
  unreadCount: 0,
  preferencesByUserId: {} as Record<string, NotificationPreferences | null>,
  loading: false,
  preferencesLoading: false,
  saving: false,
  error: null as string | null,
};

export const useNotificationsStore = create<NotificationsStoreState>((set) => ({
  ...initialState,

  fetchByUser: async (userId, limit = 50) => {
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) throw error;
      const rows = (data ?? []) as NotificationItem[];
      const unread = rows.filter((n) => !n.read_at).length;

      set({
        items: rows,
        byId: indexById(rows),
        unreadCount: unread,
        loading: false,
      });
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load notifications');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  fetchUnreadCount: async (userId) => {
    const { count, error } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('read_at', null);

    if (error) throw error;
    const total = count ?? 0;
    set({ unreadCount: total });
    return total;
  },

  fetchPreferences: async (userId) => {
    set({ preferencesLoading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('notification_preferences')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) throw error;
      const prefs = (data as NotificationPreferences | null) ?? null;
      set((state) => ({
        preferencesByUserId: { ...state.preferencesByUserId, [userId]: prefs },
        preferencesLoading: false,
      }));
      return prefs;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load notification preferences');
      set({ preferencesLoading: false, error: msg });
      throw err;
    }
  },

  markRead: async (id) => {
    const readAt = new Date().toISOString();
    set((state) => {
      const target = state.byId[id];
      if (!target || target.read_at) return state;
      const updated = { ...target, read_at: readAt };
      return {
        items: state.items.map((n) => (n.id === id ? updated : n)),
        byId: { ...state.byId, [id]: updated },
        unreadCount: Math.max(0, state.unreadCount - 1),
      };
    });

    const { error } = await supabase
      .from('notifications')
      .update({ read_at: readAt })
      .eq('id', id);
    if (error) throw error;
  },

  markAllRead: async (userId) => {
    set({ saving: true, error: null });
    const readAt = new Date().toISOString();
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ read_at: readAt })
        .eq('user_id', userId)
        .is('read_at', null);
      if (error) throw error;

      set((state) => {
        const nextItems = state.items.map((n) => (n.read_at ? n : { ...n, read_at: readAt }));
        return {
          items: nextItems,
          byId: indexById(nextItems),
          unreadCount: 0,
          saving: false,
        };
      });
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to mark notifications read');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  upsertPreferences: async (userId, patch) => {
    set({ saving: true, error: null });
    try {
      const { data, error } = await supabase
        .from('notification_preferences')
        .upsert({ user_id: userId, ...patch })
        .select('*')
        .single();

      if (error) throw error;
      const saved = data as NotificationPreferences;
      set((state) => ({
        preferencesByUserId: { ...state.preferencesByUserId, [userId]: saved },
        saving: false,
      }));
      return saved;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to update preferences');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  reset: () => set({ ...initialState }),
}));
