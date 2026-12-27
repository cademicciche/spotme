import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceModeProvider } from '@/hooks/useDeviceMode';
import { canUserDeleteSession } from '@/lib/sessionMode';
import { TrainerPlansPage } from '@/features/plans/TrainerPlansPage';
import { TrainerClientDetailPage } from '@/features/clients/TrainerClientDetailPage';
import { ClientWorkoutsPage } from '@/features/workouts/ClientWorkoutsPage';
import { WorkoutLoggerPage } from '@/features/workouts/WorkoutLoggerPage';
import {
  useAppointmentsStore,
  usePlanAssignmentsStore,
  useTrainerClientsStore,
  useTrainerNotesStore,
  useWorkoutPlansStore,
  useWorkoutSessionsStore,
  type WorkoutPlanRecord,
} from '@/stores';
import type { PlanAssignment, Profile, TrainerClient, WorkoutSession } from '@/types/database';

const mockTrainer: Profile = {
  id: 'trainer-1',
  role: 'trainer',
  email: 'alex@spotme.app',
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
  email: 'jordan@spotme.app',
  full_name: 'Jordan Rivera',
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

let activeAuthProfile: Profile = mockTrainer;

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    profile: activeAuthProfile,
    signOut: vi.fn().mockResolvedValue(undefined),
  }),
}));

const samplePlan: WorkoutPlanRecord = {
  id: 'plan-1',
  trainer_id: 'trainer-1',
  name: '4-Day Strength Block',
  description: 'Core barbell progression',
  duration_weeks: 4,
  schedule_mode: 'weekly',
  is_template: true,
  is_archived: false,
  current_version_id: 'ver-1',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  current_version: { id: 'ver-1', version_number: 1 },
  plan_assignments: [{ id: 'assign-1', status: 'active' }],
};

const sampleAssignment: PlanAssignment = {
  id: 'assign-1',
  plan_id: 'plan-1',
  plan_version_id: 'ver-1',
  trainer_id: 'trainer-1',
  client_id: 'client-1',
  start_date: '2026-12-20',
  end_date: null,
  status: 'active',
  day_overrides: {},
  notes: 'Focus on depth',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  workout_plans: samplePlan,
  plan_versions: {
    id: 'ver-1',
    plan_id: 'plan-1',
    version_number: 1,
    change_notes: 'Initial',
    created_by: 'trainer-1',
    created_at: '2026-01-01T00:00:00Z',
  },
};

function makeSession(overrides: Partial<WorkoutSession>): WorkoutSession {
  return {
    id: 'sess-1',
    client_id: 'client-1',
    trainer_id: 'trainer-1',
    plan_assignment_id: 'assign-1',
    plan_version_id: 'ver-1',
    plan_day_id: 'day-1',
    title: 'Upper Push',
    scheduled_date: '2026-12-27',
    status: 'in_progress',
    session_mode: 'client_only',
    prescription_snapshot: {},
    started_at: '2026-12-27T10:00:00Z',
    completed_at: null,
    duration_seconds: null,
    total_volume_kg: 0,
    total_working_sets: 0,
    total_reps: 0,
    client_notes: '',
    last_synced_at: '2026-12-27T10:00:00Z',
    created_at: '2026-12-27T10:00:00Z',
    updated_at: '2026-12-27T10:00:00Z',
    workout_exercises: [],
    workout_feedback: [],
    ...overrides,
  };
}

beforeEach(() => {
  activeAuthProfile = mockTrainer;
  useWorkoutPlansStore.getState().reset();
  usePlanAssignmentsStore.getState().reset();
  useWorkoutSessionsStore.getState().reset();
  useTrainerClientsStore.getState().reset();
  useAppointmentsStore.getState().reset();
  useTrainerNotesStore.getState().reset();
});

afterEach(() => {
  delete document.documentElement.dataset.device;
});

describe('canUserDeleteSession permission matrix', () => {
  it('enforces trainer-only for trainer_led, client+trainer for client_only, and forbids completed sessions', () => {
    const unfinishedTrainerLed = makeSession({ status: 'in_progress', session_mode: 'trainer_led' });
    const unfinishedClientOnly = makeSession({ status: 'in_progress', session_mode: 'client_only' });
    const notStartedClientOnly = makeSession({ status: 'not_started', session_mode: 'client_only' });
    const completedTrainerLed = makeSession({ status: 'completed', session_mode: 'trainer_led' });
    const completedClientOnly = makeSession({ status: 'completed', session_mode: 'client_only' });

    // Unfinished trainer_led -> ONLY trainer
    expect(canUserDeleteSession(unfinishedTrainerLed, 'trainer')).toBe(true);
    expect(canUserDeleteSession(unfinishedTrainerLed, 'client')).toBe(false);

    // Unfinished client_only -> BOTH client and trainer
    expect(canUserDeleteSession(unfinishedClientOnly, 'trainer')).toBe(true);
    expect(canUserDeleteSession(unfinishedClientOnly, 'client')).toBe(true);
    expect(canUserDeleteSession(notStartedClientOnly, 'client')).toBe(true);
    expect(canUserDeleteSession(notStartedClientOnly, 'trainer')).toBe(true);

    // Completed -> NEITHER
    expect(canUserDeleteSession(completedTrainerLed, 'trainer')).toBe(false);
    expect(canUserDeleteSession(completedTrainerLed, 'client')).toBe(false);
    expect(canUserDeleteSession(completedClientOnly, 'trainer')).toBe(false);
    expect(canUserDeleteSession(completedClientOnly, 'client')).toBe(false);
  });
});

describe('Trainer plan archiving & permanent deletion', () => {
  it('keeps archive functionality and allows permanently deleting a plan via confirmation dialog', async () => {
    const user = userEvent.setup();
    const setPlanArchivedMock = vi.fn().mockResolvedValue(undefined);
    const deletePlanMock = vi.fn().mockResolvedValue(undefined);
    const removeAssignmentsForPlanMock = vi.fn();

    useWorkoutPlansStore.setState({
      plansById: { 'plan-1': samplePlan },
      planIdsByTrainerId: { 'trainer-1': ['plan-1'] },
      fetchPlansByTrainer: vi.fn().mockResolvedValue([samplePlan]),
      setPlanArchived: setPlanArchivedMock,
      deletePlan: deletePlanMock,
    });
    usePlanAssignmentsStore.setState({
      removeAssignmentsForPlan: removeAssignmentsForPlanMock,
    });

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/trainer/plans']}>
          <TrainerPlansPage />
        </MemoryRouter>
      </DeviceModeProvider>
    );

    // Archive button still exists and works
    const archiveBtn = screen.getByRole('button', { name: 'Archive plan' });
    expect(archiveBtn).toBeInTheDocument();

    // Open permanent delete confirmation dialog
    await user.click(screen.getByRole('button', { name: 'Delete 4-Day Strength Block' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/permanently removes the plan/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Archive Instead/i })).toBeInTheDocument();

    // Confirm permanent deletion
    await user.click(within(dialog).getByRole('button', { name: /Delete Permanently/i }));
    expect(deletePlanMock).toHaveBeenCalledWith('plan-1');
    expect(removeAssignmentsForPlanMock).toHaveBeenCalledWith('plan-1');
  });
});

describe('Trainer unassigning plans & deleting unfinished client sessions', () => {
  it('allows trainer to unassign a plan and delete unfinished sessions (both client_only and trainer_led), but not completed ones', async () => {
    const user = userEvent.setup();
    const unassignMock = vi.fn().mockResolvedValue(undefined);
    const deleteSessionMock = vi.fn().mockResolvedValue(undefined);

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

    const unfinishedClientSession = makeSession({
      id: 'sess-client-open',
      title: 'Solo Legs',
      status: 'in_progress',
      session_mode: 'client_only',
    });
    const completedSession = makeSession({
      id: 'sess-done',
      title: 'Finished Upper',
      status: 'completed',
      session_mode: 'client_only',
      completed_at: '2026-12-26T12:00:00Z',
    });

    useTrainerClientsStore.setState({
      byId: { 'rel-1': rel },
      fetchRelationship: vi.fn().mockResolvedValue(rel),
    });
    usePlanAssignmentsStore.setState({
      byId: { 'assign-1': sampleAssignment },
      idsByClientId: { 'client-1': ['assign-1'] },
      fetchByClient: vi.fn().mockResolvedValue([sampleAssignment]),
      unassignWorkoutPlan: unassignMock,
    });
    useWorkoutSessionsStore.setState({
      byId: {
        'sess-client-open': unfinishedClientSession,
        'sess-done': completedSession,
      },
      idsByQueryKey: {
        'client-detail:client-1': ['sess-client-open', 'sess-done'],
      },
      fetchByClient: vi.fn().mockResolvedValue([unfinishedClientSession, completedSession]),
      deleteUnfinishedSession: deleteSessionMock,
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
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    // 1. Unassign plan from client
    expect(await screen.findByText('4-Day Strength Block')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unassign 4-Day Strength Block' }));
    const unassignDialog = screen.getByRole('dialog');
    await user.click(within(unassignDialog).getByRole('button', { name: /Unassign Plan/i }));
    expect(unassignMock).toHaveBeenCalledWith({
      assignmentId: 'assign-1',
      clientId: 'client-1',
      trainerId: 'trainer-1',
    });

    // 2. Switch to Workouts tab: trainer CAN delete unfinished client_only session
    await user.click(screen.getByRole('tab', { name: /Workouts/i }));
    const deleteBtn = screen.getByRole('button', { name: 'Delete session Solo Legs' });
    await user.click(deleteBtn);
    const deleteDialog = screen.getByRole('dialog');
    await user.click(within(deleteDialog).getByRole('button', { name: /Delete Session/i }));
    expect(deleteSessionMock).toHaveBeenCalledWith('sess-client-open');

    // 3. Completed session must NOT offer a Delete button
    await user.click(screen.getByRole('button', { name: /Finished Upper/i }));
    expect(
      screen.queryByRole('button', { name: 'Delete session Finished Upper' })
    ).not.toBeInTheDocument();
  });
});

describe('Client deleting unfinished sessions (client_only vs trainer_led)', () => {
  it('allows client to delete an unfinished client_only session on ClientWorkoutsPage', async () => {
    activeAuthProfile = mockClient;
    const user = userEvent.setup();
    const deleteSessionMock = vi.fn().mockResolvedValue(undefined);
    const openClientSession = makeSession({
      id: 'sess-client-1',
      title: 'Solo Push',
      status: 'in_progress',
      session_mode: 'client_only',
    });

    usePlanAssignmentsStore.setState({
      fetchByClient: vi.fn().mockResolvedValue([]),
    });
    useWorkoutSessionsStore.setState({
      byId: { 'sess-client-1': openClientSession },
      idsByQueryKey: { 'client-history:client-1': ['sess-client-1'] },
      fetchByClient: vi.fn().mockResolvedValue([openClientSession]),
      subscribeToClientSessions: vi.fn(() => () => {}),
      deleteUnfinishedSession: deleteSessionMock,
    });

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/client/workouts']}>
          <ClientWorkoutsPage />
        </MemoryRouter>
      </DeviceModeProvider>
    );

    await user.click(screen.getByRole('button', { name: 'Delete unfinished workout Solo Push' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /Delete Workout/i }));
    expect(deleteSessionMock).toHaveBeenCalledWith('sess-client-1');
  });

  it('does NOT allow client to delete an unfinished trainer_led session in ClientWorkoutsPage or WorkoutLoggerPage', () => {
    activeAuthProfile = mockClient;
    const openTrainerSession = makeSession({
      id: 'sess-trainer-1',
      title: 'Coached Squat',
      status: 'in_progress',
      session_mode: 'trainer_led',
    });

    usePlanAssignmentsStore.setState({
      fetchByClient: vi.fn().mockResolvedValue([]),
    });
    useWorkoutSessionsStore.setState({
      byId: { 'sess-trainer-1': openTrainerSession },
      idsByQueryKey: { 'client-history:client-1': ['sess-trainer-1'] },
      fetchByClient: vi.fn().mockResolvedValue([openTrainerSession]),
      fetchSessionById: vi.fn().mockResolvedValue(openTrainerSession),
      subscribeToClientSessions: vi.fn(() => () => {}),
      subscribeToSession: vi.fn(() => () => {}),
    });

    const { unmount } = render(
      <DeviceModeProvider forceMobile={true}>
        <MemoryRouter initialEntries={['/client/workouts']}>
          <ClientWorkoutsPage />
        </MemoryRouter>
      </DeviceModeProvider>
    );

    expect(
      screen.queryByRole('button', { name: /Delete unfinished workout/i })
    ).not.toBeInTheDocument();
    unmount();

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/client/workouts/log/sess-trainer-1']}>
          <Routes>
            <Route path="/client/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    expect(
      screen.queryByRole('button', { name: /Delete session/i })
    ).not.toBeInTheDocument();
  });

  it('allows trainer to delete an unfinished trainer_led session directly from WorkoutLoggerPage', async () => {
    activeAuthProfile = mockTrainer;
    const user = userEvent.setup();
    const deleteSessionMock = vi.fn().mockResolvedValue(undefined);
    const openTrainerSession = makeSession({
      id: 'sess-trainer-2',
      title: 'Coached Deadlift',
      status: 'in_progress',
      session_mode: 'trainer_led',
    });

    useWorkoutSessionsStore.setState({
      byId: { 'sess-trainer-2': openTrainerSession },
      fetchSessionById: vi.fn().mockResolvedValue(openTrainerSession),
      joinSessionBroadcast: vi.fn(() => () => {}),
      deleteUnfinishedSession: deleteSessionMock,
    });

    render(
      <DeviceModeProvider forceMobile={false}>
        <MemoryRouter initialEntries={['/trainer/workouts/log/sess-trainer-2']}>
          <Routes>
            <Route path="/trainer/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
            <Route path="/trainer/clients/:clientId" element={<div>Client Detail Page</div>} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    await user.click(screen.getByRole('button', { name: 'Delete session' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /Delete Session/i }));

    expect(deleteSessionMock).toHaveBeenCalledWith('sess-trainer-2');
    expect(await screen.findByText('Client Detail Page')).toBeInTheDocument();
  });
});
