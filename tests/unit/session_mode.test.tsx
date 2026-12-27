import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, rpcMock, channelMock, removeChannelMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
  channelMock: vi.fn(),
  removeChannelMock: vi.fn(),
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

import { DeviceModeProvider } from '@/hooks/useDeviceMode';
import { ClientHomePage } from '@/features/workouts/ClientHomePage';
import { ClientWorkoutsPage } from '@/features/workouts/ClientWorkoutsPage';
import { WorkoutLoggerPage } from '@/features/workouts/WorkoutLoggerPage';
import { TrainerClientDetailPage } from '@/features/clients/TrainerClientDetailPage';
import {
  canUserLogSession,
  canUserStartDay,
  resolvePlanDaySessionMode,
} from '@/lib/sessionMode';
import {
  resetAllStores,
  useAppointmentsStore,
  usePlanAssignmentsStore,
  useTrainerClientsStore,
  useTrainerNotesStore,
  useWorkoutFeedbackStore,
  useWorkoutPlansStore,
  useWorkoutSessionsStore,
} from '@/stores';
import type { PlanAssignment, PlanDay, Profile, TrainerClient, WorkoutSession } from '@/types/database';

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
  let subscribeStatusCb: ((status: string) => void) | null = null;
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
      subscribeStatusCb = cb ?? null;
      cb?.('SUBSCRIBED');
      return ch;
    }),
  };
  return {
    channel: ch,
    emit(table: string, eventType: 'INSERT' | 'UPDATE' | 'DELETE', payload: { new?: unknown; old?: unknown }) {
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
    emitStatus(status: string) {
      subscribeStatusCb?.(status);
    },
  };
}

function makeBaseSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 'sess-1',
    client_id: 'client-1',
    trainer_id: 'trainer-1',
    plan_assignment_id: 'assign-1',
    plan_version_id: 'ver-1',
    plan_day_id: 'day-trainer',
    title: 'Coach Strength Session',
    scheduled_date: '2026-12-26',
    status: 'in_progress',
    session_mode: 'trainer_led',
    prescription_snapshot: {},
    started_at: new Date(Date.now() - 120_000).toISOString(),
    completed_at: null,
    duration_seconds: null,
    total_volume_kg: 0,
    total_working_sets: 0,
    total_reps: 0,
    client_notes: '',
    last_synced_at: '2026-12-26T10:00:00Z',
    created_at: '2026-12-26T10:00:00Z',
    updated_at: '2026-12-26T10:00:00Z',
    client: mockClient,
    workout_exercises: [
      {
        id: 'we-1',
        session_id: 'sess-1',
        exercise_id: 'ex-1',
        exercise_name: 'Barbell Back Squat',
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
        prescribed_rest_seconds: 120,
        prescribed_tempo: null,
        prescribed_notes: 'Keep chest tall',
        is_skipped: false,
        client_notes: '',
        workout_sets: [
          {
            id: 'set-1',
            workout_exercise_id: 'we-1',
            session_id: 'sess-1',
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
            updated_at: '2026-12-26T10:00:00Z',
          },
        ],
      },
    ],
    ...overrides,
  };
}

const trainerLedDay: PlanDay = {
  id: 'day-trainer',
  plan_version_id: 'ver-1',
  week_number: 1,
  day_of_week: new Date().getDay(),
  day_order: 0,
  name: 'Coach Squat Day',
  notes: '',
  is_rest_day: false,
  session_mode: 'trainer_led',
  plan_exercises: [],
};

const clientOnlyDay: PlanDay = {
  id: 'day-client',
  plan_version_id: 'ver-1',
  week_number: 1,
  day_of_week: (new Date().getDay() + 1) % 7,
  day_order: 1,
  name: 'Solo Conditioning Day',
  notes: '',
  is_rest_day: false,
  session_mode: 'client_only',
  plan_exercises: [],
};

const baseAssignment: PlanAssignment = {
  id: 'assign-1',
  plan_id: 'plan-1',
  plan_version_id: 'ver-1',
  trainer_id: 'trainer-1',
  client_id: 'client-1',
  start_date: '2026-12-20',
  end_date: null,
  status: 'active',
  day_overrides: {},
  notes: '',
  created_at: '2026-12-20T00:00:00Z',
  updated_at: '2026-12-20T00:00:00Z',
  workout_plans: {
    id: 'plan-1',
    trainer_id: 'trainer-1',
    name: 'Hybrid Strength Program',
    description: '',
    duration_weeks: 4,
    schedule_mode: 'weekly',
    is_template: true,
    is_archived: false,
    current_version_id: 'ver-1',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  },
  plan_versions: {
    id: 'ver-1',
    plan_id: 'plan-1',
    version_number: 1,
    change_notes: 'Initial',
    created_by: 'trainer-1',
    created_at: '2026-12-01T00:00:00Z',
  },
};

describe('Trainer-led vs Client-only training sessions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetAllStores();
    currentProfile = mockClient;
    const ch = makeChannelMock();
    channelMock.mockReturnValue(ch.channel);
  });

  it('resolves session modes with assignment overrides and checks role permissions accurately', () => {
    expect(resolvePlanDaySessionMode(baseAssignment, trainerLedDay)).toBe('trainer_led');
    expect(resolvePlanDaySessionMode(baseAssignment, clientOnlyDay)).toBe('client_only');

    const overridden: PlanAssignment = {
      ...baseAssignment,
      day_overrides: { session_modes: { 'day-client': 'trainer_led', 'day-trainer': 'client_only' } },
    };
    expect(resolvePlanDaySessionMode(overridden, clientOnlyDay)).toBe('trainer_led');
    expect(resolvePlanDaySessionMode(overridden, trainerLedDay)).toBe('client_only');

    expect(canUserStartDay('trainer_led', 'trainer')).toBe(true);
    expect(canUserStartDay('trainer_led', 'client')).toBe(false);
    expect(canUserStartDay('client_only', 'client')).toBe(true);
    expect(canUserStartDay('client_only', 'trainer')).toBe(false);

    expect(canUserLogSession({ session_mode: 'trainer_led', status: 'in_progress' }, 'trainer')).toBe(true);
    expect(canUserLogSession({ session_mode: 'trainer_led', status: 'in_progress' }, 'client')).toBe(false);
    expect(canUserLogSession({ session_mode: 'client_only', status: 'in_progress' }, 'client')).toBe(true);
    expect(canUserLogSession({ session_mode: 'client_only', status: 'in_progress' }, 'trainer')).toBe(false);
    expect(canUserLogSession({ session_mode: 'trainer_led', status: 'completed' }, 'trainer')).toBe(false);
  });

  it('prevents client from starting trainer-led workouts while preserving start control on client-only workouts', async () => {
    currentProfile = mockClient;

    usePlanAssignmentsStore.setState({
      byId: { 'assign-1': baseAssignment },
      idsByClientId: { 'client-1': ['assign-1'] },
      fetchByClient: vi.fn().mockResolvedValue([baseAssignment]),
    });
    useWorkoutPlansStore.setState({
      daysByVersionId: { 'ver-1': [trainerLedDay, clientOnlyDay] },
    });
    useWorkoutSessionsStore.setState({
      byId: {},
      idsByQueryKey: { 'client-history:client-1': [], 'client-home:client-1': [] },
      fetchByClient: vi.fn().mockResolvedValue([]),
      fetchRecentPrSets: vi.fn().mockResolvedValue([]),
    });
    useAppointmentsStore.setState({
      fetchByClient: vi.fn().mockResolvedValue([]),
    });
    useWorkoutFeedbackStore.setState({
      fetchByClient: vi.fn().mockResolvedValue([]),
    });

    const { unmount } = render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/client/workouts']}>
          <ClientWorkoutsPage />
        </MemoryRouter>
      </DeviceModeProvider>
    );

    expect(await screen.findByText('Coach Squat Day')).toBeInTheDocument();
    expect(screen.getByText('Trainer starts')).toBeInTheDocument();
    expect(screen.getByText('Solo Conditioning Day')).toBeInTheDocument();
    // Only the client-only day renders a Start button
    const startButtons = screen.getAllByRole('button', { name: /Start/i });
    expect(startButtons).toHaveLength(1);
    unmount();

    // On ClientHomePage, today's day is trainer_led -> no Start Workout button
    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/client']}>
          <ClientHomePage />
        </MemoryRouter>
      </DeviceModeProvider>
    );
    expect(await screen.findByText(/Waiting for trainer to start/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Start Workout/i })).not.toBeInTheDocument();
  });

  it('shows live read-only view for client watching a trainer-led session and applies real-time updates immediately', () => {
    currentProfile = mockClient;
    const liveChannel = makeChannelMock();
    channelMock.mockReturnValue(liveChannel.channel);

    const liveSession = makeBaseSession({ session_mode: 'trainer_led', status: 'in_progress' });
    useWorkoutSessionsStore.setState({
      byId: { 'sess-1': liveSession },
      fetchSessionById: vi.fn().mockResolvedValue(liveSession),
      fetchPreviousExercisePerformance: vi.fn().mockResolvedValue({}),
    });

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/client/workouts/log/sess-1']}>
          <Routes>
            <Route path="/client/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    // Read-only live banner and live badge are shown
    expect(screen.getByText(/Live Trainer-Led Session \(Read-only\)/i)).toBeInTheDocument();
    expect(screen.getByText('Live')).toBeInTheDocument();
    expect(screen.getByText('Barbell Back Squat')).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();

    // Client has ZERO edit inputs or mutation controls
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Finish/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add Set/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Complete set/i })).not.toBeInTheDocument();

    // Simulate trainer logging Set #1 via Supabase Realtime
    act(() => {
      liveChannel.emit('workout_sets', 'UPDATE', {
        new: {
          id: 'set-1',
          workout_exercise_id: 'we-1',
          session_id: 'sess-1',
          set_number: 1,
          set_type: 'working',
          actual_weight_kg: 100,
          actual_reps: 5,
          rpe: 8,
          is_completed: true,
        },
      });
    });

    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(screen.getByText('RPE 8')).toBeInTheDocument();
    expect(screen.getByText('1/1 done')).toBeInTheDocument();

    // Simulate trainer finishing the workout via Supabase Realtime
    act(() => {
      liveChannel.emit('workout_sessions', 'UPDATE', {
        new: {
          id: 'sess-1',
          status: 'completed',
          duration_seconds: 1800,
          total_volume_kg: 500,
          total_working_sets: 1,
          total_reps: 5,
        },
      });
    });

    expect(screen.getByText('Workout Complete')).toBeInTheDocument();
    expect(
      screen.getByText(/Your trainer has completed this session/i)
    ).toBeInTheDocument();
  });

  it('gives trainer full logging controls on a trainer-led session and read-only view on a client-only session', () => {
    currentProfile = mockTrainer;

    const trainerLedSession = makeBaseSession({ session_mode: 'trainer_led', status: 'in_progress' });
    useWorkoutSessionsStore.setState({
      byId: { 'sess-1': trainerLedSession },
      fetchSessionById: vi.fn().mockResolvedValue(trainerLedSession),
      fetchPreviousExercisePerformance: vi.fn().mockResolvedValue({}),
    });

    const { unmount } = render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/trainer/workouts/log/sess-1']}>
          <Routes>
            <Route path="/trainer/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    expect(screen.getByText('Jordan Rivera')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Finish/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Set/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Set 1 weight in lb/i)).toBeInTheDocument();
    unmount();

    // If trainer opens a client_only session, it is strictly read-only
    const clientOnlySession = makeBaseSession({
      id: 'sess-2',
      session_mode: 'client_only',
      status: 'in_progress',
    });
    useWorkoutSessionsStore.setState({
      byId: { 'sess-2': clientOnlySession },
      fetchSessionById: vi.fn().mockResolvedValue(clientOnlySession),
      fetchPreviousExercisePerformance: vi.fn().mockResolvedValue({}),
    });

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/trainer/workouts/log/sess-2']}>
          <Routes>
            <Route path="/trainer/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    expect(screen.getByText(/Client-Only Session \(Read-only\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Finish/i })).not.toBeInTheDocument();
  });

  it('allows trainer to toggle session mode and start trainer-led sessions while preventing starting client-only days', async () => {
    const user = userEvent.setup();
    currentProfile = mockTrainer;

    const rel: TrainerClient = {
      id: 'rel-1',
      trainer_id: 'trainer-1',
      client_id: 'client-1',
      status: 'active',
      started_at: '2026-01-01T00:00:00Z',
      ended_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      client: mockClient,
    };

    const setPlanDaySessionModeMock = vi.fn().mockResolvedValue(undefined);
    const startWorkoutSessionMock = vi.fn().mockResolvedValue('new-sess-1');

    useTrainerClientsStore.setState({
      byId: { 'rel-1': rel },
      fetchRelationship: vi.fn().mockResolvedValue(rel),
    });
    usePlanAssignmentsStore.setState({
      byId: { 'assign-1': baseAssignment },
      idsByClientId: { 'client-1': ['assign-1'] },
      fetchByClient: vi.fn().mockResolvedValue([baseAssignment]),
      setPlanDaySessionMode: setPlanDaySessionModeMock,
    });
    useWorkoutPlansStore.setState({
      daysByVersionId: { 'ver-1': [trainerLedDay, clientOnlyDay] },
    });
    useWorkoutSessionsStore.setState({
      byId: {},
      idsByQueryKey: { 'client-detail:client-1': [] },
      fetchByClient: vi.fn().mockResolvedValue([]),
      startWorkoutSession: startWorkoutSessionMock,
    });
    useAppointmentsStore.setState({
      fetchByClient: vi.fn().mockResolvedValue([]),
    });
    useTrainerNotesStore.setState({
      fetchByTrainerAndClient: vi.fn().mockResolvedValue([]),
    });

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/trainer/clients/client-1?tab=plans']}>
          <Routes>
            <Route path="/trainer/clients/:clientId" element={<TrainerClientDetailPage />} />
            <Route path="/trainer/workouts/log/:sessionId" element={<div>Trainer Live Logger</div>} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    // Wait for profile header to render
    expect(await screen.findByText('Jordan Rivera')).toBeInTheDocument();
    expect(screen.getByText('Coach Squat Day')).toBeInTheDocument();
    expect(screen.getByText('Solo Conditioning Day')).toBeInTheDocument();

    // Only the trainer-led day has a Start Session button; client-only day shows "Client starts"
    const startBtns = screen.getAllByRole('button', { name: /Start Session/i });
    expect(startBtns).toHaveLength(1);
    expect(screen.getByText('Client starts')).toBeInTheDocument();

    // Trainer can switch the client-only day to trainer-led
    const modeSelect = screen.getByLabelText('Session mode for Solo Conditioning Day');
    await user.selectOptions(modeSelect, 'trainer_led');
    expect(setPlanDaySessionModeMock).toHaveBeenCalledWith({
      assignmentId: 'assign-1',
      planDayId: 'day-client',
      sessionMode: 'trainer_led',
    });

    // Clicking Start Session on trainer-led day calls startWorkoutSession and navigates to trainer logger
    await user.click(startBtns[0]);
    expect(startWorkoutSessionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        plan_assignment_id: 'assign-1',
        plan_day_id: 'day-trainer',
      })
    );
    expect(await screen.findByText('Trainer Live Logger')).toBeInTheDocument();
  });

  it('displays a dedicated live trainer-led session block on ClientHomePage (desktop and mobile) when trainer is in an active session', async () => {
    currentProfile = mockClient;
    const activeTrainerSession = makeBaseSession({
      id: 'sess-live-home',
      title: 'Day 1 — Push',
      session_mode: 'trainer_led',
      status: 'in_progress',
      trainer: { id: 'trainer-1', full_name: 'Jane Doe', avatar_url: null },
    });

    usePlanAssignmentsStore.setState({
      byId: { 'assign-1': baseAssignment },
      idsByClientId: { 'client-1': ['assign-1'] },
      fetchByClient: vi.fn().mockResolvedValue([baseAssignment]),
    });
    useWorkoutPlansStore.setState({
      daysByVersionId: { 'ver-1': [trainerLedDay, clientOnlyDay] },
    });
    useWorkoutSessionsStore.setState({
      byId: { 'sess-live-home': activeTrainerSession },
      idsByQueryKey: { 'client-home:client-1': ['sess-live-home'] },
      fetchByClient: vi.fn().mockResolvedValue([activeTrainerSession]),
      fetchRecentPrSets: vi.fn().mockResolvedValue([]),
    });
    useAppointmentsStore.setState({
      fetchByClient: vi.fn().mockResolvedValue([]),
    });
    useWorkoutFeedbackStore.setState({
      fetchByClient: vi.fn().mockResolvedValue([]),
    });

    // Desktop check
    const { unmount } = render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/client']}>
          <ClientHomePage />
        </MemoryRouter>
      </DeviceModeProvider>
    );

    const desktopRegion = await screen.findByRole('region', {
      name: /Active trainer-led session/i,
    });
    expect(desktopRegion).toBeInTheDocument();
    expect(within(desktopRegion).getByText('Live Now')).toBeInTheDocument();
    expect(
      within(desktopRegion).getByText(/Jane Doe has started your training session/i)
    ).toBeInTheDocument();
    expect(
      within(desktopRegion).getByRole('link', { name: /Watch Live Session/i })
    ).toHaveAttribute('href', '/client/workouts/log/sess-live-home');
    expect(screen.queryByRole('button', { name: /Start Workout/i })).not.toBeInTheDocument();
    unmount();

    // Mobile check (block is rendered prominently above the tabs)
    render(
      <DeviceModeProvider forceMobile={true}>
        <MemoryRouter initialEntries={['/client']}>
          <ClientHomePage />
        </MemoryRouter>
      </DeviceModeProvider>
    );

    const mobileRegion = await screen.findByRole('region', {
      name: /Active trainer-led session/i,
    });
    expect(mobileRegion).toBeInTheDocument();
    expect(
      within(mobileRegion).getByText(/Jane Doe is leading your workout live/i)
    ).toBeInTheDocument();
    expect(
      within(mobileRegion).getByRole('link', { name: /Watch Live Session/i })
    ).toHaveAttribute('href', '/client/workouts/log/sess-live-home');
  });

  it('syncs trainer set updates over Realtime Broadcast (including numeric string payloads)', () => {
    currentProfile = mockClient;
    const liveChannel = makeChannelMock();
    channelMock.mockReturnValue(liveChannel.channel);

    const liveSession = makeBaseSession({
      id: 'sess-bc-1',
      session_mode: 'trainer_led',
      status: 'in_progress',
    });
    useWorkoutSessionsStore.setState({
      byId: { 'sess-bc-1': liveSession },
      fetchSessionById: vi.fn().mockResolvedValue(liveSession),
      fetchPreviousExercisePerformance: vi.fn().mockResolvedValue({}),
    });

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/client/workouts/log/sess-bc-1']}>
          <Routes>
            <Route path="/client/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    expect(screen.getByText('Pending')).toBeInTheDocument();

    act(() => {
      liveChannel.emitBroadcast('set_updated', {
        id: 'set-1',
        workout_exercise_id: 'we-1',
        actual_weight_kg: '100.00',
        actual_reps: '5',
        is_completed: true,
      });
    });

    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(screen.getByText('1/1 done')).toBeInTheDocument();
  });
});
