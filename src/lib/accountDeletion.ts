import { deleteAllUserAvatars } from '@/lib/avatars';
import { supabase } from '@/lib/supabase';
import type { UserRole } from '@/types/database';

export interface AccountDeletionStatus {
  can_delete: boolean;
  role: UserRole;
  linked_client_count: number;
  active_client_count: number;
  paused_client_count: number;
  reason: string | null;
}

export class AccountDeletionBlockedError extends Error {
  readonly code = 'LINKED_CLIENTS_EXIST';
  readonly linkedClientCount?: number;
  readonly activeClientCount?: number;
  readonly pausedClientCount?: number;

  constructor(
    message: string,
    counts?: {
      linked_client_count?: number;
      active_client_count?: number;
      paused_client_count?: number;
    }
  ) {
    super(message);
    this.name = 'AccountDeletionBlockedError';
    this.linkedClientCount = counts?.linked_client_count;
    this.activeClientCount = counts?.active_client_count;
    this.pausedClientCount = counts?.paused_client_count;
  }
}

interface EdgeErrorPayload {
  error?: string;
  message?: string;
  code?: string;
  linked_client_count?: number;
  active_client_count?: number;
  paused_client_count?: number;
}

interface FunctionsErrorLike {
  name?: string;
  message?: string;
  context?: Response;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function parseEdgeError(error: unknown): Promise<{
  shouldFallback: boolean;
  statusCode?: number;
  payload?: EdgeErrorPayload;
  message: string;
}> {
  const err = (isRecord(error) ? error : {}) as FunctionsErrorLike;
  const name = typeof err.name === 'string' ? err.name : '';
  const fallbackMessage =
    typeof err.message === 'string' && err.message.trim().length > 0
      ? err.message
      : 'Failed to delete account.';

  if (name === 'FunctionsFetchError' || name === 'FunctionsRelayError') {
    return { shouldFallback: true, message: fallbackMessage };
  }

  const response = err.context;
  if (response && typeof response.status === 'number') {
    const statusCode = response.status;
    let payload: EdgeErrorPayload | undefined;
    try {
      const cloned = typeof response.clone === 'function' ? response.clone() : response;
      const text = await cloned.text();
      if (text) {
        try {
          const parsed: unknown = JSON.parse(text);
          if (isRecord(parsed)) {
            payload = parsed as EdgeErrorPayload;
          }
        } catch {
          payload = { error: text };
        }
      }
    } catch {
      // Ignore body read failures
    }

    const msg = payload?.error || payload?.message || fallbackMessage;

    // Only fall back on 404 if the function gateway reports the function is not deployed
    const isMissingFunction404 =
      statusCode === 404 &&
      payload?.code !== 'PROFILE_NOT_FOUND' &&
      !msg.toLowerCase().includes('profile not found');

    return {
      shouldFallback: isMissingFunction404,
      statusCode,
      payload,
      message: msg,
    };
  }

  return { shouldFallback: false, message: fallbackMessage };
}

/**
 * Query the server for whether the current user is permitted to delete their account.
 * For trainers, returns counts of active and paused clients that must be unlinked first.
 */
export async function fetchAccountDeletionStatus(): Promise<AccountDeletionStatus> {
  const { data, error } = await supabase.rpc('get_account_deletion_status');
  if (error) {
    throw new Error(error.message || 'Failed to check account deletion eligibility.');
  }

  const record = isRecord(data) ? data : {};
  const activeCount = Number(record.active_client_count ?? 0);
  const pausedCount = Number(record.paused_client_count ?? 0);
  const linkedCount = Number(record.linked_client_count ?? activeCount + pausedCount);
  const role: UserRole = record.role === 'trainer' ? 'trainer' : 'client';
  const canDelete = Boolean(record.can_delete) && linkedCount === 0;
  const reason =
    typeof record.reason === 'string' && record.reason.trim().length > 0
      ? record.reason
      : canDelete
        ? null
        : 'You must unlink all clients before deleting your account.';

  return {
    can_delete: canDelete,
    role,
    linked_client_count: linkedCount,
    active_client_count: activeCount,
    paused_client_count: pausedCount,
    reason,
  };
}

/**
 * Permanently wipe the signed-in user's account, database records, and avatar files.
 * Primary path invokes the `delete-account` Edge Function (which uses service_role
 * Storage API + transactional DB wipe + Auth Admin deleteUser).
 * If the Edge Function is not deployed/reachable, safely falls back to checking
 * eligibility, deleting all avatar files via owner-scoped Storage RLS, and calling
 * the `delete_my_account` Postgres RPC.
 */
export async function deleteUserAccount(params: {
  userId: string;
  avatarUrl?: string | null;
}): Promise<void> {
  const invokeResult =
    typeof supabase.functions?.invoke === 'function'
      ? await supabase.functions.invoke('delete-account', { method: 'POST' })
      : { data: null, error: { name: 'FunctionsFetchError', message: 'Edge functions unavailable' } };

  if (!invokeResult.error) {
    return;
  }

  const parsed = await parseEdgeError(invokeResult.error);

  if (
    parsed.statusCode === 409 ||
    parsed.payload?.code === 'LINKED_CLIENTS_EXIST' ||
    parsed.message.toLowerCase().includes('unlink all clients')
  ) {
    throw new AccountDeletionBlockedError(
      parsed.message || 'You must unlink all clients before deleting your account.',
      parsed.payload
    );
  }

  if (!parsed.shouldFallback) {
    throw new Error(parsed.message);
  }

  // Fallback path when Edge Function is not deployed yet:
  // 1. Check eligibility first so avatars are never deleted for blocked trainers
  const status = await fetchAccountDeletionStatus();
  if (!status.can_delete) {
    throw new AccountDeletionBlockedError(
      status.reason || 'You must unlink all clients before deleting your account.',
      status
    );
  }

  // 2. Delete all avatar files under the user's storage folder via Storage API
  await deleteAllUserAvatars(params.userId, params.avatarUrl);

  // 3. Atomically verify guard, purge all database tables, and delete auth.users row
  const { error: rpcError } = await supabase.rpc('delete_my_account');
  if (rpcError) {
    if (
      rpcError.code === 'P0001' ||
      rpcError.message.toLowerCase().includes('unlink all clients')
    ) {
      throw new AccountDeletionBlockedError(
        rpcError.message || 'You must unlink all clients before deleting your account.'
      );
    }
    throw new Error(rpcError.message || 'Failed to delete account.');
  }
}
