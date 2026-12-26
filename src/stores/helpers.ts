import { supabase } from '@/lib/supabase';

/**
 * Best-effort trigger for the transactional email outbox dispatcher.
 */
export function triggerTransactionalEmailDispatch(): void {
  supabase.functions.invoke('send-transactional-email').catch(() => {});
}

export function toErrorMessage(err: unknown, fallback = 'Request failed'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.length > 0) return msg;
  }
  return fallback;
}

export function indexById<T extends { id: string }>(
  rows: T[],
  existing: Record<string, T> = {},
  merge?: (prev: T | undefined, next: T) => T
): Record<string, T> {
  const nextMap: Record<string, T> = { ...existing };
  for (const row of rows) {
    nextMap[row.id] = merge ? merge(existing[row.id], row) : row;
  }
  return nextMap;
}
