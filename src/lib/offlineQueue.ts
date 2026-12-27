import { supabase } from '@/lib/supabase';

const STORAGE_KEY = 'spotme_offline_workout_queue_v1';

export type SyncState = 'saved' | 'saving' | 'offline' | 'retrying' | 'error';

export interface QueuedSetUpdate {
  id: string; // workout_sets.id
  sessionId: string;
  patch: {
    actual_weight_kg?: number | null;
    actual_reps?: number | null;
    actual_duration_sec?: number | null;
    actual_distance_m?: number | null;
    rpe?: number | null;
    rir?: number | null;
    is_completed?: boolean;
    completed_at?: string | null;
    notes?: string;
  };
  queuedAt: number;
}

export function loadOfflineQueue(): QueuedSetUpdate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(items: QueuedSetUpdate[]) {
  try {
    if (items.length === 0) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore quota errors in restricted private browsing modes
  }
}

export function enqueueSetUpdate(item: Omit<QueuedSetUpdate, 'queuedAt'>): QueuedSetUpdate[] {
  const current = loadOfflineQueue();
  const idx = current.findIndex((x) => x.id === item.id);
  const merged: QueuedSetUpdate = {
    ...item,
    patch: idx >= 0 ? { ...current[idx].patch, ...item.patch } : item.patch,
    queuedAt: Date.now(),
  };
  const next = idx >= 0 ? [...current.slice(0, idx), merged, ...current.slice(idx + 1)] : [...current, merged];
  saveOfflineQueue(next);
  return next;
}

export function removeSessionFromOfflineQueue(sessionId: string): QueuedSetUpdate[] {
  const next = loadOfflineQueue().filter((item) => item.sessionId !== sessionId);
  saveOfflineQueue(next);
  return next;
}

export function clearOfflineQueue(): void {
  saveOfflineQueue([]);
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  const queue = loadOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, remaining: queue.length };
  }

  let synced = 0;
  const remaining: QueuedSetUpdate[] = [];
  const touchedSessions = new Set<string>();

  for (const item of queue) {
    const { error } = await supabase
      .from('workout_sets')
      .update(item.patch)
      .eq('id', item.id);

    if (error) {
      remaining.push(item);
    } else {
      synced++;
      touchedSessions.add(item.sessionId);
    }
  }

  for (const sessionId of touchedSessions) {
    await supabase
      .from('workout_sessions')
      .update({ last_synced_at: new Date().toISOString() })
      .eq('id', sessionId);
  }

  saveOfflineQueue(remaining);
  return { synced, remaining: remaining.length };
}
