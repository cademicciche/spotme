import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  fromMock,
  rpcMock,
  channelMock,
  removeChannelMock,
  playRestCompleteDingMock,
  unlockRestTimerAudioMock,
  toastInfoMock,
} = vi.hoisted(() => ({
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
  channelMock: vi.fn(),
  removeChannelMock: vi.fn(),
  playRestCompleteDingMock: vi.fn(() => true),
  unlockRestTimerAudioMock: vi.fn(),
  toastInfoMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
    channel: channelMock,
    removeChannel: removeChannelMock,
    functions: {
      invoke: vi.fn(() => Promise.resolve({ data: null, error: null })),
    },
  },
  isSupabaseConfigured: true,
  getAppOrigin: () => 'http://localhost:5173',
}));

vi.mock('@/lib/restTimerAudio', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/restTimerAudio')>();
  return {
    ...actual,
    playRestCompleteDing: playRestCompleteDingMock,
    unlockRestTimerAudio: unlockRestTimerAudioMock,
  };
});

vi.mock('sonner', () => ({
  toast: {
    info: toastInfoMock,
    success: vi.fn(),
    error: vi.fn(),
  },
}));

import { DeviceModeProvider } from '@/hooks/useDeviceMode';
import { WorkoutLoggerPage } from '@/features/workouts/WorkoutLoggerPage';
import { resetAllStores, useWorkoutSessionsStore } from '@/stores';
import type { Profile, WorkoutSession } from '@/types/database';

const mockTrainer: Profile = {
  id: 'trainer-1',
  role: 'trainer',
  email: 'coach@spotme.fit',
  full_name: 'Alex Coach',
  avatar_url: null,
  bio: '',
  goals: '',
  timezone: 'America/New_York',
  preferred_unit: 'lb',
  height_cm: null,
  onboarding_completed: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const mockClient: Profile = {
  id: 'client-1',
  role: 'client',
  email: 'jordan@spotme.fit',
  full_name: 'Jordan Rivera',
  avatar_url: null,
  bio: '',
  goals: 'Squat 315 lb',
  timezone: 'America/New_York',
  preferred_unit: 'lb',
  height_cm: null,
  onboarding_completed: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

let currentProfile: Profile = mockClient;

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    profile: currentProfile,
    signOut: vi.fn().mockResolvedValue(undefined),
  }),
}));

function makeChannelMock() {
  const pgListeners: Array<{
    filter: { table: string; event: string; filter?: string };
    cb: (payload: Record<string, unknown>) => void;
  }> = [];
  const bcListeners: Array<{
    event: string;
    cb: (msg: { payload: Record<string, unknown> }) => void;
  }> = [];
  const ch = {
    on: vi.fn(
      (
        type: string,
        filter: { table?: string; event: string; filter?: string },
        cb: (payload: Record<string, unknown>) => void
      ) => {
        if (type === 'broadcast') {
          bcListeners.push({
            event: filter.event,
            cb: cb as unknown as (msg: { payload: Record<string, unknown> }) => void,
          });
        } else {
          pgListeners.push({
            filter: { table: filter.table ?? '', event: filter.event, filter: filter.filter },
            cb,
          });
        }
        return ch;
      }
    ),
    send: vi.fn().mockResolvedValue('ok'),
    subscribe: vi.fn((cb?: (status: string) => void) => {
      cb?.('SUBSCRIBED');
      return ch;
    }),
  };
  return {
    channel: ch,
    emitPg(table: string, eventType: 'INSERT' | 'UPDATE' | 'DELETE', payload: { new?: unknown; old?: unknown }) {
      for (const l of pgListeners) {
        if (l.filter.table === table) {
          l.cb({ eventType, ...payload });
        }
      }
    },
    emitBroadcast(event: string, payload: Record<string, unknown>) {
      for (const l of bcListeners) {
        if (l.event === event) {
          l.cb({ payload });
        }
      }
    },
  };
}

function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 'sess-rest-1',
    client_id: 'client-1',
    trainer_id: 'trainer-1',
    plan_assignment_id: 'assign-1',
    plan_version_id: 'ver-1',
    plan_day_id: 'day-1',
    title: 'Strength Session',
    scheduled_date: '2026-12-27',
    status: 'in_progress',
    session_mode: 'trainer_led',
    prescription_snapshot: {},
    started_at: new Date(Date.now() - 60_000).toISOString(),
    completed_at: null,
    rest_timer_ends_at: null,
    duration_seconds: null,
    total_volume_kg: 0,
    total_working_sets: 0,
    total_reps: 0,
    client_notes: '',
    last_synced_at: '2026-12-27T10:00:00Z',
    created_at: '2026-12-27T10:00:00Z',
    updated_at: '2026-12-27T10:00:00Z',
    client: mockClient,
    trainer: { id: 'trainer-1', full_name: 'Alex Coach', avatar_url: null },
    workout_exercises: [
      {
        id: 'we-1',
        session_id: 'sess-rest-1',
        exercise_id: 'ex-1',
        exercise_name: 'Barbell Squat',
        measurement_type: 'weight_reps',
        sort_order: 0,
        superset_group: null,
        prescribed_sets: 3,
        prescribed_warmup_sets: 0,
        prescribed_rep_min: 5,
        prescribed_rep_max: 5,
        prescribed_weight_kg: 100,
        prescribed_duration_sec: null,
        prescribed_distance_m: null,
        prescribed_rest_seconds: 60,
        prescribed_tempo: null,
        prescribed_notes: '',
        is_skipped: false,
        client_notes: '',
        workout_sets: [
          {
            id: 'set-1',
            workout_exercise_id: 'we-1',
            session_id: 'sess-rest-1',
            set_number: 1,
            set_type: 'working',
            prescribed_reps: '5',
            prescribed_weight_kg: 100,
            prescribed_duration_sec: null,
            prescribed_distance_m: null,
            actual_weight_kg: null,
            actual_reps: null,
            actual_duration_sec: null,
            actual_distance_m: null,
            rpe: null,
            rir: null,
            is_completed: false,
            completed_at: null,
            is_pr: false,
            notes: '',
            updated_at: '2026-12-27T10:00:00Z',
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('Trainer-led synced rest timer & completion notification ding', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T12:00:00.000Z'));
    vi.clearAllMocks();
    localStorage.clear();
    resetAllStores();
    currentProfile = mockClient;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows a read-only rest timer clock to the client on trainer-led sessions (desktop & mobile) without +15s or Skip controls', () => {
    currentProfile = mockClient;
    const liveChannel = makeChannelMock();
    channelMock.mockReturnValue(liveChannel.channel);

    const endsAt = new Date(Date.now() + 90_000).toISOString();
    const liveSession = makeSession({
      session_mode: 'trainer_led',
      rest_timer_ends_at: endsAt,
    });

    useWorkoutSessionsStore.setState({
      byId: { 'sess-rest-1': liveSession },
      fetchSessionById: vi.fn().mockResolvedValue(liveSession),
      fetchPreviousExercisePerformance: vi.fn().mockResolvedValue({}),
    });

    // Desktop view
    const { unmount } = render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/client/workouts/log/sess-rest-1']}>
          <Routes>
            <Route path="/client/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    const desktopTimer = screen.getByRole('status', { name: 'Rest timer' });
    expect(desktopTimer).toBeInTheDocument();
    expect(within(desktopTimer).getByText('Rest Timer')).toBeInTheDocument();
    expect(within(desktopTimer).getByText('1:30')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+15s/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Skip$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Start rest timer/i })).not.toBeInTheDocument();
    unmount();

    // Mobile view
    render(
      <DeviceModeProvider forceMobile={true}>
        <MemoryRouter initialEntries={['/client/workouts/log/sess-rest-1']}>
          <Routes>
            <Route path="/client/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    const mobileTimer = screen.getByRole('status', { name: 'Rest timer' });
    expect(mobileTimer).toBeInTheDocument();
    expect(within(mobileTimer).getByText('1:30')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+15s/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Skip$/i })).not.toBeInTheDocument();
  });

  it('syncs trainer rest timer start, +15s, and natural completion ding to the client via Realtime', () => {
    currentProfile = mockClient;
    const liveChannel = makeChannelMock();
    channelMock.mockReturnValue(liveChannel.channel);

    const liveSession = makeSession({
      id: 'sess-sync-1',
      session_mode: 'trainer_led',
      rest_timer_ends_at: null,
    });

    useWorkoutSessionsStore.setState({
      byId: { 'sess-sync-1': liveSession },
      fetchSessionById: vi.fn().mockResolvedValue(liveSession),
      fetchPreviousExercisePerformance: vi.fn().mockResolvedValue({}),
    });

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/client/workouts/log/sess-sync-1']}>
          <Routes>
            <Route path="/client/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    expect(screen.queryByRole('status', { name: 'Rest timer' })).not.toBeInTheDocument();

    // Trainer starts a 10s rest timer via Broadcast
    act(() => {
      liveChannel.emitBroadcast('rest_timer_updated', {
        id: 'sess-sync-1',
        rest_timer_ends_at: new Date(Date.now() + 10_000).toISOString(),
      });
    });

    expect(screen.getByRole('status', { name: 'Rest timer' })).toHaveTextContent('0:10');

    // Advance 4 seconds -> 0:06 remaining
    act(() => {
      vi.advanceTimersByTime(4_000);
    });
    expect(screen.getByRole('status', { name: 'Rest timer' })).toHaveTextContent('0:06');
    expect(playRestCompleteDingMock).not.toHaveBeenCalled();

    // Trainer adds +15s via Postgres Changes update -> 0:21 remaining
    act(() => {
      liveChannel.emitPg('workout_sessions', 'UPDATE', {
        new: {
          id: 'sess-sync-1',
          rest_timer_ends_at: new Date(Date.now() + 21_000).toISOString(),
        },
      });
    });
    expect(screen.getByRole('status', { name: 'Rest timer' })).toHaveTextContent('0:21');

    // Advance full remaining 21 seconds -> rest completes, banner hides, ding plays ONCE
    act(() => {
      vi.advanceTimersByTime(21_000);
    });

    expect(screen.queryByRole('status', { name: 'Rest timer' })).not.toBeInTheDocument();
    expect(playRestCompleteDingMock).toHaveBeenCalledTimes(1);
    expect(toastInfoMock).toHaveBeenCalledWith('Rest complete — ready for your next set!');

    // Advancing further does not replay the ding
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(playRestCompleteDingMock).toHaveBeenCalledTimes(1);
  });

  it('hides client rest timer without playing a ding when trainer skips or finishes the session, or when loaded expired', () => {
    currentProfile = mockClient;
    const liveChannel = makeChannelMock();
    channelMock.mockReturnValue(liveChannel.channel);

    // 1. Loaded with already-expired rest timer -> hidden and NO ding
    const expiredSession = makeSession({
      id: 'sess-skip-1',
      session_mode: 'trainer_led',
      rest_timer_ends_at: new Date(Date.now() - 5_000).toISOString(),
    });

    useWorkoutSessionsStore.setState({
      byId: { 'sess-skip-1': expiredSession },
      fetchSessionById: vi.fn().mockResolvedValue(expiredSession),
      fetchPreviousExercisePerformance: vi.fn().mockResolvedValue({}),
    });

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/client/workouts/log/sess-skip-1']}>
          <Routes>
            <Route path="/client/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    expect(screen.queryByRole('status', { name: 'Rest timer' })).not.toBeInTheDocument();
    expect(playRestCompleteDingMock).not.toHaveBeenCalled();

    // 2. Trainer starts a 30s timer, then clicks Skip -> hidden and NO ding
    act(() => {
      liveChannel.emitBroadcast('rest_timer_updated', {
        id: 'sess-skip-1',
        rest_timer_ends_at: new Date(Date.now() + 30_000).toISOString(),
      });
    });
    expect(screen.getByRole('status', { name: 'Rest timer' })).toHaveTextContent('0:30');

    act(() => {
      liveChannel.emitBroadcast('rest_timer_updated', {
        id: 'sess-skip-1',
        rest_timer_ends_at: null,
      });
    });
    expect(screen.queryByRole('status', { name: 'Rest timer' })).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(35_000);
    });
    expect(playRestCompleteDingMock).not.toHaveBeenCalled();
  });

  it('broadcasts and persists rest timer updates when trainer logs a set, adds +15s, or skips, and plays ding on completion', async () => {
    currentProfile = mockTrainer;
    const trainerChannel = makeChannelMock();
    channelMock.mockReturnValue(trainerChannel.channel);

    const updateEqMock = vi.fn().mockResolvedValue({ data: null, error: null });
    const updateSessionMock = vi.fn(() => ({ eq: updateEqMock }));
    const updateSetSelectMock = vi.fn(() => ({
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: 'set-1', workout_exercise_id: 'we-1' },
        error: null,
      }),
    }));
    const updateSetMock = vi.fn(() => ({
      eq: vi.fn(() => ({ select: updateSetSelectMock })),
    }));
    fromMock.mockImplementation((table: string) => {
      if (table === 'workout_sessions') return { update: updateSessionMock };
      if (table === 'workout_sets') return { update: updateSetMock };
      return {};
    });

    const trainerSession = makeSession({
      id: 'sess-trainer-bc',
      session_mode: 'trainer_led',
      rest_timer_ends_at: null,
    });

    useWorkoutSessionsStore.setState({
      byId: { 'sess-trainer-bc': trainerSession },
      fetchSessionById: vi.fn().mockResolvedValue(trainerSession),
      fetchPreviousExercisePerformance: vi.fn().mockResolvedValue({}),
    });

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/trainer/workouts/log/sess-trainer-bc']}>
          <Routes>
            <Route path="/trainer/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    // Trainer completes Set #1 (prescribed 60s rest)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Complete set 1/i }));
    });

    const timerBanner = screen.getByRole('status', { name: 'Rest timer' });
    expect(within(timerBanner).getByText('1:00')).toBeInTheDocument();
    expect(within(timerBanner).getByRole('button', { name: '+15s' })).toBeInTheDocument();
    expect(within(timerBanner).getByRole('button', { name: 'Skip' })).toBeInTheDocument();

    // Broadcast was sent with rest_timer_ends_at 60s in the future
    expect(trainerChannel.channel.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'broadcast',
        event: 'rest_timer_updated',
        payload: expect.objectContaining({
          id: 'sess-trainer-bc',
          rest_timer_ends_at: new Date(Date.now() + 60_000).toISOString(),
        }),
      })
    );
    expect(updateSessionMock).toHaveBeenCalledWith({
      rest_timer_ends_at: new Date(Date.now() + 60_000).toISOString(),
    });

    // Trainer clicks +15s -> 1:15
    await act(async () => {
      fireEvent.click(within(timerBanner).getByRole('button', { name: '+15s' }));
    });
    expect(within(timerBanner).getByText('1:15')).toBeInTheDocument();

    // Advance 75 seconds -> natural completion triggers ding ONCE
    act(() => {
      vi.advanceTimersByTime(75_000);
    });
    expect(screen.queryByRole('status', { name: 'Rest timer' })).not.toBeInTheDocument();
    expect(playRestCompleteDingMock).toHaveBeenCalledTimes(1);

    // Trainer starts manual rest and skips -> broadcasts null and does NOT ding again
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Rest \(60s\)/i }));
    });
    const manualTimerBanner = screen.getByRole('status', { name: 'Rest timer' });
    expect(manualTimerBanner).toHaveTextContent('1:00');
    await act(async () => {
      fireEvent.click(within(manualTimerBanner).getByRole('button', { name: 'Skip' }));
    });
    expect(screen.queryByRole('status', { name: 'Rest timer' })).not.toBeInTheDocument();
    expect(trainerChannel.channel.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'broadcast',
        event: 'rest_timer_updated',
        payload: { id: 'sess-trainer-bc', rest_timer_ends_at: null },
      })
    );
    act(() => {
      vi.advanceTimersByTime(65_000);
    });
    expect(playRestCompleteDingMock).toHaveBeenCalledTimes(1);
  });

  it('plays the completion ding on solo client-only sessions while preserving +15s and Skip controls', async () => {
    currentProfile = mockClient;
    const soloSession = makeSession({
      id: 'sess-solo-1',
      session_mode: 'client_only',
      rest_timer_ends_at: null,
    });

    useWorkoutSessionsStore.setState({
      byId: { 'sess-solo-1': soloSession },
      fetchSessionById: vi.fn().mockResolvedValue(soloSession),
      fetchPreviousExercisePerformance: vi.fn().mockResolvedValue({}),
    });

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/client/workouts/log/sess-solo-1']}>
          <Routes>
            <Route path="/client/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /Rest \(60s\)/i }));
    const timerBanner = screen.getByRole('status', { name: 'Rest timer' });
    expect(within(timerBanner).getByText('1:00')).toBeInTheDocument();
    expect(within(timerBanner).getByRole('button', { name: '+15s' })).toBeInTheDocument();
    expect(within(timerBanner).getByRole('button', { name: 'Skip' })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(playRestCompleteDingMock).toHaveBeenCalledTimes(1);
  });
});

describe('restTimerAudio Web Audio synthesis', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates oscillators and gain ramps on AudioContext and safely no-ops when unsupported', async () => {
    const audioMod = await vi.importActual<typeof import('@/lib/restTimerAudio')>(
      '@/lib/restTimerAudio'
    );
    audioMod.resetRestTimerAudioForTests();

    const oscStart = vi.fn();
    const oscStop = vi.fn();
    const oscConnect = vi.fn();
    const gainConnect = vi.fn();
    const setValueAtTime = vi.fn();
    const linearRampToValueAtTime = vi.fn();
    const exponentialRampToValueAtTime = vi.fn();
    const resumeMock = vi.fn().mockResolvedValue(undefined);

    class FakeAudioContext {
      state: AudioContextState = 'running';
      currentTime = 1.0;
      destination = {} as AudioDestinationNode;
      resume = resumeMock;
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime },
          connect: oscConnect,
          start: oscStart,
          stop: oscStop,
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime,
            linearRampToValueAtTime,
            exponentialRampToValueAtTime,
          },
          connect: gainConnect,
        };
      }
    }

    vi.stubGlobal('AudioContext', FakeAudioContext);

    const played = audioMod.playRestCompleteDing();
    expect(played).toBe(true);
    expect(oscStart).toHaveBeenCalledTimes(4);
    expect(oscStop).toHaveBeenCalledTimes(4);
    expect(gainConnect).toHaveBeenCalledTimes(4);

    // Unsupported environment -> returns false without throwing
    audioMod.resetRestTimerAudioForTests();
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    expect(audioMod.playRestCompleteDing()).toBe(false);
  });
});
