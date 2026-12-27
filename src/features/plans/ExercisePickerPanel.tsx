import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Clock,
  Dumbbell,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { ExerciseMutationPayload } from '@/stores/exercisesStore';
import type {
  Exercise,
  ExerciseEquipment,
  ExerciseType,
  MeasurementType,
} from '@/types/database';
import {
  EQUIPMENT_OPTIONS,
  EXERCISE_TYPE_OPTIONS,
  MEASUREMENT_OPTIONS,
  PICKER_MUSCLE_CHIPS,
} from './planBuilderTypes';

export interface ExercisePickerPanelProps {
  exercises: Exercise[];
  recentIds: string[];
  dayExerciseCounts: Record<string, number>;
  mode: 'add' | 'swap';
  targetDayName: string;
  targetDayExerciseTotal: number;
  swapExerciseName?: string;
  onSelectExercise: (ex: Exercise) => void;
  onCreateCustomExercise: (
    payload: Omit<ExerciseMutationPayload, 'owner_trainer_id'>
  ) => Promise<Exercise | null>;
  creatingExercise?: boolean;
  onClose?: () => void;
  onCancelSwap?: () => void;
  variant?: 'panel' | 'sheet';
}

export function ExercisePickerPanel({
  exercises,
  recentIds,
  dayExerciseCounts,
  mode,
  targetDayName,
  targetDayExerciseTotal,
  swapExerciseName,
  onSelectExercise,
  onCreateCustomExercise,
  creatingExercise = false,
  onClose,
  onCancelSwap,
  variant = 'panel',
}: ExercisePickerPanelProps) {
  const [search, setSearch] = useState('');
  const [muscleFilter, setMuscleFilter] = useState('all');
  const [equipmentFilter, setEquipmentFilter] = useState<'all' | ExerciseEquipment>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'custom' | 'library'>('all');
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  // Inline custom exercise form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customEquipment, setCustomEquipment] = useState<ExerciseEquipment>('dumbbell');
  const [customMeasurement, setCustomMeasurement] = useState<MeasurementType>('weight_reps');
  const [customType, setCustomType] = useState<ExerciseType>('strength');
  const [customMuscles, setCustomMuscles] = useState('chest');

  const recentExercises = useMemo(() => {
    if (recentIds.length === 0) return [];
    const byId = new Map(exercises.map((e) => [e.id, e]));
    return recentIds.map((id) => byId.get(id)).filter((e): e is Exercise => Boolean(e));
  }, [exercises, recentIds]);

  const filteredExercises = useMemo(() => {
    const q = search.trim().toLowerCase();
    const muscleChip = PICKER_MUSCLE_CHIPS.find((c) => c.id === muscleFilter);

    return exercises.filter((ex) => {
      if (scopeFilter === 'custom' && !ex.owner_trainer_id) return false;
      if (scopeFilter === 'library' && ex.owner_trainer_id) return false;
      if (equipmentFilter !== 'all' && ex.equipment !== equipmentFilter) return false;

      if (muscleChip && muscleChip.matches.length > 0) {
        const allMuscles = [...ex.primary_muscles, ...ex.secondary_muscles].map((m) =>
          m.toLowerCase()
        );
        const matchesMuscle = muscleChip.matches.some((target) =>
          allMuscles.some((m) => m.includes(target))
        );
        if (!matchesMuscle) return false;
      }

      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.equipment.replace('_', ' ').toLowerCase().includes(q) ||
        ex.primary_muscles.some((m) => m.toLowerCase().includes(q)) ||
        ex.exercise_type.toLowerCase().includes(q)
      );
    });
  }, [exercises, search, muscleFilter, equipmentFilter, scopeFilter]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    muscleFilter !== 'all' ||
    equipmentFilter !== 'all' ||
    scopeFilter !== 'all';

  const handlePick = (ex: Exercise) => {
    onSelectExercise(ex);
    if (mode === 'add') {
      setJustAddedId(ex.id);
      window.setTimeout(() => {
        setJustAddedId((curr) => (curr === ex.id ? null : curr));
      }, 900);
    }
  };

  const openCreateForm = (prefillName = '') => {
    setCustomName(prefillName || search.trim());
    setShowCreateForm(true);
  };

  const handleCreateSubmit = async () => {
    const trimmed = customName.trim();
    if (!trimmed) return;
    const primary = customMuscles
      .split(',')
      .map((m) => m.trim().toLowerCase())
      .filter(Boolean);

    const created = await onCreateCustomExercise({
      name: trimmed,
      instructions: '',
      equipment: customEquipment,
      exercise_type: customType,
      difficulty: 'intermediate',
      measurement_type: customMeasurement,
      primary_muscles: primary.length > 0 ? primary : ['other'],
      secondary_muscles: [],
      demo_media_url: null,
    });

    if (created) {
      setShowCreateForm(false);
      setCustomName('');
      setSearch('');
      handlePick(created);
    }
  };

  const isSheet = variant === 'sheet';

  return (
    <div
      className={cn(
        'flex flex-col',
        !isSheet &&
          'rounded-2xl border border-card-line bg-card shadow-2xs overflow-hidden max-h-[calc(100vh-8.5rem)]'
      )}
    >
      {/* Header */}
      <div
        className={cn(
          'flex items-start justify-between gap-2',
          !isSheet ? 'border-b border-card-divider px-4 py-3.5' : 'pb-3'
        )}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {mode === 'swap' ? (
              <ArrowLeftRight className="size-4 shrink-0 text-primary" />
            ) : (
              <Dumbbell className="size-4 shrink-0 text-primary" />
            )}
            <h3 className="truncate text-sm font-bold text-foreground mobile:text-base">
              {mode === 'swap' ? 'Swap Exercise' : 'Exercise Library'}
            </h3>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground-1">
            {mode === 'swap'
              ? `Replacing ${swapExerciseName ?? 'exercise'} (keeps sets & rest)`
              : `Tap exercises to add to ${targetDayName || 'active day'}`}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!showCreateForm && (
            <Button
              type="button"
              variant="soft"
              size="sm"
              onClick={() => openCreateForm()}
              className="h-8 px-2.5 text-xs mobile:min-h-10 mobile:px-3"
            >
              <Sparkles className="size-3.5" /> New Custom
            </Button>
          )}
          {!isSheet && onClose && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              aria-label="Close exercise library panel"
            >
              <X className="size-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Swap banner */}
      {mode === 'swap' && (
        <div
          className={cn(
            'flex items-center justify-between gap-2 bg-primary/10 px-3.5 py-2 text-xs text-primary',
            isSheet ? 'mb-3 rounded-xl' : 'border-b border-primary/20'
          )}
        >
          <span className="font-semibold truncate">
            Picking replacement for &ldquo;{swapExerciseName}&rdquo;
          </span>
          {onCancelSwap && (
            <button
              type="button"
              onClick={onCancelSwap}
              className="shrink-0 font-bold underline underline-offset-2 hover:opacity-80"
            >
              Cancel swap
            </button>
          )}
        </div>
      )}

      {/* Inline Custom Exercise Form */}
      {showCreateForm ? (
        <div
          className={cn(
            'space-y-3 overflow-y-auto hs-scrollbar',
            !isSheet ? 'p-4' : 'py-1'
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              Create Custom Exercise
            </p>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-xs font-semibold text-muted-foreground-1 hover:text-foreground"
            >
              Back to library
            </button>
          </div>

          <div className="space-y-1">
            <Label htmlFor="quick-ex-name" className="text-xs">
              Exercise name
            </Label>
            <Input
              id="quick-ex-name"
              autoFocus
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g. Landmine Single-Arm Press"
              className="h-9"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label htmlFor="quick-ex-equipment" className="text-xs">
                Equipment
              </Label>
              <NativeSelect
                id="quick-ex-equipment"
                value={customEquipment}
                onChange={(e) => setCustomEquipment(e.target.value as ExerciseEquipment)}
                className="h-9 py-1.5 text-xs capitalize"
              >
                {EQUIPMENT_OPTIONS.map((eq) => (
                  <option key={eq} value={eq}>
                    {eq.replace('_', ' ')}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="quick-ex-measure" className="text-xs">
                Tracking type
              </Label>
              <NativeSelect
                id="quick-ex-measure"
                value={customMeasurement}
                onChange={(e) => setCustomMeasurement(e.target.value as MeasurementType)}
                className="h-9 py-1.5 text-xs"
              >
                {MEASUREMENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label htmlFor="quick-ex-type" className="text-xs">
                Category
              </Label>
              <NativeSelect
                id="quick-ex-type"
                value={customType}
                onChange={(e) => setCustomType(e.target.value as ExerciseType)}
                className="h-9 py-1.5 text-xs capitalize"
              >
                {EXERCISE_TYPE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="quick-ex-muscles" className="text-xs">
                Primary muscles
              </Label>
              <Input
                id="quick-ex-muscles"
                value={customMuscles}
                onChange={(e) => setCustomMuscles(e.target.value)}
                placeholder="chest, triceps"
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowCreateForm(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!customName.trim() || creatingExercise}
              onClick={handleCreateSubmit}
            >
              <Plus className="size-3.5" />
              {creatingExercise
                ? 'Creating...'
                : mode === 'swap'
                  ? 'Create & Swap'
                  : 'Create & Add'}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* Search + Filters */}
          <div className={cn('space-y-2.5', !isSheet ? 'border-b border-card-divider p-3.5' : 'pb-3')}>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground-1" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search squat, bench, plank, cable..."
                aria-label="Search exercises"
                className="h-9 pl-9 pr-8 text-sm mobile:h-11"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground-1 hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            {/* Muscle group horizontal chips */}
            <div
              className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar"
              role="group"
              aria-label="Filter by muscle group"
            >
              {PICKER_MUSCLE_CHIPS.map((chip) => {
                const active = muscleFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMuscleFilter(chip.id)}
                    className={cn(
                      'shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors mobile:min-h-9 mobile:px-3.5',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-surface text-muted-foreground-2 hover:bg-surface-hover hover:text-foreground'
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {/* Equipment + Scope selects */}
            <div className="grid grid-cols-2 gap-2">
              <NativeSelect
                aria-label="Filter by equipment"
                value={equipmentFilter}
                onChange={(e) =>
                  setEquipmentFilter(e.target.value as 'all' | ExerciseEquipment)
                }
                className="h-8.5 py-1 text-xs capitalize mobile:h-10"
              >
                <option value="all">All equipment</option>
                {EQUIPMENT_OPTIONS.map((eq) => (
                  <option key={eq} value={eq}>
                    {eq.replace('_', ' ')}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label="Filter by exercise source"
                value={scopeFilter}
                onChange={(e) =>
                  setScopeFilter(e.target.value as 'all' | 'custom' | 'library')
                }
                className="h-8.5 py-1 text-xs mobile:h-10"
              >
                <option value="all">All exercises</option>
                <option value="custom">My custom</option>
                <option value="library">SpotMe library</option>
              </NativeSelect>
            </div>
          </div>

          {/* Exercise Results */}
          <div
            className={cn(
              'flex-1 overflow-y-auto hs-scrollbar',
              !isSheet ? 'p-3 space-y-3' : 'max-h-[48dvh] space-y-3 pe-0.5'
            )}
          >
            {/* Recently used quick strip */}
            {!hasActiveFilters && recentExercises.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground-1">
                  <Clock className="size-3" /> Recently used
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentExercises.slice(0, 6).map((ex) => {
                    const count = dayExerciseCounts[ex.id] ?? 0;
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => handlePick(ex)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-layer-line bg-surface/60 px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:bg-primary/10 mobile:min-h-10"
                      >
                        <Plus className="size-3 text-primary" />
                        <span className="max-w-[150px] truncate">{ex.name}</span>
                        {count > 0 && (
                          <span className="rounded-full bg-primary/15 px-1.5 text-[10px] font-bold text-primary">
                            ×{count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Main list */}
            {filteredExercises.length === 0 ? (
              <div className="rounded-xl border border-dashed border-layer-line px-4 py-6 text-center space-y-2.5">
                <p className="text-sm font-semibold text-foreground">No matching exercises</p>
                <p className="text-xs text-muted-foreground-1">
                  {search.trim()
                    ? `Create "${search.trim()}" directly as a custom exercise without leaving this plan.`
                    : 'Try clearing a filter or create a custom exercise.'}
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  {hasActiveFilters && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSearch('');
                        setMuscleFilter('all');
                        setEquipmentFilter('all');
                        setScopeFilter('all');
                      }}
                    >
                      Reset filters
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="soft"
                    size="sm"
                    onClick={() => openCreateForm(search.trim())}
                  >
                    <Plus className="size-3.5" />
                    {search.trim() ? `Create "${search.trim()}"` : 'Create Custom Exercise'}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredExercises.map((ex) => {
                  const countInDay = dayExerciseCounts[ex.id] ?? 0;
                  const recentlyAdded = justAddedId === ex.id;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => handlePick(ex)}
                      className={cn(
                        'group flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all mobile:min-h-[56px]',
                        recentlyAdded
                          ? 'border-emerald-500/50 bg-emerald-500/10'
                          : 'border-layer-line bg-layer hover:border-primary hover:bg-primary/5'
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {ex.name}
                          </p>
                          {ex.owner_trainer_id && (
                            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                              Custom
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground-1 capitalize">
                          {ex.equipment.replace('_', ' ')}
                          {ex.primary_muscles.length > 0 &&
                            ` · ${ex.primary_muscles.map((m) => m.replace('_', ' ')).join(', ')}`}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {mode === 'add' && countInDay > 0 && (
                          <Badge variant="default" className="px-2 py-0.5 text-[11px] font-bold">
                            {countInDay === 1 ? 'Added' : `×${countInDay}`}
                          </Badge>
                        )}
                        <span
                          className={cn(
                            'inline-flex size-7 items-center justify-center rounded-lg transition-colors mobile:size-9',
                            recentlyAdded
                              ? 'bg-emerald-500 text-white'
                              : 'bg-surface text-foreground group-hover:bg-primary group-hover:text-primary-foreground'
                          )}
                        >
                          {recentlyAdded ? (
                            <Check className="size-3.5" />
                          ) : mode === 'swap' ? (
                            <ArrowLeftRight className="size-3.5" />
                          ) : (
                            <Plus className="size-3.5" />
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mobile / Sheet Footer with live count + Done button */}
          {isSheet && onClose && (
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-overlay-divider pt-3">
              <span className="text-xs font-semibold text-muted-foreground-1">
                {mode === 'swap'
                  ? 'Tap any exercise to replace'
                  : `${targetDayExerciseTotal} exercise${targetDayExerciseTotal === 1 ? '' : 's'} in ${targetDayName || 'day'}`}
              </span>
              <Button type="button" size="sm" onClick={onClose}>
                Done
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
