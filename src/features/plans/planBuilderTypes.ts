import type {
  Exercise,
  ExerciseEquipment,
  ExerciseType,
  MeasurementType,
  SessionMode,
  WeightUnit,
} from '@/types/database';

export interface DraftExercise {
  localId: string;
  exercise_id: string;
  exercise_name: string;
  measurement_type: MeasurementType;
  equipment?: ExerciseEquipment;
  primary_muscles?: string[];
  superset_group: string;
  warmup_sets: number;
  working_sets: number;
  rep_min: string;
  rep_max: string;
  target_weight_display: string;
  target_duration_sec: string;
  target_distance_m: string;
  rest_seconds: number;
  tempo: string;
  target_rpe: string;
  notes: string;
}

export interface DraftDay {
  localId: string;
  name: string;
  week_number: number;
  day_of_week: number | null;
  notes: string;
  is_rest_day: boolean;
  session_mode: SessionMode;
  exercises: DraftExercise[];
}

export interface ExerciseDisplayGroup {
  type: 'single' | 'superset';
  supersetGroup: string | null;
  items: Array<{ exercise: DraftExercise; index: number }>;
}

export const EQUIPMENT_OPTIONS: ExerciseEquipment[] = [
  'barbell',
  'dumbbell',
  'kettlebell',
  'cable',
  'machine',
  'bodyweight',
  'bands',
  'cardio',
  'medicine_ball',
  'other',
];

export const EXERCISE_TYPE_OPTIONS: ExerciseType[] = [
  'strength',
  'hypertrophy',
  'cardio',
  'mobility',
  'plyometric',
  'core',
];

export const MEASUREMENT_OPTIONS: Array<{ value: MeasurementType; label: string }> = [
  { value: 'weight_reps', label: 'Weight × Reps' },
  { value: 'bodyweight_reps', label: 'Bodyweight Reps' },
  { value: 'duration', label: 'Timed (Duration)' },
  { value: 'distance_duration', label: 'Distance & Time' },
];

export const PICKER_MUSCLE_CHIPS: Array<{ id: string; label: string; matches: string[] }> = [
  { id: 'all', label: 'All', matches: [] },
  { id: 'chest', label: 'Chest', matches: ['chest'] },
  { id: 'back', label: 'Back', matches: ['back', 'lats', 'traps', 'upper_back'] },
  { id: 'shoulders', label: 'Shoulders', matches: ['shoulders', 'rear_delts', 'delts'] },
  { id: 'arms', label: 'Arms', matches: ['biceps', 'triceps', 'forearms'] },
  { id: 'legs', label: 'Legs', matches: ['quads', 'hamstrings', 'glutes', 'calves'] },
  { id: 'core', label: 'Core', matches: ['core', 'abs', 'obliques'] },
];

export const REST_PRESETS = [
  { label: '45s', seconds: 45 },
  { label: '1:00', seconds: 60 },
  { label: '1:30', seconds: 90 },
  { label: '2:00', seconds: 120 },
  { label: '3:00', seconds: 180 },
] as const;

export const REP_PRESETS = [
  { label: '5', min: '5', max: '5' },
  { label: '6–8', min: '6', max: '8' },
  { label: '8–12', min: '8', max: '12' },
  { label: '12–15', min: '12', max: '15' },
] as const;

const RECENT_EXERCISES_STORAGE_KEY = 'spotme_plan_builder_recent_exercises';
const MAX_RECENT_EXERCISES = 8;

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function createDefaultDay(dayNumber: number, weekNumber = 1): DraftDay {
  return {
    localId: uid(),
    name: dayNumber === 1 ? 'Day 1 — Full Body Strength' : `Day ${dayNumber}`,
    week_number: weekNumber,
    day_of_week: dayNumber % 7,
    notes: '',
    is_rest_day: false,
    session_mode: 'client_only',
    exercises: [],
  };
}

export function createDraftExerciseFromLibrary(ex: Exercise): DraftExercise {
  return {
    localId: uid(),
    exercise_id: ex.id,
    exercise_name: ex.name,
    measurement_type: ex.measurement_type,
    equipment: ex.equipment,
    primary_muscles: ex.primary_muscles,
    superset_group: '',
    warmup_sets: ex.measurement_type === 'weight_reps' ? 1 : 0,
    working_sets: 3,
    rep_min:
      ex.measurement_type === 'weight_reps' || ex.measurement_type === 'bodyweight_reps'
        ? '8'
        : '',
    rep_max:
      ex.measurement_type === 'weight_reps' || ex.measurement_type === 'bodyweight_reps'
        ? '12'
        : '',
    target_weight_display: '',
    target_duration_sec: ex.measurement_type === 'duration' ? '45' : '',
    target_distance_m: ex.measurement_type === 'distance_duration' ? '1000' : '',
    rest_seconds: 90,
    tempo: '',
    target_rpe: '',
    notes: '',
  };
}

export function swapDraftExercise(current: DraftExercise, replacement: Exercise): DraftExercise {
  const prevType = current.measurement_type;
  const nextType = replacement.measurement_type;
  const isNextReps = nextType === 'weight_reps' || nextType === 'bodyweight_reps';
  const isPrevReps = prevType === 'weight_reps' || prevType === 'bodyweight_reps';

  return {
    ...current,
    exercise_id: replacement.id,
    exercise_name: replacement.name,
    measurement_type: nextType,
    equipment: replacement.equipment,
    primary_muscles: replacement.primary_muscles,
    rep_min: isNextReps ? (isPrevReps ? current.rep_min : '8') : '',
    rep_max: isNextReps ? (isPrevReps ? current.rep_max : '12') : '',
    target_weight_display: nextType === 'weight_reps' ? current.target_weight_display : '',
    target_duration_sec:
      nextType === 'duration' || nextType === 'distance_duration'
        ? current.target_duration_sec || (nextType === 'duration' ? '45' : '')
        : '',
    target_distance_m:
      nextType === 'distance_duration' ? current.target_distance_m || '1000' : '',
  };
}

export function duplicateDraftDay(
  source: DraftDay,
  overrides?: Partial<Pick<DraftDay, 'name' | 'week_number' | 'day_of_week'>>
): DraftDay {
  return {
    ...source,
    localId: uid(),
    name: overrides?.name ?? `${source.name} (Copy)`,
    week_number: overrides?.week_number ?? source.week_number,
    day_of_week:
      overrides && 'day_of_week' in overrides ? (overrides.day_of_week ?? null) : source.day_of_week,
    exercises: source.exercises.map((ex) => ({
      ...ex,
      localId: uid(),
    })),
  };
}

export function formatRestSeconds(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds || 0));
  if (safe === 0) return 'No rest';
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function formatExerciseSummary(ex: DraftExercise, unit: WeightUnit): string {
  const parts: string[] = [];

  if (ex.measurement_type === 'weight_reps' || ex.measurement_type === 'bodyweight_reps') {
    const repText =
      ex.rep_min && ex.rep_max && ex.rep_min !== ex.rep_max
        ? `${ex.rep_min}–${ex.rep_max}`
        : ex.rep_min || ex.rep_max || '?';
    parts.push(`${ex.working_sets} × ${repText}`);
    if (ex.measurement_type === 'weight_reps' && ex.target_weight_display) {
      parts.push(`${ex.target_weight_display} ${unit}`);
    }
  } else if (ex.measurement_type === 'duration') {
    const dur = ex.target_duration_sec ? formatRestSeconds(Number(ex.target_duration_sec)) : '?s';
    parts.push(`${ex.working_sets} × ${dur}`);
  } else if (ex.measurement_type === 'distance_duration') {
    const dist = ex.target_distance_m ? `${ex.target_distance_m}m` : '';
    const dur = ex.target_duration_sec ? formatRestSeconds(Number(ex.target_duration_sec)) : '';
    const metric = [dist, dur].filter(Boolean).join(' / ') || 'interval';
    parts.push(`${ex.working_sets} × ${metric}`);
  }

  if (ex.warmup_sets > 0) {
    parts.push(`+${ex.warmup_sets}w`);
  }

  if (ex.rest_seconds > 0) {
    parts.push(`${formatRestSeconds(ex.rest_seconds)} rest`);
  }

  if (ex.target_rpe) {
    parts.push(`RPE ${ex.target_rpe}`);
  }

  if (ex.tempo.trim()) {
    parts.push(ex.tempo.trim());
  }

  return parts.join(' · ');
}

export function getNextSupersetLetter(exercises: DraftExercise[]): string {
  const used = new Set(
    exercises.map((e) => e.superset_group.trim().toUpperCase()).filter(Boolean)
  );
  for (let code = 65; code <= 90; code++) {
    const letter = String.fromCharCode(code);
    if (!used.has(letter)) return letter;
  }
  return 'S';
}

export function linkExercisesAsSuperset(
  exercises: DraftExercise[],
  indexA: number,
  indexB: number
): DraftExercise[] {
  if (
    indexA < 0 ||
    indexB < 0 ||
    indexA >= exercises.length ||
    indexB >= exercises.length ||
    indexA === indexB
  ) {
    return exercises;
  }

  const groupA = exercises[indexA].superset_group.trim().toUpperCase();
  const groupB = exercises[indexB].superset_group.trim().toUpperCase();

  let targetLetter = groupA || groupB || getNextSupersetLetter(exercises);
  const mergeFrom = groupA && groupB && groupA !== groupB ? groupB : null;
  if (groupA && groupB && groupA !== groupB) {
    targetLetter = groupA;
  }

  return exercises.map((ex, idx) => {
    const cur = ex.superset_group.trim().toUpperCase();
    if (idx === indexA || idx === indexB || (mergeFrom && cur === mergeFrom)) {
      return { ...ex, superset_group: targetLetter };
    }
    return ex;
  });
}

export function unlinkExerciseFromSuperset(
  exercises: DraftExercise[],
  index: number
): DraftExercise[] {
  const target = exercises[index];
  if (!target) return exercises;
  const oldGroup = target.superset_group.trim().toUpperCase();
  if (!oldGroup) return exercises;

  const next = exercises.map((ex, idx) =>
    idx === index ? { ...ex, superset_group: '' } : ex
  );

  // Clean up orphan single-exercise superset groups
  const remainingCount = next.filter(
    (ex) => ex.superset_group.trim().toUpperCase() === oldGroup
  ).length;

  if (remainingCount <= 1) {
    return next.map((ex) =>
      ex.superset_group.trim().toUpperCase() === oldGroup ? { ...ex, superset_group: '' } : ex
    );
  }
  return next;
}

export function unlinkSupersetGroup(
  exercises: DraftExercise[],
  groupLetter: string
): DraftExercise[] {
  const normalized = groupLetter.trim().toUpperCase();
  if (!normalized) return exercises;
  return exercises.map((ex) =>
    ex.superset_group.trim().toUpperCase() === normalized ? { ...ex, superset_group: '' } : ex
  );
}

/**
 * Groups contiguous exercises sharing the same non-empty superset_group into
 * visual superset containers while preserving original array indices.
 */
export function groupExercisesForDisplay(exercises: DraftExercise[]): ExerciseDisplayGroup[] {
  const groups: ExerciseDisplayGroup[] = [];

  for (let i = 0; i < exercises.length; i++) {
    const ex = exercises[i];
    const groupKey = ex.superset_group.trim().toUpperCase();
    const prev = groups[groups.length - 1];

    if (groupKey && prev && prev.type === 'superset' && prev.supersetGroup === groupKey) {
      prev.items.push({ exercise: ex, index: i });
      continue;
    }

    if (groupKey) {
      // Check if the next contiguous item shares this groupKey, or another exercise in the day does
      const hasPartner = exercises.some(
        (other, j) => j !== i && other.superset_group.trim().toUpperCase() === groupKey
      );
      if (hasPartner) {
        groups.push({
          type: 'superset',
          supersetGroup: groupKey,
          items: [{ exercise: ex, index: i }],
        });
        continue;
      }
    }

    groups.push({
      type: 'single',
      supersetGroup: null,
      items: [{ exercise: ex, index: i }],
    });
  }

  return groups;
}

export function getRepRangeError(ex: DraftExercise): string | null {
  if (ex.measurement_type !== 'weight_reps' && ex.measurement_type !== 'bodyweight_reps') {
    return null;
  }
  if (ex.rep_min.trim() !== '' && ex.rep_max.trim() !== '') {
    const min = Number(ex.rep_min);
    const max = Number(ex.rep_max);
    if (!Number.isNaN(min) && !Number.isNaN(max) && max < min) {
      return 'Max reps must be ≥ min reps';
    }
  }
  return null;
}

export function getRpeError(ex: DraftExercise): string | null {
  if (!ex.target_rpe.trim()) return null;
  const val = Number(ex.target_rpe);
  if (Number.isNaN(val) || val < 1 || val > 10) {
    return 'RPE must be between 1 and 10';
  }
  return null;
}

export function validateDraftPlan(name: string, days: DraftDay[]): string | null {
  if (!name.trim()) return 'Plan name is required';

  for (const day of days) {
    if (day.is_rest_day) continue;
    for (const ex of day.exercises) {
      const repErr = getRepRangeError(ex);
      if (repErr) {
        return `${day.name || 'Workout day'} → ${ex.exercise_name}: ${repErr}`;
      }
      const rpeErr = getRpeError(ex);
      if (rpeErr) {
        return `${day.name || 'Workout day'} → ${ex.exercise_name}: ${rpeErr}`;
      }
    }
  }
  return null;
}

export function getRecentExerciseIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_EXERCISES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function recordRecentExerciseId(exerciseId: string): string[] {
  const prev = getRecentExerciseIds().filter((id) => id !== exerciseId);
  const next = [exerciseId, ...prev].slice(0, MAX_RECENT_EXERCISES);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_EXERCISES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
