import { beforeEach, describe, expect, it, vi } from 'vitest';
import { enqueueSetUpdate } from '@/lib/offlineQueue';

// Hoisted mock registry so each test can configure Supabase responses per table/RPC
const { fromMock, rpcMock, invokeMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
  invokeMock: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
    functions: {
      invoke: invokeMock,
    },
  },
  isSupabaseConfigured: true,
  getAppOrigin: () => 'http://localhost:5173',
}));

import {
  resetAllStores,
  useAppointmentsStore,
  useExercisesStore,
  useNotificationsStore,
  useProfilesStore,
  useTrainerAvailabilityStore,
  useWorkoutFeedbackStore,
  useWorkoutSessionsStore,
} from '@/stores';

/**
 * Helper to create a chainable PostgREST-like query builder mock that resolves to `result`.
 */
function createQueryBuilder(result: { data?: unknown; error?: unknown; count?: number | null }) {
  const builder: Record<string, unknown> = {};
  const chainMethods = [
    'select',
    'insert',
    'update',
    'upsert',
    'delete',
    'eq',
    'neq',
    'gt',
    'gte',
    'is',
    'not',
    'in',
    'order',
    'limit',
  ];
  for (const m of chainMethods) {
    builder[m] = vi.fn(() => builder);
  }
  builder.single = vi.fn(() => Promise.resolve(result));
  builder.maybeSingle = vi.fn(() => Promise.resolve(result));
  builder.then = (resolve: (val: unknown) => unknown, reject?: (err: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return builder;
}

describe('Supabase-backed Zustand stores', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetAllStores();
  });

  it('profilesStore fetches and updates profile records by id', async () => {
    const baseProfile = {
      id: 'user-1',
      role: 'trainer' as const,
      email: 'coach@spotme.app',
      full_name: 'Alex Coach',
      avatar_url: null,
      bio: 'Strength coach',
      goals: '',
      timezone: 'America/New_York',
      preferred_unit: 'lb' as const,
      height_cm: null,
      onboarding_completed: true,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    fromMock.mockReturnValueOnce(createQueryBuilder({ data: baseProfile, error: null }));
    const fetched = await useProfilesStore.getState().fetchProfileById('user-1');

    expect(fetched).toEqual(baseProfile);
    expect(useProfilesStore.getState().byId['user-1']).toEqual(baseProfile);

    const updatedProfile = { ...baseProfile, full_name: 'Coach Alex Rivera', preferred_unit: 'kg' as const };
    fromMock.mockReturnValueOnce(createQueryBuilder({ data: updatedProfile, error: null }));

    await useProfilesStore.getState().updateProfile('user-1', {
      full_name: 'Coach Alex Rivera',
      preferred_unit: 'kg',
    });

    expect(useProfilesStore.getState().byId['user-1'].full_name).toBe('Coach Alex Rivera');
    expect(useProfilesStore.getState().byId['user-1'].preferred_unit).toBe('kg');
  });

  it('exercisesStore fetches, creates, updates, and archives exercises in sorted order', async () => {
    const squat = {
      id: 'ex-2',
      owner_trainer_id: null,
      name: 'Back Squat',
      instructions: '',
      equipment: 'barbell' as const,
      exercise_type: 'strength' as const,
      difficulty: 'intermediate' as const,
      primary_muscles: ['quads'],
      secondary_muscles: ['glutes'],
      measurement_type: 'weight_reps' as const,
      demo_media_url: null,
      is_archived: false,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    fromMock.mockReturnValueOnce(createQueryBuilder({ data: [squat], error: null }));
    await useExercisesStore.getState().fetchExercises();
    expect(useExercisesStore.getState().items.map((e) => e.name)).toEqual(['Back Squat']);

    const arnoldPress = {
      ...squat,
      id: 'ex-1',
      owner_trainer_id: 'trainer-1',
      name: 'Arnold Press',
      equipment: 'dumbbell' as const,
      primary_muscles: ['shoulders'],
    };

    fromMock.mockReturnValueOnce(createQueryBuilder({ data: arnoldPress, error: null }));
    await useExercisesStore.getState().saveExercise({
      owner_trainer_id: 'trainer-1',
      name: 'Arnold Press',
      instructions: '',
      equipment: 'dumbbell',
      exercise_type: 'strength',
      difficulty: 'intermediate',
      measurement_type: 'weight_reps',
      primary_muscles: ['shoulders'],
      secondary_muscles: [],
      demo_media_url: null,
    });

    // Sorted alphabetically
    expect(useExercisesStore.getState().items.map((e) => e.name)).toEqual([
      'Arnold Press',
      'Back Squat',
    ]);

    fromMock.mockReturnValueOnce(createQueryBuilder({ data: null, error: null }));
    await useExercisesStore.getState().archiveExercise('ex-1');
    expect(useExercisesStore.getState().items.map((e) => e.id)).toEqual(['ex-2']);
    expect(useExercisesStore.getState().byId['ex-1']).toBeUndefined();
  });

  it('notificationsStore tracks unreadCount across fetch, markRead, and markAllRead', async () => {
    const items = [
      {
        id: 'n-1',
        user_id: 'u-1',
        type: 'plan_assigned',
        title: 'New Plan',
        body: 'Assigned',
        link_url: '/client/workouts',
        metadata: {},
        read_at: null,
        created_at: '2026-02-01T00:00:00Z',
      },
      {
        id: 'n-2',
        user_id: 'u-1',
        type: 'workout_feedback',
        title: 'Feedback',
        body: 'Nice work',
        link_url: null,
        metadata: {},
        read_at: null,
        created_at: '2026-02-02T00:00:00Z',
      },
    ];

    fromMock.mockReturnValueOnce(createQueryBuilder({ data: items, error: null }));
    await useNotificationsStore.getState().fetchByUser('u-1');
    expect(useNotificationsStore.getState().unreadCount).toBe(2);

    fromMock.mockReturnValueOnce(createQueryBuilder({ data: null, error: null }));
    await useNotificationsStore.getState().markRead('n-1');
    expect(useNotificationsStore.getState().unreadCount).toBe(1);
    expect(useNotificationsStore.getState().byId['n-1'].read_at).not.toBeNull();

    fromMock.mockReturnValueOnce(createQueryBuilder({ data: null, error: null }));
    await useNotificationsStore.getState().markAllRead('u-1');
    expect(useNotificationsStore.getState().unreadCount).toBe(0);
    expect(useNotificationsStore.getState().items.every((n) => Boolean(n.read_at))).toBe(true);
  });

  it('workoutSessionsStore overlays offline edits, updates sets, and syncs feedback from workoutFeedbackStore', async () => {
    enqueueSetUpdate({
      id: 'set-1',
      sessionId: 'sess-1',
      patch: { actual_weight_kg: 100, actual_reps: 8, is_completed: true },
    });

    const rawSession = {
      id: 'sess-1',
      client_id: 'client-1',
      trainer_id: 'trainer-1',
      plan_assignment_id: null,
      plan_version_id: null,
      plan_day_id: null,
      title: 'Upper Body',
      scheduled_date: '2026-12-26',
      status: 'in_progress',
      prescription_snapshot: {},
      started_at: '2026-12-26T10:00:00Z',
      completed_at: null,
      duration_seconds: null,
      total_volume_kg: 0,
      total_working_sets: 0,
      total_reps: 0,
      client_notes: '',
      last_synced_at: '2026-12-26T10:00:00Z',
      created_at: '2026-12-26T10:00:00Z',
      updated_at: '2026-12-26T10:00:00Z',
      workout_exercises: [
        {
          id: 'we-1',
          session_id: 'sess-1',
          exercise_id: 'ex-1',
          exercise_name: 'Bench Press',
          measurement_type: 'weight_reps',
          sort_order: 0,
          superset_group: null,
          prescribed_sets: 3,
          prescribed_warmup_sets: 0,
          prescribed_rep_min: 8,
          prescribed_rep_max: 10,
          prescribed_weight_kg: 80,
          prescribed_duration_sec: null,
          prescribed_distance_m: null,
          prescribed_rest_seconds: 90,
          prescribed_tempo: null,
          prescribed_notes: '',
          is_skipped: false,
          client_notes: '',
          workout_sets: [
            {
              id: 'set-2',
              workout_exercise_id: 'we-1',
              session_id: 'sess-1',
              set_number: 2,
              set_type: 'working',
              prescribed_reps: '8-10',
              prescribed_weight_kg: 80,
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
            {
              id: 'set-1',
              workout_exercise_id: 'we-1',
              session_id: 'sess-1',
              set_number: 1,
              set_type: 'working',
              prescribed_reps: '8-10',
              prescribed_weight_kg: 80,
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
      workout_feedback: [],
    };

    fromMock.mockReturnValueOnce(createQueryBuilder({ data: rawSession, error: null }));
    await useWorkoutSessionsStore.getState().fetchSessionById('sess-1', { applyOfflineOverlay: true });

    const stored = useWorkoutSessionsStore.getState().byId['sess-1'];
    // Sets are sorted by set_number and offline edit is overlaid onto set-1
    expect(stored.workout_exercises?.[0].workout_sets?.[0].id).toBe('set-1');
    expect(stored.workout_exercises?.[0].workout_sets?.[0].actual_weight_kg).toBe(100);
    expect(stored.workout_exercises?.[0].workout_sets?.[0].is_completed).toBe(true);

    // Local optimistic update
    useWorkoutSessionsStore
      .getState()
      .updateWorkoutSetLocal('sess-1', 'we-1', 'set-2', { actual_reps: 9 });
    expect(
      useWorkoutSessionsStore.getState().byId['sess-1'].workout_exercises?.[0].workout_sets?.[1]
        .actual_reps
    ).toBe(9);

    // Posting feedback updates both workoutFeedbackStore and the session in workoutSessionsStore
    const fb = {
      id: 'fb-1',
      workout_session_id: 'sess-1',
      trainer_id: 'trainer-1',
      client_id: 'client-1',
      comment: 'Strong lockout!',
      rating: 5,
      created_at: '2026-12-26T11:00:00Z',
      updated_at: '2026-12-26T11:00:00Z',
    };
    fromMock.mockReturnValueOnce(createQueryBuilder({ data: fb, error: null }));
    await useWorkoutFeedbackStore.getState().addFeedback({
      workout_session_id: 'sess-1',
      trainer_id: 'trainer-1',
      client_id: 'client-1',
      comment: 'Strong lockout!',
    });

    expect(useWorkoutFeedbackStore.getState().byId['fb-1']).toEqual(fb);
    expect(useWorkoutSessionsStore.getState().byId['sess-1'].workout_feedback).toHaveLength(1);
    expect(invokeMock).toHaveBeenCalledWith('send-transactional-email');
  });

  it('appointmentsStore and trainerAvailabilityStore handle RPC updates and resetAllStores clears state', async () => {
    const appt = {
      id: 'appt-1',
      trainer_id: 't-1',
      client_id: 'c-1',
      title: 'Strength Session',
      starts_at: '2026-12-27T15:00:00Z',
      ends_at: '2026-12-27T16:00:00Z',
      status: 'scheduled' as const,
      recurrence_rule: null,
      recurrence_group_id: null,
      location: 'Main Gym',
      meeting_url: '',
      shared_notes: '',
      cancelled_by: null,
      cancellation_reason: null,
      reminder_24h_sent_at: null,
      reminder_1h_sent_at: null,
      created_at: '2026-12-26T10:00:00Z',
      updated_at: '2026-12-26T10:00:00Z',
    };

    fromMock.mockReturnValueOnce(createQueryBuilder({ data: [appt], error: null }));
    await useAppointmentsStore.getState().fetchByTrainer('t-1');
    expect(useAppointmentsStore.getState().byId['appt-1'].status).toBe('scheduled');

    rpcMock.mockResolvedValueOnce({
      data: { ...appt, status: 'cancelled', cancellation_reason: 'Travel' },
      error: null,
    });
    await useAppointmentsStore.getState().cancelAppointment({
      appointment_id: 'appt-1',
      reason: 'Travel',
    });
    expect(useAppointmentsStore.getState().byId['appt-1'].status).toBe('cancelled');

    const availSlot = {
      id: 'av-1',
      trainer_id: 't-1',
      day_of_week: 1,
      start_time: '08:00:00',
      end_time: '17:00:00',
      is_active: true,
      created_at: '2026-12-26T10:00:00Z',
    };
    fromMock.mockReturnValueOnce(createQueryBuilder({ data: availSlot, error: null }));
    await useTrainerAvailabilityStore.getState().addAvailability({
      trainer_id: 't-1',
      day_of_week: 1,
      start_time: '08:00',
      end_time: '17:00',
    });
    expect(useTrainerAvailabilityStore.getState().availabilityByTrainerId['t-1']).toHaveLength(1);

    resetAllStores();
    expect(useAppointmentsStore.getState().byId).toEqual({});
    expect(useTrainerAvailabilityStore.getState().availabilityByTrainerId).toEqual({});
  });
});
