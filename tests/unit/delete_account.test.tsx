import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  rpcMock,
  functionsInvokeMock,
  storageListMock,
  storageRemoveMock,
  storageFromMock,
  fromMock,
  toastSuccessMock,
  toastErrorMock,
  deleteAccountMock,
  refreshProfileMock,
  signOutMock,
} = vi.hoisted(() => {
  const storageListMock = vi.fn();
  const storageRemoveMock = vi.fn();
  const storageFromMock = vi.fn(() => ({
    list: storageListMock,
    remove: storageRemoveMock,
  }));
  return {
    rpcMock: vi.fn(),
    functionsInvokeMock: vi.fn(),
    storageListMock,
    storageRemoveMock,
    storageFromMock,
    fromMock: vi.fn(),
    toastSuccessMock: vi.fn(),
    toastErrorMock: vi.fn(),
    deleteAccountMock: vi.fn(),
    refreshProfileMock: vi.fn(),
    signOutMock: vi.fn(),
  };
});

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: rpcMock,
    functions: {
      invoke: functionsInvokeMock,
    },
    storage: {
      from: storageFromMock,
    },
    from: fromMock,
  },
  isSupabaseConfigured: true,
  getAppOrigin: () => 'http://localhost:5173',
}));

vi.mock('sonner', () => ({
  toast: {
    success: toastSuccessMock,
    error: toastErrorMock,
  },
}));

import {
  AccountDeletionBlockedError,
  deleteUserAccount,
  fetchAccountDeletionStatus,
} from '@/lib/accountDeletion';
import { AVATAR_BUCKET, deleteAllUserAvatars } from '@/lib/avatars';
import { clearOfflineQueue, enqueueSetUpdate, loadOfflineQueue } from '@/lib/offlineQueue';
import { SettingsAndProfilePage } from '@/pages/SettingsAndProfilePage';
import { TrainerClientsPage } from '@/features/clients/TrainerClientsPage';
import { useClientInvitationsStore, useTrainerClientsStore } from '@/stores';
import type { Profile, TrainerClient } from '@/types/database';

const trainerProfile: Profile = {
  id: 'trainer-1',
  role: 'trainer',
  email: 'coach@spotme.app',
  full_name: 'Alex Coach',
  avatar_url: 'https://demo.supabase.co/storage/v1/object/public/avatars/trainer-1/photo.webp',
  bio: 'Strength coach',
  goals: '',
  timezone: 'America/New_York',
  preferred_unit: 'lb',
  height_cm: null,
  onboarding_completed: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const clientProfile: Profile = {
  id: 'client-1',
  role: 'client',
  email: 'jordan@spotme.app',
  full_name: 'Jordan Lee',
  avatar_url: 'https://demo.supabase.co/storage/v1/object/public/avatars/client-1/avatar.webp',
  bio: '',
  goals: 'Run a 5K',
  timezone: 'America/New_York',
  preferred_unit: 'lb',
  height_cm: null,
  onboarding_completed: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

let activeProfile: Profile = clientProfile;

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    profile: activeProfile,
    refreshProfile: refreshProfileMock,
    signOut: signOutMock,
    deleteAccount: deleteAccountMock,
  }),
}));

vi.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    theme: 'light',
    setTheme: vi.fn(),
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  activeProfile = clientProfile;
  useTrainerClientsStore.getState().reset();
  useClientInvitationsStore.getState().reset();
  clearOfflineQueue();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('deleteAllUserAvatars', () => {
  it('recursively lists and deletes all avatar files in the user folder and ignores foreign URLs', async () => {
    storageListMock
      .mockResolvedValueOnce({
        data: [
          { id: 'f-1', name: 'old.webp' },
          { id: null, name: 'nested' },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [{ id: 'f-2', name: 'extra.jpg' }],
        error: null,
      });
    storageRemoveMock.mockResolvedValue({ data: [], error: null });

    const count = await deleteAllUserAvatars(
      'user-1',
      'https://demo.supabase.co/storage/v1/object/public/avatars/other-user/nope.webp'
    );

    expect(storageFromMock).toHaveBeenCalledWith(AVATAR_BUCKET);
    expect(count).toBe(2);
    expect(storageRemoveMock).toHaveBeenCalledWith([
      'user-1/old.webp',
      'user-1/nested/extra.jpg',
    ]);
  });

  it('includes current scoped avatar URL if missing from list and skips remove when empty', async () => {
    storageListMock.mockResolvedValueOnce({ data: [], error: null });
    storageRemoveMock.mockResolvedValue({ data: [], error: null });

    const countWithUrl = await deleteAllUserAvatars(
      'user-1',
      'https://demo.supabase.co/storage/v1/object/public/avatars/user-1/current.webp'
    );
    expect(countWithUrl).toBe(1);
    expect(storageRemoveMock).toHaveBeenCalledWith(['user-1/current.webp']);

    storageRemoveMock.mockClear();
    storageListMock.mockResolvedValueOnce({ data: [], error: null });
    const countEmpty = await deleteAllUserAvatars('user-1', null);
    expect(countEmpty).toBe(0);
    expect(storageRemoveMock).not.toHaveBeenCalled();
  });
});

describe('accountDeletion service', () => {
  it('fetches structured deletion eligibility status via RPC', async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        can_delete: false,
        role: 'trainer',
        linked_client_count: 2,
        active_client_count: 1,
        paused_client_count: 1,
        reason: 'You must unlink all clients before deleting your account.',
      },
      error: null,
    });

    const status = await fetchAccountDeletionStatus();
    expect(rpcMock).toHaveBeenCalledWith('get_account_deletion_status');
    expect(status).toEqual({
      can_delete: false,
      role: 'trainer',
      linked_client_count: 2,
      active_client_count: 1,
      paused_client_count: 1,
      reason: 'You must unlink all clients before deleting your account.',
    });
  });

  it('uses delete-account Edge Function as the primary deletion path', async () => {
    functionsInvokeMock.mockResolvedValueOnce({
      data: { deleted: true },
      error: null,
    });

    await deleteUserAccount({
      userId: 'client-1',
      avatarUrl: clientProfile.avatar_url,
    });

    expect(functionsInvokeMock).toHaveBeenCalledWith('delete-account', { method: 'POST' });
    expect(rpcMock).not.toHaveBeenCalled();
    expect(storageRemoveMock).not.toHaveBeenCalled();
  });

  it('throws AccountDeletionBlockedError on 409 from Edge Function without touching storage', async () => {
    const response = new Response(
      JSON.stringify({
        error: 'You must unlink all clients before deleting your account.',
        code: 'LINKED_CLIENTS_EXIST',
        linked_client_count: 2,
        active_client_count: 1,
        paused_client_count: 1,
      }),
      { status: 409, headers: { 'Content-Type': 'application/json' } }
    );

    functionsInvokeMock.mockResolvedValueOnce({
      data: null,
      error: {
        name: 'FunctionsHttpError',
        message: 'Edge Function returned a non-2xx status code',
        context: response,
      },
    });

    await expect(
      deleteUserAccount({ userId: 'trainer-1', avatarUrl: trainerProfile.avatar_url })
    ).rejects.toThrow(AccountDeletionBlockedError);

    expect(storageListMock).not.toHaveBeenCalled();
    expect(storageRemoveMock).not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it('falls back safely when Edge Function is unreachable: blocks trainer with clients before touching storage', async () => {
    functionsInvokeMock.mockResolvedValueOnce({
      data: null,
      error: {
        name: 'FunctionsFetchError',
        message: 'Failed to send a request to the Edge Function',
      },
    });
    rpcMock.mockResolvedValueOnce({
      data: {
        can_delete: false,
        role: 'trainer',
        linked_client_count: 1,
        active_client_count: 1,
        paused_client_count: 0,
        reason: 'You must unlink all clients before deleting your account.',
      },
      error: null,
    });

    await expect(
      deleteUserAccount({ userId: 'trainer-1', avatarUrl: trainerProfile.avatar_url })
    ).rejects.toThrow(AccountDeletionBlockedError);

    expect(rpcMock).toHaveBeenCalledWith('get_account_deletion_status');
    expect(rpcMock).not.toHaveBeenCalledWith('delete_my_account');
    expect(storageListMock).not.toHaveBeenCalled();
    expect(storageRemoveMock).not.toHaveBeenCalled();
  });

  it('falls back safely when Edge Function is unreachable: wipes avatars then calls delete_my_account', async () => {
    functionsInvokeMock.mockResolvedValueOnce({
      data: null,
      error: {
        name: 'FunctionsFetchError',
        message: 'Failed to send a request to the Edge Function',
      },
    });
    rpcMock
      .mockResolvedValueOnce({
        data: {
          can_delete: true,
          role: 'client',
          linked_client_count: 0,
          active_client_count: 0,
          paused_client_count: 0,
          reason: null,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { deleted_user_id: 'client-1', auth_deleted: true },
        error: null,
      });

    storageListMock.mockResolvedValueOnce({
      data: [{ id: 'a-1', name: 'avatar.webp' }],
      error: null,
    });
    storageRemoveMock.mockResolvedValueOnce({ data: [], error: null });

    await deleteUserAccount({
      userId: 'client-1',
      avatarUrl: clientProfile.avatar_url,
    });

    expect(storageRemoveMock).toHaveBeenCalledWith(['client-1/avatar.webp']);
    expect(rpcMock).toHaveBeenNthCalledWith(1, 'get_account_deletion_status');
    expect(rpcMock).toHaveBeenNthCalledWith(2, 'delete_my_account');
  });

  it('clearOfflineQueue wipes local queued workout edits', () => {
    enqueueSetUpdate({ id: 'set-1', sessionId: 'sess-1', patch: { actual_reps: 8 } });
    expect(loadOfflineQueue()).toHaveLength(1);
    clearOfflineQueue();
    expect(loadOfflineQueue()).toHaveLength(0);
  });
});

describe('SettingsAndProfilePage delete account UI', () => {
  it('allows a client to confirm with DELETE and permanently delete their account', async () => {
    const user = userEvent.setup();
    activeProfile = clientProfile;
    rpcMock.mockResolvedValueOnce({
      data: {
        can_delete: true,
        role: 'client',
        linked_client_count: 0,
        active_client_count: 0,
        paused_client_count: 0,
        reason: null,
      },
      error: null,
    });
    deleteAccountMock.mockResolvedValueOnce(undefined);

    render(
      <MemoryRouter initialEntries={['/client/profile']}>
        <Routes>
          <Route path="/client/profile" element={<SettingsAndProfilePage />} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /delete account/i }));

    const dialog = await screen.findByRole('dialog');
    const confirmButton = await within(dialog).findByRole('button', {
      name: /permanently delete account/i,
    });
    expect(confirmButton).toBeDisabled();

    const confirmInput = within(dialog).getByLabelText(/type delete to confirm/i);
    await user.type(confirmInput, 'DELETE');
    expect(confirmButton).toBeEnabled();

    await user.click(confirmButton);

    await waitFor(() => {
      expect(deleteAccountMock).toHaveBeenCalledTimes(1);
    });
    expect(toastSuccessMock).toHaveBeenCalledWith(
      'Your account and data have been permanently deleted'
    );
    expect(await screen.findByText('Login Page')).toBeInTheDocument();
  });

  it('blocks a trainer with linked clients and directs them to manage clients', async () => {
    const user = userEvent.setup();
    activeProfile = trainerProfile;
    rpcMock.mockResolvedValueOnce({
      data: {
        can_delete: false,
        role: 'trainer',
        linked_client_count: 2,
        active_client_count: 1,
        paused_client_count: 1,
        reason: 'You must unlink all clients before deleting your account.',
      },
      error: null,
    });

    render(
      <MemoryRouter initialEntries={['/trainer/settings']}>
        <Routes>
          <Route path="/trainer/settings" element={<SettingsAndProfilePage />} />
          <Route path="/trainer/clients" element={<div>Trainer Clients Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /delete account/i }));

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText(/you currently have 2 linked clients \(1 active, 1 paused\)/i)
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: /permanently delete account/i })
    ).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /manage clients/i }));
    expect(await screen.findByText('Trainer Clients Page')).toBeInTheDocument();
  });

  it('allows a trainer with zero linked clients to delete their account', async () => {
    const user = userEvent.setup();
    activeProfile = trainerProfile;
    rpcMock.mockResolvedValueOnce({
      data: {
        can_delete: true,
        role: 'trainer',
        linked_client_count: 0,
        active_client_count: 0,
        paused_client_count: 0,
        reason: null,
      },
      error: null,
    });
    deleteAccountMock.mockResolvedValueOnce(undefined);

    render(
      <MemoryRouter initialEntries={['/trainer/settings']}>
        <Routes>
          <Route path="/trainer/settings" element={<SettingsAndProfilePage />} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /delete account/i }));
    const dialog = await screen.findByRole('dialog');

    const confirmInput = await within(dialog).findByLabelText(/type delete to confirm/i);
    await user.type(confirmInput, 'DELETE');
    await user.click(within(dialog).getByRole('button', { name: /permanently delete account/i }));

    await waitFor(() => {
      expect(deleteAccountMock).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Login Page')).toBeInTheDocument();
  });

  it('transitions to blocked state if server rejects deletion due to newly linked clients', async () => {
    const user = userEvent.setup();
    activeProfile = trainerProfile;
    rpcMock.mockResolvedValueOnce({
      data: {
        can_delete: true,
        role: 'trainer',
        linked_client_count: 0,
        active_client_count: 0,
        paused_client_count: 0,
        reason: null,
      },
      error: null,
    });
    deleteAccountMock.mockRejectedValueOnce(
      new AccountDeletionBlockedError(
        'You must unlink all clients before deleting your account.',
        {
          linked_client_count: 1,
          active_client_count: 1,
          paused_client_count: 0,
        }
      )
    );

    render(
      <MemoryRouter initialEntries={['/trainer/settings']}>
        <Routes>
          <Route path="/trainer/settings" element={<SettingsAndProfilePage />} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /delete account/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      await within(dialog).findByLabelText(/type delete to confirm/i),
      'DELETE'
    );
    await user.click(within(dialog).getByRole('button', { name: /permanently delete account/i }));

    expect(
      await within(dialog).findByText(/you currently have 1 linked client \(1 active\)/i)
    ).toBeInTheDocument();
  });
});

describe('TrainerClientsPage direct unlinking', () => {
  it('allows trainers to unlink paused clients directly from the clients directory', async () => {
    const user = userEvent.setup();
    activeProfile = trainerProfile;

    const pausedRel: TrainerClient = {
      id: 'rel-paused',
      trainer_id: 'trainer-1',
      client_id: 'client-paused',
      status: 'paused',
      started_at: '2026-12-01T00:00:00Z',
      ended_at: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-10T00:00:00Z',
    };

    useTrainerClientsStore.setState({
      byId: { [pausedRel.id]: pausedRel },
      idsByTrainerId: { 'trainer-1': [pausedRel.id] },
      activeCountByTrainerId: { 'trainer-1': 0 },
      loading: false,
    });

    vi.spyOn(useTrainerClientsStore.getState(), 'fetchByTrainer').mockResolvedValue([pausedRel]);
    vi.spyOn(useClientInvitationsStore.getState(), 'fetchByTrainer').mockResolvedValue([]);
    const updateSpy = vi
      .spyOn(useTrainerClientsStore.getState(), 'updateRelationshipStatus')
      .mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/trainer/clients?status=paused']}>
        <Routes>
          <Route path="/trainer/clients" element={<TrainerClientsPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Paused Client')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /unlink/i }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /unlink client/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('trainer-1', 'client-paused', 'ended');
    });
    expect(toastSuccessMock).toHaveBeenCalledWith('Client unlinked');
  });
});
