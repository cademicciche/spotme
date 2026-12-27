import { useEffect, useMemo, useState } from 'react';
import { Dumbbell, Edit2, Plus, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import { useDeviceMode } from '@/hooks/useDeviceMode';
import { useExercisesStore } from '@/stores';
import type {
  Exercise,
  ExerciseDifficulty,
  ExerciseEquipment,
  ExerciseType,
  MeasurementType,
} from '@/types/database';
import { toast } from 'sonner';

const EQUIPMENT_OPTIONS: ExerciseEquipment[] = [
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

const TYPE_OPTIONS: ExerciseType[] = [
  'strength',
  'hypertrophy',
  'cardio',
  'mobility',
  'plyometric',
  'core',
];

const DIFFICULTY_OPTIONS: ExerciseDifficulty[] = ['beginner', 'intermediate', 'advanced'];

const MEASUREMENT_LABELS: Record<MeasurementType, string> = {
  weight_reps: 'Weighted (Weight × Reps)',
  bodyweight_reps: 'Bodyweight (Reps)',
  duration: 'Timed (Duration)',
  distance_duration: 'Distance & Time',
};

const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'rear_delts',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'core',
  'forearms',
  'traps',
];

interface ExerciseFormState {
  id?: string;
  name: string;
  instructions: string;
  equipment: ExerciseEquipment;
  exercise_type: ExerciseType;
  difficulty: ExerciseDifficulty;
  measurement_type: MeasurementType;
  primary_muscles: string;
  secondary_muscles: string;
  demo_media_url: string;
}

const emptyForm: ExerciseFormState = {
  name: '',
  instructions: '',
  equipment: 'dumbbell',
  exercise_type: 'strength',
  difficulty: 'intermediate',
  measurement_type: 'weight_reps',
  primary_muscles: 'chest',
  secondary_muscles: '',
  demo_media_url: '',
};

export function ExerciseLibraryPage() {
  const { profile } = useAuth();
  const { isMobile } = useDeviceMode();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const exercises = useExercisesStore((s) => s.items);
  const loading = useExercisesStore((s) => s.loading);
  const saving = useExercisesStore((s) => s.saving);
  const error = useExercisesStore((s) => s.error);
  const fetchExercises = useExercisesStore((s) => s.fetchExercises);
  const saveExercise = useExercisesStore((s) => s.saveExercise);
  const archiveExercise = useExercisesStore((s) => s.archiveExercise);

  const [search, setSearch] = useState('');
  const [muscleFilter, setMuscleFilter] = useState('all');
  const [equipmentFilter, setEquipmentFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'custom' | 'global'>('all');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<ExerciseFormState>(emptyForm);

  useEffect(() => {
    if (!profile?.id) return;
    fetchExercises().catch(() => {});
  }, [profile?.id, fetchExercises]);

  const handleSaveExercise = async (state: ExerciseFormState) => {
    if (!profile?.id) return;
    const payload = {
      owner_trainer_id: profile.id,
      name: state.name.trim(),
      instructions: state.instructions.trim(),
      equipment: state.equipment,
      exercise_type: state.exercise_type,
      difficulty: state.difficulty,
      measurement_type: state.measurement_type,
      primary_muscles: state.primary_muscles
        .split(',')
        .map((m) => m.trim().toLowerCase())
        .filter(Boolean),
      secondary_muscles: state.secondary_muscles
        .split(',')
        .map((m) => m.trim().toLowerCase())
        .filter(Boolean),
      demo_media_url: state.demo_media_url.trim() || null,
    };

    try {
      await saveExercise(payload, state.id);
      setDialogOpen(false);
      setForm(emptyForm);
      toast.success(state.id ? 'Custom exercise updated' : 'Custom exercise created');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to save exercise');
    }
  };

  const handleArchiveExercise = async (id: string) => {
    try {
      await archiveExercise(id);
      toast.success('Custom exercise archived');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to archive exercise');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exercises.filter((ex) => {
      if (scopeFilter === 'custom' && ex.owner_trainer_id !== profile?.id) return false;
      if (scopeFilter === 'global' && ex.owner_trainer_id !== null) return false;
      if (equipmentFilter !== 'all' && ex.equipment !== equipmentFilter) return false;
      if (typeFilter !== 'all' && ex.exercise_type !== typeFilter) return false;
      if (difficultyFilter !== 'all' && ex.difficulty !== difficultyFilter) return false;
      if (
        muscleFilter !== 'all' &&
        !ex.primary_muscles.includes(muscleFilter) &&
        !ex.secondary_muscles.includes(muscleFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.instructions.toLowerCase().includes(q) ||
        ex.primary_muscles.some((m) => m.includes(q))
      );
    });
  }, [
    exercises,
    search,
    muscleFilter,
    equipmentFilter,
    typeFilter,
    difficultyFilter,
    scopeFilter,
    profile?.id,
  ]);

  const openCreate = () => {
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (ex: Exercise) => {
    setForm({
      id: ex.id,
      name: ex.name,
      instructions: ex.instructions,
      equipment: ex.equipment,
      exercise_type: ex.exercise_type,
      difficulty: ex.difficulty,
      measurement_type: ex.measurement_type,
      primary_muscles: ex.primary_muscles.join(', '),
      secondary_muscles: ex.secondary_muscles.join(', '),
      demo_media_url: ex.demo_media_url ?? '',
    });
    setDialogOpen(true);
  };

  const activeFilterCount =
    (muscleFilter !== 'all' ? 1 : 0) +
    (equipmentFilter !== 'all' ? 1 : 0) +
    (typeFilter !== 'all' ? 1 : 0) +
    (difficultyFilter !== 'all' ? 1 : 0) +
    (scopeFilter !== 'all' ? 1 : 0);

  const clearFilters = () => {
    setMuscleFilter('all');
    setEquipmentFilter('all');
    setTypeFilter('all');
    setDifficultyFilter('all');
    setScopeFilter('all');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Exercise Library"
        description="Browse global movements or create private custom exercises for your clients."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Custom Exercise
          </Button>
        }
      />

      {/* Filters */}
      {isMobile ? (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground-1" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search exercises or cues..."
                className="pl-10"
              />
            </div>
            <Button
              type="button"
              variant={mobileFiltersOpen || activeFilterCount > 0 ? 'soft' : 'outline'}
              onClick={() => setMobileFiltersOpen((v) => !v)}
              aria-expanded={mobileFiltersOpen}
              className="shrink-0"
            >
              <SlidersHorizontal className="size-4" />
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Button>
          </div>

          {mobileFiltersOpen && (
            <Card>
              <CardContent className="grid grid-cols-1 gap-2.5 p-4">
                <NativeSelect
                  aria-label="Filter by muscle group"
                  value={muscleFilter}
                  onChange={(e) => setMuscleFilter(e.target.value)}
                >
                  <option value="all">All muscles</option>
                  {MUSCLE_GROUPS.map((m) => (
                    <option key={m} value={m}>
                      {m.replace('_', ' ')}
                    </option>
                  ))}
                </NativeSelect>
                <NativeSelect
                  aria-label="Filter by equipment"
                  value={equipmentFilter}
                  onChange={(e) => setEquipmentFilter(e.target.value)}
                >
                  <option value="all">All equipment</option>
                  {EQUIPMENT_OPTIONS.map((eq) => (
                    <option key={eq} value={eq}>
                      {eq.replace('_', ' ')}
                    </option>
                  ))}
                </NativeSelect>
                <div className="grid grid-cols-2 gap-2.5">
                  <NativeSelect
                    aria-label="Filter by type"
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                  >
                    <option value="all">All types</option>
                    {TYPE_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </NativeSelect>
                  <NativeSelect
                    aria-label="Filter by difficulty"
                    value={difficultyFilter}
                    onChange={(e) => setDifficultyFilter(e.target.value)}
                  >
                    <option value="all">Any level</option>
                    {DIFFICULTY_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <NativeSelect
                  aria-label="Filter by ownership"
                  value={scopeFilter}
                  onChange={(e) => setScopeFilter(e.target.value as 'all' | 'custom' | 'global')}
                >
                  <option value="all">All exercises</option>
                  <option value="global">Global library</option>
                  <option value="custom">My custom exercises</option>
                </NativeSelect>
                {activeFilterCount > 0 && (
                  <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      ) : (
        <Card>
          <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search exercises or cues..."
                className="pl-10"
              />
            </div>
            <NativeSelect
              aria-label="Filter by muscle group"
              value={muscleFilter}
              onChange={(e) => setMuscleFilter(e.target.value)}
            >
              <option value="all">All muscles</option>
              {MUSCLE_GROUPS.map((m) => (
                <option key={m} value={m}>
                  {m.replace('_', ' ')}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label="Filter by equipment"
              value={equipmentFilter}
              onChange={(e) => setEquipmentFilter(e.target.value)}
            >
              <option value="all">All equipment</option>
              {EQUIPMENT_OPTIONS.map((eq) => (
                <option key={eq} value={eq}>
                  {eq.replace('_', ' ')}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label="Filter by type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="all">All types</option>
              {TYPE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </NativeSelect>
            <div className="flex gap-2">
              <NativeSelect
                aria-label="Filter by difficulty"
                value={difficultyFilter}
                onChange={(e) => setDifficultyFilter(e.target.value)}
              >
                <option value="all">Any level</option>
                {DIFFICULTY_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label="Filter by ownership"
                value={scopeFilter}
                onChange={(e) => setScopeFilter(e.target.value as 'all' | 'custom' | 'global')}
              >
                <option value="all">All</option>
                <option value="global">Global</option>
                <option value="custom">Mine</option>
              </NativeSelect>
            </div>
          </CardContent>
        </Card>
      )}

      {loading && exercises.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <Skeleton key={n} className="h-36" />
          ))}
        </div>
      ) : error && exercises.length === 0 ? (
        <ErrorState message={error} onRetry={() => fetchExercises()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Dumbbell className="h-6 w-6" />}
          title="No exercises match your filters"
          description="Try clearing a filter or create a custom exercise tailored to your coaching style."
          action={
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Create custom exercise
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((ex) => {
            const isMine = ex.owner_trainer_id === profile?.id;
            return (
              <Card key={ex.id} className="flex flex-col justify-between">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-foreground">{ex.name}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {MEASUREMENT_LABELS[ex.measurement_type]}
                      </p>
                    </div>
                    {isMine ? (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Edit ${ex.name}`}
                          onClick={() => openEdit(ex)}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Archive ${ex.name}`}
                          onClick={() => handleArchiveExercise(ex.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    ) : (
                      <Badge variant="outline">Global</Badge>
                    )}
                  </div>

                  <p className="mt-2.5 line-clamp-3 text-xs text-muted-foreground">
                    {ex.instructions || 'No coaching instructions added.'}
                  </p>

                  <div className="mt-3.5 flex flex-wrap gap-1.5">
                    <Badge variant="secondary" className="capitalize">
                      {ex.equipment.replace('_', ' ')}
                    </Badge>
                    <Badge variant="outline" className="capitalize">
                      {ex.exercise_type}
                    </Badge>
                    <Badge variant="outline" className="capitalize">
                      {ex.difficulty}
                    </Badge>
                    {ex.primary_muscles.map((m) => (
                      <Badge key={m} className="capitalize">
                        {m.replace('_', ' ')}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Custom Exercise Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{form.id ? 'Edit Custom Exercise' : 'New Custom Exercise'}</DialogTitle>
            <DialogDescription>
              Private custom exercises are visible only to you and clients assigned a plan using
              them.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.name.trim()) return;
              handleSaveExercise(form);
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="ex-name">Exercise name</Label>
              <Input
                id="ex-name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Tempo Front Foot Elevated Split Squat"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ex-measure">Measurement type</Label>
                <NativeSelect
                  id="ex-measure"
                  value={form.measurement_type}
                  onChange={(e) =>
                    setForm({ ...form, measurement_type: e.target.value as MeasurementType })
                  }
                >
                  {Object.entries(MEASUREMENT_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ex-equip">Equipment</Label>
                <NativeSelect
                  id="ex-equip"
                  value={form.equipment}
                  onChange={(e) =>
                    setForm({ ...form, equipment: e.target.value as ExerciseEquipment })
                  }
                >
                  {EQUIPMENT_OPTIONS.map((eq) => (
                    <option key={eq} value={eq}>
                      {eq.replace('_', ' ')}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ex-type">Type</Label>
                <NativeSelect
                  id="ex-type"
                  value={form.exercise_type}
                  onChange={(e) =>
                    setForm({ ...form, exercise_type: e.target.value as ExerciseType })
                  }
                >
                  {TYPE_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ex-diff">Difficulty</Label>
                <NativeSelect
                  id="ex-diff"
                  value={form.difficulty}
                  onChange={(e) =>
                    setForm({ ...form, difficulty: e.target.value as ExerciseDifficulty })
                  }
                >
                  {DIFFICULTY_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ex-prim">Primary muscles (comma-separated)</Label>
                <Input
                  id="ex-prim"
                  value={form.primary_muscles}
                  onChange={(e) => setForm({ ...form, primary_muscles: e.target.value })}
                  placeholder="quads, glutes"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ex-sec">Secondary muscles</Label>
                <Input
                  id="ex-sec"
                  value={form.secondary_muscles}
                  onChange={(e) => setForm({ ...form, secondary_muscles: e.target.value })}
                  placeholder="hamstrings, core"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ex-inst">Instructions &amp; coaching cues</Label>
              <Textarea
                id="ex-inst"
                value={form.instructions}
                onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                placeholder="Control the 3-second descent and pause 1 second at the bottom."
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ex-media">Demonstration media URL (optional)</Label>
              <Input
                id="ex-media"
                type="url"
                value={form.demo_media_url}
                onChange={(e) => setForm({ ...form, demo_media_url: e.target.value })}
                placeholder="https://..."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save Exercise'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
