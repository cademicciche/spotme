import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  GripVertical,
  Plus,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/feedback';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import { displayToKg, kgToDisplay } from '@/lib/units';
import { WEEKDAY_NAMES } from '@/lib/utils';
import { useExercisesStore, useWorkoutPlansStore } from '@/stores';
import type { Exercise, PlanScheduleMode, WeightUnit } from '@/types/database';
import { toast } from 'sonner';

const EMPTY_DAYS: never[] = [];

interface DraftExercise {
  localId: string;
  exercise_id: string;
  exercise_name: string;
  measurement_type: Exercise['measurement_type'];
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
  notes: string;
}

interface DraftDay {
  localId: string;
  name: string;
  week_number: number;
  day_of_week: number | null;
  notes: string;
  is_rest_day: boolean;
  exercises: DraftExercise[];
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function SortableExerciseRow({
  item,
  index,
  total,
  unit,
  onChange,
  onMove,
  onRemove,
}: {
  item: DraftExercise;
  index: number;
  total: number;
  unit: WeightUnit;
  onChange: (next: DraftExercise) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.localId,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="rounded-xl border border-layer-line bg-layer p-3.5 shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="cursor-grab rounded-lg p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing mobile:inline-flex mobile:size-11 mobile:items-center mobile:justify-center mobile:rounded-xl"
            aria-label={`Drag to reorder ${item.exercise_name}`}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4 mobile:size-5" />
          </button>
          <span className="font-bold text-sm text-foreground">{item.exercise_name}</span>
          {item.superset_group && (
            <Badge variant="default">Superset {item.superset_group}</Badge>
          )}
          <Badge variant="outline" className="text-[11px]">
            {item.measurement_type.replace('_', ' ')}
          </Badge>
        </div>

        {/* Accessible keyboard/touch reorder controls */}
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label={`Move ${item.exercise_name} up`}
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            aria-label={`Move ${item.exercise_name} down`}
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onRemove}
            aria-label={`Remove ${item.exercise_name}`}
          >
            <Trash2 className="h-3.5 w-3.5 text-destructive" />
          </Button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
        <div>
          <Label className="text-[11px] text-muted-foreground">Warmup Sets</Label>
          <Input
            type="number"
            min={0}
            max={10}
            value={item.warmup_sets}
            onChange={(e) => onChange({ ...item, warmup_sets: Number(e.target.value) || 0 })}
            className="mt-1 h-9"
          />
        </div>
        <div>
          <Label className="text-[11px] text-muted-foreground">Working Sets</Label>
          <Input
            type="number"
            min={1}
            max={20}
            value={item.working_sets}
            onChange={(e) =>
              onChange({ ...item, working_sets: Math.max(1, Number(e.target.value) || 1) })
            }
            className="mt-1 h-9"
          />
        </div>

        {(item.measurement_type === 'weight_reps' || item.measurement_type === 'bodyweight_reps') && (
          <>
            <div>
              <Label className="text-[11px] text-muted-foreground">Rep Min</Label>
              <Input
                type="number"
                min={1}
                value={item.rep_min}
                onChange={(e) => onChange({ ...item, rep_min: e.target.value })}
                placeholder="8"
                className="mt-1 h-9"
              />
            </div>
            <div>
              <Label className="text-[11px] text-muted-foreground">Rep Max</Label>
              <Input
                type="number"
                min={1}
                value={item.rep_max}
                onChange={(e) => onChange({ ...item, rep_max: e.target.value })}
                placeholder="10"
                className="mt-1 h-9"
              />
            </div>
          </>
        )}

        {item.measurement_type === 'weight_reps' && (
          <div>
            <Label className="text-[11px] text-muted-foreground">Target ({unit})</Label>
            <Input
              type="number"
              step="0.5"
              min={0}
              value={item.target_weight_display}
              onChange={(e) => onChange({ ...item, target_weight_display: e.target.value })}
              placeholder="135"
              className="mt-1 h-9"
            />
          </div>
        )}

        {(item.measurement_type === 'duration' || item.measurement_type === 'distance_duration') && (
          <div>
            <Label className="text-[11px] text-muted-foreground">Duration (sec)</Label>
            <Input
              type="number"
              min={1}
              value={item.target_duration_sec}
              onChange={(e) => onChange({ ...item, target_duration_sec: e.target.value })}
              placeholder="60"
              className="mt-1 h-9"
            />
          </div>
        )}

        {item.measurement_type === 'distance_duration' && (
          <div>
            <Label className="text-[11px] text-muted-foreground">Distance (m)</Label>
            <Input
              type="number"
              min={1}
              value={item.target_distance_m}
              onChange={(e) => onChange({ ...item, target_distance_m: e.target.value })}
              placeholder="1000"
              className="mt-1 h-9"
            />
          </div>
        )}

        <div>
          <Label className="text-[11px] text-muted-foreground">Rest (sec)</Label>
          <Input
            type="number"
            min={0}
            step={15}
            value={item.rest_seconds}
            onChange={(e) => onChange({ ...item, rest_seconds: Number(e.target.value) || 0 })}
            className="mt-1 h-9"
          />
        </div>
        <div>
          <Label className="text-[11px] text-muted-foreground">Superset / Tempo</Label>
          <div className="mt-1 flex gap-1">
            <Input
              value={item.superset_group}
              onChange={(e) =>
                onChange({ ...item, superset_group: e.target.value.toUpperCase().slice(0, 2) })
              }
              placeholder="A"
              className="h-9 w-12 text-center"
              title="Superset group letter (e.g. A, B)"
            />
            <Input
              value={item.tempo}
              onChange={(e) => onChange({ ...item, tempo: e.target.value })}
              placeholder="3-1-1-0"
              className="h-9 flex-1"
              title="Tempo (eccentric-pause-concentric-top)"
            />
          </div>
        </div>
      </div>

      <div className="mt-2.5">
        <Input
          value={item.notes}
          onChange={(e) => onChange({ ...item, notes: e.target.value })}
          placeholder="Coaching notes for this exercise (optional)..."
          className="h-8.5 text-xs mobile:h-11 mobile:text-base"
        />
      </div>
    </div>
  );
}

export function PlanBuilderPage() {
  const { planId } = useParams<{ planId: string }>();
  const isNew = !planId || planId === 'new';
  const { profile } = useAuth();
  const navigate = useNavigate();
  const unit = profile?.preferred_unit ?? 'lb';

  const exercises = useExercisesStore((s) => s.items);
  const fetchExercises = useExercisesStore((s) => s.fetchExercises);

  const storedPlan = useWorkoutPlansStore((s) =>
    !isNew && planId ? (s.plansById[planId] ?? null) : null
  );
  const storedVersion = useWorkoutPlansStore((s) =>
    storedPlan?.current_version_id
      ? (s.versionsById[storedPlan.current_version_id] ?? null)
      : null
  );
  const storedDays = useWorkoutPlansStore((s) =>
    storedPlan?.current_version_id
      ? (s.daysByVersionId[storedPlan.current_version_id] ?? EMPTY_DAYS)
      : EMPTY_DAYS
  );
  const detailLoading = useWorkoutPlansStore((s) => s.detailLoading);
  const saving = useWorkoutPlansStore((s) => s.saving);
  const fetchPlanDetail = useWorkoutPlansStore((s) => s.fetchPlanDetail);
  const publishPlan = useWorkoutPlansStore((s) => s.publishPlan);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [durationWeeks, setDurationWeeks] = useState(4);
  const [scheduleMode, setScheduleMode] = useState<PlanScheduleMode>('weekly');
  const [changeNotes, setChangeNotes] = useState('');
  const [updateActiveAssignments, setUpdateActiveAssignments] = useState(true);
  const [currentVersionNumber, setCurrentVersionNumber] = useState(0);
  const [days, setDays] = useState<DraftDay[]>([
    {
      localId: uid(),
      name: 'Day 1 — Full Body Strength',
      week_number: 1,
      day_of_week: 1,
      notes: '',
      is_rest_day: false,
      exercises: [],
    },
  ]);

  const [pickerDayId, setPickerDayId] = useState<string | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    if (!profile?.id) return;
    fetchExercises().catch(() => {});
  }, [profile?.id, fetchExercises]);

  useEffect(() => {
    if (isNew || !planId) return;
    fetchPlanDetail(planId).catch(() => {});
  }, [isNew, planId, fetchPlanDetail]);

  useEffect(() => {
    if (isNew || !storedPlan) return;
    const versionNumber =
      storedVersion?.version_number ?? storedPlan.current_version?.version_number ?? 1;
    setName(storedPlan.name);
    setDescription(storedPlan.description);
    setDurationWeeks(storedPlan.duration_weeks);
    setScheduleMode(storedPlan.schedule_mode);
    setCurrentVersionNumber(versionNumber);
    if (storedDays.length > 0) {
      setDays(
        storedDays.map((d) => ({
          localId: uid(),
          name: d.name,
          week_number: d.week_number,
          day_of_week: d.day_of_week,
          notes: d.notes,
          is_rest_day: d.is_rest_day,
          exercises: [...(d.plan_exercises ?? [])]
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((pe) => {
              const dispWeight = kgToDisplay(pe.target_weight_kg, unit);
              return {
                localId: uid(),
                exercise_id: pe.exercise_id,
                exercise_name: pe.exercise?.name ?? 'Exercise',
                measurement_type: pe.exercise?.measurement_type ?? 'weight_reps',
                superset_group: pe.superset_group ?? '',
                warmup_sets: pe.warmup_sets,
                working_sets: pe.working_sets,
                rep_min: pe.rep_min != null ? String(pe.rep_min) : '',
                rep_max: pe.rep_max != null ? String(pe.rep_max) : '',
                target_weight_display: dispWeight != null ? String(dispWeight) : '',
                target_duration_sec:
                  pe.target_duration_sec != null ? String(pe.target_duration_sec) : '',
                target_distance_m:
                  pe.target_distance_m != null ? String(pe.target_distance_m) : '',
                rest_seconds: pe.rest_seconds,
                tempo: pe.tempo ?? '',
                notes: pe.notes,
              };
            }),
        }))
      );
    }
  }, [isNew, storedPlan, storedVersion, storedDays, unit]);

  const addDay = () => {
    const nextIdx = days.length + 1;
    setDays((prev) => [
      ...prev,
      {
        localId: uid(),
        name: `Day ${nextIdx}`,
        week_number: 1,
        day_of_week: nextIdx % 7,
        notes: '',
        is_rest_day: false,
        exercises: [],
      },
    ]);
  };

  const updateDay = (localId: string, updater: (d: DraftDay) => DraftDay) => {
    setDays((prev) => prev.map((d) => (d.localId === localId ? updater(d) : d)));
  };

  const addExerciseToDay = (dayLocalId: string, ex: Exercise) => {
    updateDay(dayLocalId, (d) => ({
      ...d,
      exercises: [
        ...d.exercises,
        {
          localId: uid(),
          exercise_id: ex.id,
          exercise_name: ex.name,
          measurement_type: ex.measurement_type,
          superset_group: '',
          warmup_sets: ex.measurement_type === 'weight_reps' ? 1 : 0,
          working_sets: 3,
          rep_min: ex.measurement_type === 'weight_reps' || ex.measurement_type === 'bodyweight_reps' ? '8' : '',
          rep_max: ex.measurement_type === 'weight_reps' || ex.measurement_type === 'bodyweight_reps' ? '12' : '',
          target_weight_display: '',
          target_duration_sec: ex.measurement_type === 'duration' ? '45' : '',
          target_distance_m: ex.measurement_type === 'distance_duration' ? '1000' : '',
          rest_seconds: 90,
          tempo: '',
          notes: '',
        },
      ],
    }));
    setPickerDayId(null);
    setPickerSearch('');
  };

  const handleDragEnd = (dayLocalId: string, event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    updateDay(dayLocalId, (d) => {
      const oldIdx = d.exercises.findIndex((e) => e.localId === active.id);
      const newIdx = d.exercises.findIndex((e) => e.localId === over.id);
      return { ...d, exercises: arrayMove(d.exercises, oldIdx, newIdx) };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !name.trim()) {
      toast.error('Plan name is required');
      return;
    }

    try {
      const { planId: targetPlanId, version } = await publishPlan({
        planId: isNew ? undefined : planId,
        trainerId: profile.id,
        name,
        description,
        durationWeeks,
        scheduleMode,
        changeNotes,
        currentVersionNumber,
        updateActiveAssignments,
        days: days.map((d) => ({
          name: d.name,
          week_number: d.week_number,
          day_of_week: d.day_of_week,
          notes: d.notes,
          is_rest_day: d.is_rest_day,
          exercises: d.exercises.map((ex) => ({
            exercise_id: ex.exercise_id,
            superset_group: ex.superset_group.trim() || null,
            warmup_sets: ex.warmup_sets,
            working_sets: ex.working_sets,
            rep_min: ex.rep_min ? Number(ex.rep_min) : null,
            rep_max: ex.rep_max ? Number(ex.rep_max) : null,
            target_weight_kg: ex.target_weight_display
              ? displayToKg(Number(ex.target_weight_display), unit)
              : null,
            target_duration_sec: ex.target_duration_sec ? Number(ex.target_duration_sec) : null,
            target_distance_m: ex.target_distance_m ? Number(ex.target_distance_m) : null,
            rest_seconds: ex.rest_seconds,
            tempo: ex.tempo.trim() || null,
            notes: ex.notes.trim(),
          })),
        })),
      });

      setCurrentVersionNumber(version.version_number);
      setChangeNotes('');
      toast.success(
        isNew
          ? 'Workout plan created (v1)'
          : `Saved immutable version v${version.version_number} (past workouts preserved)`
      );
      if (isNew) {
        navigate(`/trainer/plans/${targetPlanId}`, { replace: true });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save plan');
    }
  };

  if (!isNew && detailLoading && !storedPlan) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const pickerExercises = exercises.filter((ex) => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      ex.name.toLowerCase().includes(q) ||
      ex.equipment.includes(q) ||
      ex.primary_muscles.some((m) => m.includes(q))
    );
  });

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/trainer/plans"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Back to plans
        </Link>
        <div className="flex items-center gap-2">
          {!isNew && <Badge variant="outline">Current: v{currentVersionNumber}</Badge>}
          <Button type="submit" disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? 'Publishing...' : isNew ? 'Publish Plan (v1)' : `Publish v${currentVersionNumber + 1}`}
          </Button>
        </div>
      </div>

      {/* Plan Metadata */}
      <Card>
        <CardHeader>
          <CardTitle>{isNew ? 'Create Workout Plan' : 'Edit Workout Plan'}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="plan-name">Plan name</Label>
              <Input
                id="plan-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="4-Day Upper / Lower Strength"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-weeks">Duration (weeks)</Label>
              <Input
                id="plan-weeks"
                type="number"
                min={1}
                max={52}
                value={durationWeeks}
                onChange={(e) => setDurationWeeks(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-mode">Schedule mode</Label>
              <NativeSelect
                id="plan-mode"
                value={scheduleMode}
                onChange={(e) => setScheduleMode(e.target.value as PlanScheduleMode)}
              >
                <option value="weekly">Repeating weekly</option>
                <option value="multi_week">Multi-week progression</option>
              </NativeSelect>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plan-desc">Description</Label>
            <Textarea
              id="plan-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Outline program focus, weekly split, and progression strategy..."
            />
          </div>

          {!isNew && (
            <div className="grid gap-4 rounded-lg border border-line-2 bg-surface/60 p-3.5 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="change-notes" className="text-xs">
                  Version change notes
                </Label>
                <Input
                  id="change-notes"
                  value={changeNotes}
                  onChange={(e) => setChangeNotes(e.target.value)}
                  placeholder="e.g. Increased squat working sets to 4"
                  className="py-2"
                />
              </div>
              <label className="flex items-center gap-2.5 self-end pb-1 text-xs font-medium text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateActiveAssignments}
                  onChange={(e) => setUpdateActiveAssignments(e.target.checked)}
                  className="size-4 shrink-0 rounded-sm border-input text-primary focus:ring-primary"
                />
                Apply this new version to future workouts for active assigned clients (completed
                history stays immutable)
              </label>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Workout Days */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Workout Days ({days.length})</h2>
          <Button type="button" variant="outline" size="sm" onClick={addDay}>
            <Plus className="h-4 w-4" /> Add Day
          </Button>
        </div>

        {days.map((day, dayIdx) => (
          <Card key={day.localId}>
            <CardHeader className="pb-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[200px] space-y-1">
                  <Label className="text-xs text-muted-foreground">Day Name</Label>
                  <Input
                    value={day.name}
                    onChange={(e) =>
                      updateDay(day.localId, (d) => ({ ...d, name: e.target.value }))
                    }
                    placeholder="Upper Body Push"
                  />
                </div>
                {scheduleMode === 'multi_week' && (
                  <div className="w-24 space-y-1">
                    <Label className="text-xs text-muted-foreground">Week #</Label>
                    <Input
                      type="number"
                      min={1}
                      max={durationWeeks}
                      value={day.week_number}
                      onChange={(e) =>
                        updateDay(day.localId, (d) => ({
                          ...d,
                          week_number: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                    />
                  </div>
                )}
                <div className="w-36 space-y-1">
                  <Label className="text-xs text-muted-foreground">Weekday</Label>
                  <NativeSelect
                    value={day.day_of_week ?? ''}
                    onChange={(e) =>
                      updateDay(day.localId, (d) => ({
                        ...d,
                        day_of_week: e.target.value === '' ? null : Number(e.target.value),
                      }))
                    }
                  >
                    <option value="">Flexible</option>
                    {WEEKDAY_NAMES.map((w, idx) => (
                      <option key={w} value={idx}>
                        {w}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                {days.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${day.name}`}
                    onClick={() =>
                      setDays((prev) => prev.filter((item) => item.localId !== day.localId))
                    }
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </div>
              <Input
                value={day.notes}
                onChange={(e) =>
                  updateDay(day.localId, (d) => ({ ...d, notes: e.target.value }))
                }
                placeholder={`Day ${dayIdx + 1} warm-up or conditioning notes...`}
                className="mt-2 h-8.5 text-xs mobile:h-11 mobile:text-base"
              />
            </CardHeader>

            <CardContent className="space-y-3">
              {day.exercises.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
                  No exercises added yet.
                </div>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(ev) => handleDragEnd(day.localId, ev)}
                >
                  <SortableContext
                    items={day.exercises.map((e) => e.localId)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-2.5">
                      {day.exercises.map((ex, idx) => (
                        <SortableExerciseRow
                          key={ex.localId}
                          item={ex}
                          index={idx}
                          total={day.exercises.length}
                          unit={unit}
                          onChange={(next) =>
                            updateDay(day.localId, (d) => ({
                              ...d,
                              exercises: d.exercises.map((e) =>
                                e.localId === ex.localId ? next : e
                              ),
                            }))
                          }
                          onMove={(dir) =>
                            updateDay(day.localId, (d) => ({
                              ...d,
                              exercises: arrayMove(d.exercises, idx, idx + dir),
                            }))
                          }
                          onRemove={() =>
                            updateDay(day.localId, (d) => ({
                              ...d,
                              exercises: d.exercises.filter((e) => e.localId !== ex.localId),
                            }))
                          }
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              )}

              <Button
                type="button"
                variant="soft"
                size="sm"
                onClick={() => setPickerDayId(day.localId)}
              >
                <Plus className="h-4 w-4" /> Add Exercise from Library
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Exercise Picker Modal */}
      <Dialog open={Boolean(pickerDayId)} onOpenChange={(o) => !o && setPickerDayId(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Exercise</DialogTitle>
            <DialogDescription>
              Pick from the global SpotMe library or your custom exercises.
            </DialogDescription>
          </DialogHeader>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder="Search squat, bench, plank, run..."
              className="pl-10"
            />
          </div>
          <div className="hs-scrollbar max-h-80 space-y-1.5 overflow-y-auto pe-1">
            {pickerExercises.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => pickerDayId && addExerciseToDay(pickerDayId, ex)}
                className="flex w-full items-center justify-between rounded-lg border border-layer-line bg-layer px-3.5 py-2.5 text-left transition-colors hover:border-primary hover:bg-primary/5 cursor-pointer"
              >
                <div>
                  <p className="text-sm font-semibold text-foreground">{ex.name}</p>
                  <p className="text-xs text-muted-foreground capitalize">
                    {ex.equipment.replace('_', ' ')} • {ex.primary_muscles.join(', ')}
                  </p>
                </div>
                <Badge variant="outline" className="text-[11px]">
                  {ex.measurement_type.replace('_', ' ')}
                </Badge>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      {/* Mobile Full-Width Bottom Publish Button */}
      <div className="hidden mobile:block">
        <Button type="submit" size="lg" className="w-full" disabled={saving}>
          <Save className="size-4.5" />
          {saving ? 'Publishing...' : isNew ? 'Publish Plan (v1)' : `Publish v${currentVersionNumber + 1}`}
        </Button>
      </div>
    </form>
  );
}
