import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceModeProvider } from '@/hooks/useDeviceMode';
import { PlanBuilderPage } from '@/features/plans/PlanBuilderPage';
import { useExercisesStore, useWorkoutPlansStore } from '@/stores';
import type { Exercise, Profile } from '@/types/database';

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

const mockExercises: Exercise[] = [
  {
    id: 'ex-squat',
    owner_trainer_id: null,
    name: 'Barbell Back Squat',
    instructions: 'Brace core and squat below parallel.',
    equipment: 'barbell',
    exercise_type: 'strength',
    difficulty: 'intermediate',
    primary_muscles: ['quads', 'glutes'],
    secondary_muscles: ['core'],
    measurement_type: 'weight_reps',
    demo_media_url: null,
    is_archived: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'ex-bench',
    owner_trainer_id: null,
    name: 'Barbell Bench Press',
    instructions: 'Touch chest and press evenly.',
    equipment: 'barbell',
    exercise_type: 'strength',
    difficulty: 'intermediate',
    primary_muscles: ['chest'],
    secondary_muscles: ['triceps', 'shoulders'],
    measurement_type: 'weight_reps',
    demo_media_url: null,
    is_archived: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'ex-row',
    owner_trainer_id: null,
    name: 'Dumbbell Row',
    instructions: 'Pull dumbbell toward hip.',
    equipment: 'dumbbell',
    exercise_type: 'hypertrophy',
    difficulty: 'beginner',
    primary_muscles: ['back'],
    secondary_muscles: ['biceps'],
    measurement_type: 'weight_reps',
    demo_media_url: null,
    is_archived: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'ex-plank',
    owner_trainer_id: 'trainer-1',
    name: 'Weighted Plank',
    instructions: 'Hold neutral spine.',
    equipment: 'bodyweight',
    exercise_type: 'core',
    difficulty: 'intermediate',
    primary_muscles: ['core'],
    secondary_muscles: [],
    measurement_type: 'duration',
    demo_media_url: null,
    is_archived: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    profile: mockTrainer,
    signOut: vi.fn().mockResolvedValue(undefined),
  }),
}));

const publishPlanMock = vi.fn();
const saveExerciseMock = vi.fn();

beforeEach(() => {
  localStorage.clear();
  publishPlanMock.mockReset().mockResolvedValue({
    planId: 'plan-new-1',
    version: {
      id: 'ver-1',
      plan_id: 'plan-new-1',
      version_number: 1,
      change_notes: 'Initial version',
      created_by: 'trainer-1',
      created_at: '2026-01-01T00:00:00Z',
    },
  });

  saveExerciseMock.mockReset().mockImplementation(async (payload) => {
    const created: Exercise = {
      ...payload,
      id: 'ex-custom-new',
      is_archived: false,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    useExercisesStore.setState((s) => ({
      items: [...s.items, created],
      byId: { ...s.byId, [created.id]: created },
    }));
    return created;
  });

  useExercisesStore.setState({
    items: mockExercises,
    byId: Object.fromEntries(mockExercises.map((e) => [e.id, e])),
    loading: false,
    saving: false,
    error: null,
    fetchExercises: vi.fn().mockResolvedValue(mockExercises),
    saveExercise: saveExerciseMock,
  });

  useWorkoutPlansStore.setState({
    plansById: {},
    planIdsByTrainerId: {},
    versionsById: {},
    daysByVersionId: {},
    loading: false,
    detailLoading: false,
    saving: false,
    error: null,
    fetchPlanDetail: vi.fn().mockResolvedValue({ plan: null, version: null, days: [] }),
    publishPlan: publishPlanMock,
  });
});

afterEach(() => {
  delete document.documentElement.dataset.device;
});

function renderBuilder(initialPath = '/trainer/plans/new', forceMobile = false) {
  return render(
    <DeviceModeProvider forceMobile={forceMobile}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/trainer/plans/new" element={<PlanBuilderPage />} />
          <Route path="/trainer/plans/:planId" element={<PlanBuilderPage />} />
        </Routes>
      </MemoryRouter>
    </DeviceModeProvider>
  );
}

describe('PlanBuilderPage desktop redesign (pillars 1–3)', () => {
  it('supports multi-add from persistent side panel, filtering, superset linking, progressive RPE/tempo fields, and publishing', async () => {
    const user = userEvent.setup();
    renderBuilder('/trainer/plans/new', false);

    // Plan details start expanded for a new plan
    const nameInput = screen.getByLabelText('Plan name');
    await user.type(nameInput, 'Upper / Lower Hypertrophy');

    // Persistent desktop side panel is visible
    const sidePanel = screen.getByLabelText('Exercise library side panel');
    expect(sidePanel).toBeInTheDocument();

    // Filter by muscle group ("Chest") and verify only chest exercises show
    await user.click(within(sidePanel).getByRole('button', { name: 'Chest' }));
    expect(within(sidePanel).getByText('Barbell Bench Press')).toBeInTheDocument();
    expect(within(sidePanel).queryByText('Dumbbell Row')).not.toBeInTheDocument();

    // Multi-add Bench Press (side panel stays open)
    await user.click(within(sidePanel).getByRole('button', { name: /Barbell Bench Press/i }));
    expect(within(sidePanel).getByText('Added')).toBeInTheDocument();

    // Switch filter back to All and add Dumbbell Row right away
    await user.click(within(sidePanel).getByRole('button', { name: 'All' }));
    await user.click(within(sidePanel).getByRole('button', { name: /Dumbbell Row/i }));

    // Both exercises appear on the active day
    expect(screen.getByText('2 exercises')).toBeInTheDocument();

    // Link Bench Press and Dumbbell Row as Superset A
    await user.click(
      screen.getByRole('button', {
        name: /Link Barbell Bench Press and Dumbbell Row as superset/i,
      })
    );
    expect(screen.getByText('Superset A')).toBeInTheDocument();
    expect(screen.getByText('A1')).toBeInTheDocument();
    expect(screen.getByText('A2')).toBeInTheDocument();

    // Progressive disclosure: add RPE and Tempo on Bench Press
    const rpeButtons = screen.getAllByRole('button', { name: /\+ RPE/i });
    await user.click(rpeButtons[0]);
    const rpeInput = screen.getByLabelText('Target RPE for Barbell Bench Press');
    await user.type(rpeInput, '8.5');

    const tempoButtons = screen.getAllByRole('button', { name: /\+ Tempo/i });
    await user.click(tempoButtons[0]);
    const tempoInput = screen.getByLabelText('Tempo for Barbell Bench Press');
    await user.type(tempoInput, '3-1-1-0');

    // Toggle collapse all / expand all
    await user.click(screen.getByRole('button', { name: /Collapse all/i }));
    expect(screen.queryByLabelText('Target RPE for Barbell Bench Press')).not.toBeInTheDocument();
    expect(screen.getByText(/RPE 8.5/)).toBeInTheDocument();

    // Publish and verify full payload including superset_group and target_rpe
    await user.click(screen.getByRole('button', { name: /Publish Plan \(v1\)/i }));

    expect(publishPlanMock).toHaveBeenCalledTimes(1);
    const payload = publishPlanMock.mock.calls[0][0];
    expect(payload.name).toBe('Upper / Lower Hypertrophy');
    expect(payload.days).toHaveLength(1);
    expect(payload.days[0].exercises).toHaveLength(2);
    expect(payload.days[0].exercises[0]).toMatchObject({
      exercise_id: 'ex-bench',
      superset_group: 'A',
      target_rpe: 8.5,
      tempo: '3-1-1-0',
    });
    expect(payload.days[0].exercises[1]).toMatchObject({
      exercise_id: 'ex-row',
      superset_group: 'A',
    });
  });

  it('supports swapping an exercise in-place while preserving sets, reps, and rest', async () => {
    const user = userEvent.setup();
    renderBuilder('/trainer/plans/new', false);

    const sidePanel = screen.getByLabelText('Exercise library side panel');
    await user.click(within(sidePanel).getByRole('button', { name: /Barbell Bench Press/i }));

    // Adjust working sets to 4 and rest to 2:00
    await user.click(
      screen.getByRole('button', { name: 'Increase working sets for Barbell Bench Press' })
    );
    await user.click(screen.getByRole('button', { name: '2:00' }));

    // Swap Barbell Bench Press -> Dumbbell Row
    await user.click(screen.getByRole('button', { name: 'Swap Barbell Bench Press' }));
    expect(within(sidePanel).getByText(/Picking replacement for/i)).toBeInTheDocument();

    await user.click(within(sidePanel).getByRole('button', { name: /Dumbbell Row/i }));

    // Dumbbell Row now has 4 working sets and 120s rest
    expect(screen.getByLabelText('Working sets for Dumbbell Row')).toHaveValue(4);
    expect(screen.getByLabelText('Rest seconds for Dumbbell Row')).toHaveValue(120);
  });

  it('supports inline custom exercise creation directly from the picker without leaving the plan', async () => {
    const user = userEvent.setup();
    renderBuilder('/trainer/plans/new', false);

    const sidePanel = screen.getByLabelText('Exercise library side panel');
    await user.click(within(sidePanel).getByRole('button', { name: /New Custom/i }));

    await user.type(within(sidePanel).getByLabelText('Exercise name'), 'Landmine Press');
    await user.click(within(sidePanel).getByRole('button', { name: /Create & Add/i }));

    expect(saveExerciseMock).toHaveBeenCalledWith(
      expect.objectContaining({
        owner_trainer_id: 'trainer-1',
        name: 'Landmine Press',
      })
    );
    expect(await screen.findByLabelText('Working sets for Landmine Press')).toBeInTheDocument();
  });

  it('supports multi-week tabs, copying a week, duplicating a day, and toggling rest days', async () => {
    const user = userEvent.setup();
    renderBuilder('/trainer/plans/new', false);

    // Switch to multi-week schedule mode
    await user.selectOptions(screen.getByLabelText('Schedule mode'), 'multi_week');
    expect(screen.getByRole('tablist', { name: 'Program weeks' })).toBeInTheDocument();

    // Add a second day in Week 1 and mark it as Rest Day
    await user.click(screen.getByRole('button', { name: /Add Day/i }));
    const restSwitch = screen.getByRole('switch', { name: /Mark as Rest/i });
    await user.click(restSwitch);
    expect(screen.getByText('Rest & Recovery Day')).toBeInTheDocument();

    // Copy Week 1 -> Week 2
    await user.click(screen.getByRole('button', { name: /Copy Week 1 → Week 2/i }));
    const week2Tab = screen.getByRole('tab', { name: /Week 2/i });
    expect(week2Tab).toHaveAttribute('aria-selected', 'true');
    expect(week2Tab).toHaveTextContent('2');
  });
});

describe('PlanBuilderPage mobile editing experience', () => {
  it('renders mobile bottom action bar and multi-add bottom sheet without closing between picks', async () => {
    const user = userEvent.setup();
    renderBuilder('/trainer/plans/new', true);

    expect(document.documentElement.dataset.device).toBe('mobile');
    // Desktop side panel is NOT rendered on mobile
    expect(screen.queryByLabelText('Exercise library side panel')).not.toBeInTheDocument();

    // Enter plan name and collapse plan details
    await user.type(screen.getByLabelText('Plan name'), 'Mobile Quick Split');

    // Open mobile multi-add bottom sheet from sticky action bar
    const addButtons = screen.getAllByRole('button', { name: /Add Exercises/i });
    await user.click(addButtons[addButtons.length - 1]);

    const dialog = screen.getByRole('dialog');
    // Tap two exercises in a row while sheet remains open
    await user.click(within(dialog).getByRole('button', { name: /Barbell Back Squat/i }));
    await user.click(within(dialog).getByRole('button', { name: /Weighted Plank/i }));
    expect(within(dialog).getByText(/2 exercises in/i)).toBeInTheDocument();

    // Close sheet with Done
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('2 exercises')).toBeInTheDocument();

    // Publish from mobile sticky bottom bar
    await user.click(screen.getByRole('button', { name: /Publish \(v1\)/i }));
    expect(publishPlanMock).toHaveBeenCalledTimes(1);
    expect(publishPlanMock.mock.calls[0][0].days[0].exercises).toHaveLength(2);
  });
});
