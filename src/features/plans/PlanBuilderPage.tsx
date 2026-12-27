import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { arrayMove } from '@dnd-kit/sortable';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Coffee,
  Copy,
  Dumbbell,
  LayoutGrid,
  LayoutList,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Radio,
  Save,
  SlidersHorizontal,
  Trash2,
  User,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/feedback';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import { useDeviceMode } from '@/hooks/useDeviceMode';
import { displayToKg, kgToDisplay } from '@/lib/units';
import { WEEKDAY_NAMES, cn } from '@/lib/utils';
import { useExercisesStore, usePlanAssignmentsStore, useWorkoutPlansStore } from '@/stores';
import type { ExerciseMutationPayload } from '@/stores/exercisesStore';
import type { Exercise, PlanScheduleMode, SessionMode } from '@/types/database';
import { toast } from 'sonner';
import { ExercisePickerPanel } from './ExercisePickerPanel';
import { DayExerciseList } from './ExercisePrescriptionCard';
import {
  createDefaultDay,
  createDraftExerciseFromLibrary,
  duplicateDraftDay,
  getRecentExerciseIds,
  linkExercisesAsSuperset,
  recordRecentExerciseId,
  swapDraftExercise,
  uid,
  unlinkExerciseFromSuperset,
  unlinkSupersetGroup,
  validateDraftPlan,
  type DraftDay,
  type DraftExercise,
} from './planBuilderTypes';

const EMPTY_DAYS: never[] = [];
const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function PlanBuilderPage() {
  const { planId } = useParams<{ planId: string }>();
  const isNew = !planId || planId === 'new';
  const { profile } = useAuth();
  const { isMobile } = useDeviceMode();
  const navigate = useNavigate();
  const unit = profile?.preferred_unit ?? 'lb';

  const exercises = useExercisesStore((s) => s.items);
  const exercisesSaving = useExercisesStore((s) => s.saving);
  const fetchExercises = useExercisesStore((s) => s.fetchExercises);
  const saveExercise = useExercisesStore((s) => s.saveExercise);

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
  const deletePlan = useWorkoutPlansStore((s) => s.deletePlan);
  const removeAssignmentsForPlan = usePlanAssignmentsStore((s) => s.removeAssignmentsForPlan);

  // Plan metadata state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [durationWeeks, setDurationWeeks] = useState(4);
  const [scheduleMode, setScheduleMode] = useState<PlanScheduleMode>('weekly');
  const [changeNotes, setChangeNotes] = useState('');
  const [updateActiveAssignments, setUpdateActiveAssignments] = useState(true);
  const [currentVersionNumber, setCurrentVersionNumber] = useState(0);

  // Days state
  const [days, setDays] = useState<DraftDay[]>(() => [createDefaultDay(1, 1)]);

  // Workspace navigation & UI state
  const [settingsExpanded, setSettingsExpanded] = useState(isNew);
  const [activeWeek, setActiveWeek] = useState(1);
  const [activeDayId, setActiveDayId] = useState<string>('');
  const [viewMode, setViewMode] = useState<'focused' | 'all'>('focused');
  const [desktopLibraryOpen, setDesktopLibraryOpen] = useState(true);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [pickerTargetDayId, setPickerTargetDayId] = useState<string | null>(null);
  const [swapTarget, setSwapTarget] = useState<{
    dayLocalId: string;
    exerciseLocalId: string;
  } | null>(null);
  const [expandedExerciseIds, setExpandedExerciseIds] = useState<Record<string, boolean>>({});
  const [dayNotesExpanded, setDayNotesExpanded] = useState<Record<string, boolean>>({});
  const [recentExerciseIds, setRecentExerciseIds] = useState<string[]>(() =>
    getRecentExerciseIds()
  );

  // Ensure activeDayId always points to a valid day in the active week (or first day)
  const effectiveActiveDayId = useMemo(() => {
    const inActiveWeek =
      scheduleMode === 'multi_week'
        ? days.filter((d) => d.week_number === activeWeek)
        : days;
    if (inActiveWeek.some((d) => d.localId === activeDayId)) {
      return activeDayId;
    }
    return inActiveWeek[0]?.localId ?? days[0]?.localId ?? '';
  }, [days, activeDayId, activeWeek, scheduleMode]);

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
    setSettingsExpanded(false);

    if (storedDays.length > 0) {
      const hydratedDays: DraftDay[] = storedDays.map((d) => ({
        localId: uid(),
        name: d.name,
        week_number: d.week_number,
        day_of_week: d.day_of_week,
        notes: d.notes,
        is_rest_day: d.is_rest_day,
        session_mode: d.session_mode ?? 'client_only',
        exercises: [...(d.plan_exercises ?? [])]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((pe) => {
            const dispWeight = kgToDisplay(pe.target_weight_kg, unit);
            return {
              localId: uid(),
              exercise_id: pe.exercise_id,
              exercise_name: pe.exercise?.name ?? 'Exercise',
              measurement_type: pe.exercise?.measurement_type ?? 'weight_reps',
              equipment: pe.exercise?.equipment,
              primary_muscles: pe.exercise?.primary_muscles,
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
              target_rpe: pe.target_rpe != null ? String(pe.target_rpe) : '',
              notes: pe.notes,
            };
          }),
      }));

      setDays(hydratedDays);
      setActiveWeek(hydratedDays[0].week_number || 1);
      setActiveDayId(hydratedDays[0].localId);

      // On mobile, start loaded exercises compact for effortless scanning; on desktop expand first 3
      const nextExpanded: Record<string, boolean> = {};
      hydratedDays.forEach((d) => {
        d.exercises.forEach((ex, idx) => {
          nextExpanded[ex.localId] = !isMobile && idx < 4;
        });
      });
      setExpandedExerciseIds(nextExpanded);
    }
  }, [isNew, storedPlan, storedVersion, storedDays, unit, isMobile]);

  // Derived weeks list for multi_week mode
  const weekNumbers = useMemo(() => {
    const maxInDays = days.reduce((max, d) => Math.max(max, d.week_number), 1);
    const total = Math.max(1, durationWeeks, maxInDays);
    return Array.from({ length: total }, (_, i) => i + 1);
  }, [days, durationWeeks]);

  const visibleWeekDays = useMemo(() => {
    if (scheduleMode !== 'multi_week') return days;
    return days.filter((d) => d.week_number === activeWeek);
  }, [days, scheduleMode, activeWeek]);

  const activeDay = useMemo(
    () => days.find((d) => d.localId === effectiveActiveDayId) ?? days[0] ?? null,
    [days, effectiveActiveDayId]
  );

  // Which day receives exercises from the picker
  const pickerDay = useMemo(() => {
    if (swapTarget) {
      return days.find((d) => d.localId === swapTarget.dayLocalId) ?? activeDay;
    }
    if (pickerTargetDayId) {
      return days.find((d) => d.localId === pickerTargetDayId) ?? activeDay;
    }
    return activeDay;
  }, [days, swapTarget, pickerTargetDayId, activeDay]);

  const swapExercise = useMemo(() => {
    if (!swapTarget) return null;
    const day = days.find((d) => d.localId === swapTarget.dayLocalId);
    return day?.exercises.find((e) => e.localId === swapTarget.exerciseLocalId) ?? null;
  }, [days, swapTarget]);

  const pickerDayExerciseCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!pickerDay) return counts;
    for (const ex of pickerDay.exercises) {
      counts[ex.exercise_id] = (counts[ex.exercise_id] ?? 0) + 1;
    }
    return counts;
  }, [pickerDay]);

  // Day & Exercise Mutators
  const updateDay = (localId: string, updater: (d: DraftDay) => DraftDay) => {
    setDays((prev) => prev.map((d) => (d.localId === localId ? updater(d) : d)));
  };

  const addDay = (weekOverride?: number) => {
    const targetWeek =
      scheduleMode === 'multi_week' ? (weekOverride ?? activeWeek) : 1;
    const weekDaysCount =
      scheduleMode === 'multi_week'
        ? days.filter((d) => d.week_number === targetWeek).length
        : days.length;
    const newDay = createDefaultDay(weekDaysCount + 1, targetWeek);
    setDays((prev) => [...prev, newDay]);
    setActiveWeek(targetWeek);
    setActiveDayId(newDay.localId);
  };

  const handleDuplicateDay = (day: DraftDay) => {
    const copy = duplicateDraftDay(day, {
      name: `${day.name || 'Day'} (Copy)`,
      day_of_week: day.day_of_week != null ? (day.day_of_week + 1) % 7 : null,
    });
    setDays((prev) => {
      const idx = prev.findIndex((d) => d.localId === day.localId);
      if (idx === -1) return [...prev, copy];
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    setActiveDayId(copy.localId);
    toast.success(`Duplicated "${day.name}"`);
  };

  const handleMoveDay = (dayLocalId: string, dir: -1 | 1) => {
    const scope = visibleWeekDays;
    const posInScope = scope.findIndex((d) => d.localId === dayLocalId);
    const targetPos = posInScope + dir;
    if (posInScope === -1 || targetPos < 0 || targetPos >= scope.length) return;

    const otherId = scope[targetPos].localId;
    setDays((prev) => {
      const idxA = prev.findIndex((d) => d.localId === dayLocalId);
      const idxB = prev.findIndex((d) => d.localId === otherId);
      if (idxA === -1 || idxB === -1) return prev;
      return arrayMove(prev, idxA, idxB);
    });
  };

  const handleDeleteDay = (dayLocalId: string) => {
    if (days.length <= 1) return;
    const remaining = days.filter((d) => d.localId !== dayLocalId);
    setDays(remaining);
    if (effectiveActiveDayId === dayLocalId) {
      const sameWeek =
        scheduleMode === 'multi_week'
          ? remaining.filter((d) => d.week_number === activeWeek)
          : remaining;
      setActiveDayId(sameWeek[0]?.localId ?? remaining[0]?.localId ?? '');
    }
  };

  const handleCopyWeekToNext = () => {
    const sourceDays = days.filter((d) => d.week_number === activeWeek);
    if (sourceDays.length === 0) {
      toast.error(`Week ${activeWeek} has no days to copy`);
      return;
    }
    const targetWeek = activeWeek + 1;
    const cloned = sourceDays.map((d) =>
      duplicateDraftDay(d, {
        name: d.name,
        week_number: targetWeek,
        day_of_week: d.day_of_week,
      })
    );

    setDays((prev) => [...prev, ...cloned]);
    if (targetWeek > durationWeeks) {
      setDurationWeeks(targetWeek);
    }
    setActiveWeek(targetWeek);
    setActiveDayId(cloned[0].localId);
    toast.success(`Copied ${sourceDays.length} day${sourceDays.length === 1 ? '' : 's'} to Week ${targetWeek}`);
  };

  const handleAddWeek = () => {
    const nextWeek = weekNumbers[weekNumbers.length - 1] + 1;
    setDurationWeeks((prev) => Math.max(prev, nextWeek));
    const newDay = createDefaultDay(1, nextWeek);
    setDays((prev) => [...prev, newDay]);
    setActiveWeek(nextWeek);
    setActiveDayId(newDay.localId);
  };

  const handleSelectExerciseFromPicker = (ex: Exercise) => {
    const updatedRecents = recordRecentExerciseId(ex.id);
    setRecentExerciseIds(updatedRecents);

    if (swapTarget) {
      updateDay(swapTarget.dayLocalId, (d) => ({
        ...d,
        exercises: d.exercises.map((item) =>
          item.localId === swapTarget.exerciseLocalId ? swapDraftExercise(item, ex) : item
        ),
      }));
      toast.success(`Swapped to ${ex.name}`);
      setSwapTarget(null);
      if (mobileSheetOpen) setMobileSheetOpen(false);
      return;
    }

    const targetId = pickerDay?.localId;
    if (!targetId) return;

    const draft = createDraftExerciseFromLibrary(ex);
    updateDay(targetId, (d) => ({
      ...d,
      is_rest_day: false,
      exercises: [...d.exercises, draft],
    }));
    setExpandedExerciseIds((prev) => ({ ...prev, [draft.localId]: true }));
  };

  const handleCreateCustomExercise = async (
    payload: Omit<ExerciseMutationPayload, 'owner_trainer_id'>
  ): Promise<Exercise | null> => {
    if (!profile?.id) return null;
    try {
      const created = await saveExercise({
        ...payload,
        owner_trainer_id: profile.id,
      });
      toast.success(`Created "${created.name}"`);
      return created;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create exercise');
      return null;
    }
  };

  const openPickerForDay = (dayLocalId: string) => {
    setSwapTarget(null);
    setActiveDayId(dayLocalId);
    setPickerTargetDayId(dayLocalId);
    if (isMobile) {
      setMobileSheetOpen(true);
    } else if (!desktopLibraryOpen) {
      // On desktop, open side panel (and on narrow viewports < lg where side panel is hidden, also open modal)
      setDesktopLibraryOpen(true);
    }
    if (!isMobile && typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSheetOpen(true);
    }
  };

  const openSwapForExercise = (dayLocalId: string, exerciseLocalId: string) => {
    setActiveDayId(dayLocalId);
    setSwapTarget({ dayLocalId, exerciseLocalId });
    if (isMobile) {
      setMobileSheetOpen(true);
    } else if (!desktopLibraryOpen) {
      setDesktopLibraryOpen(true);
    }
    if (!isMobile && typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSheetOpen(true);
    }
  };

  const setAllExercisesExpandedForDay = (day: DraftDay, expanded: boolean) => {
    setExpandedExerciseIds((prev) => {
      const next = { ...prev };
      for (const ex of day.exercises) {
        next[ex.localId] = expanded;
      }
      return next;
    });
  };

  const handleDeleteCurrentPlan = async () => {
    if (isNew || !planId) return;
    try {
      await deletePlan(planId);
      removeAssignmentsForPlan(planId);
      toast.success('Workout plan permanently deleted');
      setDeleteDialogOpen(false);
      navigate('/trainer/plans', { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete plan');
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!profile) return;

    const validationError = validateDraftPlan(name, days);
    if (validationError) {
      if (!name.trim()) setSettingsExpanded(true);
      toast.error(validationError);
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
          week_number: scheduleMode === 'multi_week' ? d.week_number : 1,
          day_of_week: d.day_of_week,
          notes: d.notes,
          is_rest_day: d.is_rest_day,
          session_mode: d.session_mode,
          exercises: d.is_rest_day
            ? []
            : d.exercises.map((ex) => ({
                exercise_id: ex.exercise_id,
                superset_group: ex.superset_group.trim() || null,
                warmup_sets: ex.warmup_sets,
                working_sets: ex.working_sets,
                rep_min: ex.rep_min ? Number(ex.rep_min) : null,
                rep_max: ex.rep_max ? Number(ex.rep_max) : null,
                target_weight_kg: ex.target_weight_display
                  ? displayToKg(Number(ex.target_weight_display), unit)
                  : null,
                target_duration_sec: ex.target_duration_sec
                  ? Number(ex.target_duration_sec)
                  : null,
                target_distance_m: ex.target_distance_m
                  ? Number(ex.target_distance_m)
                  : null,
                rest_seconds: ex.rest_seconds,
                tempo: ex.tempo.trim() || null,
                target_rpe: ex.target_rpe.trim() ? Number(ex.target_rpe) : null,
                notes: ex.notes.trim(),
              })),
        })),
      });

      setCurrentVersionNumber(version.version_number);
      setChangeNotes('');
      toast.success(
        isNew
          ? 'Workout plan created (v1)'
          : `Saved v${version.version_number} — past completed workouts stay unchanged`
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
        <Skeleton className="h-16" />
        <Skeleton className="h-12" />
        <Skeleton className="h-80" />
      </div>
    );
  }

  const daysToRender =
    !isMobile && viewMode === 'all'
      ? visibleWeekDays
      : activeDay &&
          (scheduleMode !== 'multi_week' || activeDay.week_number === activeWeek)
        ? [activeDay]
        : visibleWeekDays.slice(0, 1);

  const renderDayCard = (day: DraftDay, idxInScope: number, scopeTotal: number) => {
    const totalWorkingSets = day.exercises.reduce((sum, ex) => sum + ex.working_sets, 0);
    const allExpanded =
      day.exercises.length > 0 &&
      day.exercises.every((ex) => expandedExerciseIds[ex.localId] ?? true);
    const showNotesInput = dayNotesExpanded[day.localId] || Boolean(day.notes.trim());

    return (
      <Card key={day.localId} className="overflow-hidden">
        <CardHeader className="border-b border-card-divider bg-surface/35 pb-3.5">
          {/* Row 1: Day Name + Day Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="min-w-[180px] flex-1">
              <Label htmlFor={`day-name-${day.localId}`} className="sr-only">
                Day Name
              </Label>
              <Input
                id={`day-name-${day.localId}`}
                aria-label="Day Name"
                value={day.name}
                onChange={(e) =>
                  updateDay(day.localId, (d) => ({ ...d, name: e.target.value }))
                }
                placeholder="Upper Body Push"
                className="h-9.5 font-bold mobile:h-11"
              />
            </div>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={idxInScope === 0}
                onClick={() => handleMoveDay(day.localId, -1)}
                aria-label={`Move ${day.name || 'day'} earlier`}
                title="Move day earlier"
                className="mobile:size-10"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={idxInScope === scopeTotal - 1}
                onClick={() => handleMoveDay(day.localId, 1)}
                aria-label={`Move ${day.name || 'day'} later`}
                title="Move day later"
                className="mobile:size-10"
              >
                <ChevronRight className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => handleDuplicateDay(day)}
                aria-label={`Duplicate ${day.name || 'day'}`}
                title="Duplicate day"
                className="mobile:size-10"
              >
                <Copy className="size-3.5" />
              </Button>
              {days.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete ${day.name || 'day'}`}
                  title="Delete day"
                  onClick={() => handleDeleteDay(day.localId)}
                  className="mobile:size-10"
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              )}
            </div>
          </div>

          {/* Row 2: Weekday + Rest Day Toggle + Session Mode */}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <div className="w-36 mobile:flex-1">
              <NativeSelect
                aria-label={`Weekday for ${day.name || `Day ${idxInScope + 1}`}`}
                value={day.day_of_week ?? ''}
                onChange={(e) =>
                  updateDay(day.localId, (d) => ({
                    ...d,
                    day_of_week: e.target.value === '' ? null : Number(e.target.value),
                  }))
                }
                className="h-8.5 py-1 text-xs mobile:h-10"
              >
                <option value="">Flexible day</option>
                {WEEKDAY_NAMES.map((w, idx) => (
                  <option key={w} value={idx}>
                    {w}
                  </option>
                ))}
              </NativeSelect>
            </div>

            {/* Rest Day Toggle */}
            <button
              type="button"
              role="switch"
              aria-checked={day.is_rest_day}
              onClick={() =>
                updateDay(day.localId, (d) => ({ ...d, is_rest_day: !d.is_rest_day }))
              }
              className={cn(
                'inline-flex h-8.5 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors mobile:h-10 mobile:px-3',
                day.is_rest_day
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  : 'border-layer-line bg-layer text-muted-foreground-2 hover:text-foreground'
              )}
            >
              <Coffee className="size-3.5" />
              {day.is_rest_day ? 'Rest Day' : 'Mark as Rest'}
            </button>

            {/* Session Mode Segmented Control (when Training Day) */}
            {!day.is_rest_day && (
              <div
                className="inline-flex h-8.5 items-center rounded-lg border border-layer-line bg-layer p-0.5 mobile:h-10 mobile:w-full"
                role="group"
                aria-label={`Session mode for ${day.name || `Day ${idxInScope + 1}`}`}
              >
                {(
                  [
                    { value: 'client_only', label: 'Client-only', icon: User },
                    { value: 'trainer_led', label: 'Trainer-led', icon: Radio },
                  ] as const
                ).map((opt) => {
                  const active = day.session_mode === opt.value;
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        updateDay(day.localId, (d) => ({
                          ...d,
                          session_mode: opt.value as SessionMode,
                        }))
                      }
                      className={cn(
                        'inline-flex h-full items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors mobile:flex-1',
                        active
                          ? 'bg-primary text-primary-foreground shadow-2xs'
                          : 'text-muted-foreground-2 hover:text-foreground'
                      )}
                    >
                      <Icon className="size-3.5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Progressive disclosure toggle for Day Notes */}
            {!day.is_rest_day && !showNotesInput && (
              <button
                type="button"
                onClick={() =>
                  setDayNotesExpanded((prev) => ({ ...prev, [day.localId]: true }))
                }
                className="inline-flex h-8.5 items-center gap-1 rounded-lg border border-dashed border-layer-line px-2.5 text-xs font-semibold text-muted-foreground-2 hover:border-primary hover:text-primary mobile:h-10"
              >
                <MessageSquare className="size-3.5" /> + Day notes
              </button>
            )}
          </div>

          {!day.is_rest_day && showNotesInput && (
            <div className="mt-2.5">
              <Input
                aria-label={`Notes for ${day.name || `Day ${idxInScope + 1}`}`}
                value={day.notes}
                onChange={(e) =>
                  updateDay(day.localId, (d) => ({ ...d, notes: e.target.value }))
                }
                placeholder="Warm-up, conditioning finisher, or general day cues..."
                className="h-8.5 text-xs mobile:h-10 mobile:text-sm"
              />
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-3 not-first:pt-4">
          {day.is_rest_day ? (
            <div className="rounded-2xl border border-dashed border-amber-500/35 bg-amber-500/[0.05] p-5 text-center space-y-3">
              <div className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
                <Coffee className="size-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-foreground">Rest &amp; Recovery Day</p>
                <p className="mt-0.5 text-xs text-muted-foreground-1">
                  Clients see this day as scheduled recovery with no exercises to log.
                </p>
              </div>
              <Textarea
                aria-label={`Recovery notes for ${day.name || `Day ${idxInScope + 1}`}`}
                value={day.notes}
                onChange={(e) =>
                  updateDay(day.localId, (d) => ({ ...d, notes: e.target.value }))
                }
                placeholder="Optional active recovery notes (e.g. 20 min brisk walk, 10 min hip & thoracic mobility)..."
                className="min-h-[72px] text-left text-xs mobile:text-sm"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  updateDay(day.localId, (d) => ({ ...d, is_rest_day: false }))
                }
              >
                Convert to Training Day
              </Button>
            </div>
          ) : (
            <>
              {/* Exercise list toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-muted-foreground-1">
                  <span className="font-bold text-foreground">
                    {day.exercises.length} exercise{day.exercises.length === 1 ? '' : 's'}
                  </span>
                  {day.exercises.length > 0 && (
                    <>
                      <span>·</span>
                      <span>{totalWorkingSets} working sets</span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {day.exercises.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setAllExercisesExpandedForDay(day, !allExpanded)}
                      className="h-8 px-2 text-xs text-muted-foreground-2 mobile:min-h-9"
                    >
                      {allExpanded ? (
                        <>
                          <ChevronsDownUp className="size-3.5" /> Collapse all
                        </>
                      ) : (
                        <>
                          <ChevronsUpDown className="size-3.5" /> Expand all
                        </>
                      )}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="soft"
                    size="sm"
                    onClick={() => openPickerForDay(day.localId)}
                    className="h-8 px-2.5 text-xs mobile:min-h-9"
                  >
                    <Plus className="size-3.5" /> Add Exercises
                  </Button>
                </div>
              </div>

              {day.exercises.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-layer-line bg-surface/30 px-4 py-8 text-center space-y-2.5">
                  <div className="mx-auto flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Dumbbell className="size-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-foreground">No exercises yet</p>
                    <p className="mt-0.5 text-xs text-muted-foreground-1">
                      {!isMobile && desktopLibraryOpen
                        ? 'Click exercises in the Library panel on the right to add them here.'
                        : 'Open the exercise picker to add multiple exercises at once.'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="soft"
                    size="sm"
                    onClick={() => openPickerForDay(day.localId)}
                  >
                    <Plus className="size-4" /> Browse Exercise Library
                  </Button>
                </div>
              ) : (
                <DayExerciseList
                  exercises={day.exercises}
                  unit={unit}
                  expandedIds={expandedExerciseIds}
                  onToggleExpand={(exLocalId) =>
                    setExpandedExerciseIds((prev) => ({
                      ...prev,
                      [exLocalId]: !(prev[exLocalId] ?? true),
                    }))
                  }
                  onUpdateExercise={(exLocalId, next) =>
                    updateDay(day.localId, (d) => ({
                      ...d,
                      exercises: d.exercises.map((e) => (e.localId === exLocalId ? next : e)),
                    }))
                  }
                  onReorderExercises={(oldIdx, newIdx) =>
                    updateDay(day.localId, (d) => ({
                      ...d,
                      exercises: arrayMove(d.exercises, oldIdx, newIdx),
                    }))
                  }
                  onMoveExercise={(idx, dir) =>
                    updateDay(day.localId, (d) => ({
                      ...d,
                      exercises: arrayMove(d.exercises, idx, idx + dir),
                    }))
                  }
                  onDuplicateExercise={(idx) =>
                    updateDay(day.localId, (d) => {
                      const src = d.exercises[idx];
                      if (!src) return d;
                      const clone: DraftExercise = {
                        ...src,
                        localId: uid(),
                        superset_group: '',
                      };
                      const next = [...d.exercises];
                      next.splice(idx + 1, 0, clone);
                      setExpandedExerciseIds((prev) => ({ ...prev, [clone.localId]: true }));
                      return { ...d, exercises: next };
                    })
                  }
                  onSwapExercise={(exLocalId) => openSwapForExercise(day.localId, exLocalId)}
                  onLinkSuperset={(idxA, idxB) =>
                    updateDay(day.localId, (d) => ({
                      ...d,
                      exercises: linkExercisesAsSuperset(d.exercises, idxA, idxB),
                    }))
                  }
                  onUnlinkExerciseSuperset={(idx) =>
                    updateDay(day.localId, (d) => ({
                      ...d,
                      exercises: unlinkExerciseFromSuperset(d.exercises, idx),
                    }))
                  }
                  onUnlinkSupersetGroup={(groupLetter) =>
                    updateDay(day.localId, (d) => ({
                      ...d,
                      exercises: unlinkSupersetGroup(d.exercises, groupLetter),
                    }))
                  }
                  onRemoveExercise={(exLocalId) =>
                    updateDay(day.localId, (d) => {
                      const idx = d.exercises.findIndex((e) => e.localId === exLocalId);
                      const cleaned =
                        idx !== -1 ? unlinkExerciseFromSuperset(d.exercises, idx) : d.exercises;
                      return {
                        ...d,
                        exercises: cleaned.filter((e) => e.localId !== exLocalId),
                      };
                    })
                  }
                />
              )}
            </>
          )}
        </CardContent>
      </Card>
    );
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {/* Sticky Top Action Bar */}
      <div className="sticky top-0 z-20 -mx-1 rounded-2xl border border-card-line bg-card/95 px-3.5 py-2.5 shadow-xs backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {!isMobile && (
              <Link
                to="/trainer/plans"
                aria-label="Back to plans"
                className="inline-flex size-8.5 shrink-0 items-center justify-center rounded-lg border border-layer-line bg-layer text-muted-foreground-2 hover:bg-surface hover:text-foreground"
              >
                <ArrowLeft className="size-4" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => setSettingsExpanded((v) => !v)}
              className="min-w-0 flex-1 text-left group"
              aria-expanded={settingsExpanded}
            >
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-extrabold text-foreground group-hover:text-primary mobile:text-[17px]">
                  {name.trim() || (isNew ? 'Untitled Workout Plan' : 'Edit Workout Plan')}
                </h1>
                <Badge variant="outline" className="shrink-0">
                  {isNew ? 'Draft' : `v${currentVersionNumber}`}
                </Badge>
              </div>
              <p className="truncate text-xs text-muted-foreground-1">
                {durationWeeks} wk{durationWeeks === 1 ? '' : 's'} ·{' '}
                {scheduleMode === 'multi_week' ? 'Multi-week' : 'Repeating weekly'} · {days.length}{' '}
                day{days.length === 1 ? '' : 's'}
              </p>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant={settingsExpanded ? 'soft' : 'outline'}
              size="sm"
              onClick={() => setSettingsExpanded((v) => !v)}
              aria-expanded={settingsExpanded}
              className="mobile:min-h-10 mobile:px-3"
            >
              <SlidersHorizontal className="size-3.5" />
              <span className="hidden sm:inline">Plan Details</span>
              {settingsExpanded ? (
                <ChevronUp className="size-3.5" />
              ) : (
                <ChevronDown className="size-3.5" />
              )}
            </Button>

            {!isMobile && (
              <Button
                type="button"
                variant={desktopLibraryOpen ? 'soft' : 'outline'}
                size="sm"
                onClick={() => setDesktopLibraryOpen((v) => !v)}
                className="hidden lg:inline-flex"
                aria-pressed={desktopLibraryOpen}
              >
                {desktopLibraryOpen ? (
                  <>
                    <PanelRightClose className="size-3.5" /> Hide Library
                  </>
                ) : (
                  <>
                    <PanelRightOpen className="size-3.5" /> Exercise Library
                  </>
                )}
              </Button>
            )}

            {!isMobile && (
              <Button type="submit" size="sm" disabled={saving}>
                <Save className="size-3.5" />
                {saving
                  ? 'Publishing...'
                  : isNew
                    ? 'Publish Plan (v1)'
                    : `Publish v${currentVersionNumber + 1}`}
              </Button>
            )}
          </div>
        </div>

        {/* Collapsible Plan Settings Drawer */}
        {settingsExpanded && (
          <div className="mt-3 space-y-3.5 border-t border-card-divider pt-3.5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="plan-name" className="text-xs">
                  Plan name
                </Label>
                <Input
                  id="plan-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="4-Day Upper / Lower Strength"
                  className="h-9.5 mobile:h-11"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="plan-weeks" className="text-xs">
                  Duration (weeks)
                </Label>
                <Input
                  id="plan-weeks"
                  type="number"
                  min={1}
                  max={52}
                  value={durationWeeks}
                  onChange={(e) =>
                    setDurationWeeks(Math.max(1, Math.min(52, Number(e.target.value) || 1)))
                  }
                  className="h-9.5 mobile:h-11"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="plan-mode" className="text-xs">
                  Schedule mode
                </Label>
                <NativeSelect
                  id="plan-mode"
                  value={scheduleMode}
                  onChange={(e) => {
                    const nextMode = e.target.value as PlanScheduleMode;
                    setScheduleMode(nextMode);
                    if (nextMode === 'weekly') setActiveWeek(1);
                  }}
                  className="h-9.5 py-1.5 mobile:h-11"
                >
                  <option value="weekly">Repeating weekly</option>
                  <option value="multi_week">Multi-week progression</option>
                </NativeSelect>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="plan-desc" className="text-xs">
                Description
              </Label>
              <Textarea
                id="plan-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Outline program focus, weekly split, and progression strategy..."
                className="min-h-[70px]"
              />
            </div>

            {!isNew && (
              <div className="grid gap-3 rounded-xl border border-line-2 bg-surface/60 p-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="change-notes" className="text-xs">
                    Version change notes
                  </Label>
                  <Input
                    id="change-notes"
                    value={changeNotes}
                    onChange={(e) => setChangeNotes(e.target.value)}
                    placeholder="e.g. Increased squat working sets to 4"
                    className="h-9"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2.5 self-end pb-1 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={updateActiveAssignments}
                    onChange={(e) => setUpdateActiveAssignments(e.target.checked)}
                    className="size-4 shrink-0 rounded-sm border-input text-primary focus:ring-primary"
                  />
                  Apply updates to future workouts for assigned clients (completed workouts
                  stay unchanged)
                </label>
                <div className="flex items-center justify-between gap-2 border-t border-line-2 pt-2.5 sm:col-span-2">
                  <p className="text-xs text-muted-foreground-1">
                    Permanently delete this plan and all of its versions, days, and client assignments.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={() => setDeleteDialogOpen(true)}
                    className="shrink-0 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" /> Delete Plan
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Multi-Week Tabs Strip */}
      {scheduleMode === 'multi_week' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-card-line bg-card px-3 py-2 shadow-2xs">
          <div
            role="tablist"
            aria-label="Program weeks"
            className="flex flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar"
          >
            {weekNumbers.map((wk) => {
              const count = days.filter((d) => d.week_number === wk).length;
              const selected = activeWeek === wk;
              return (
                <button
                  key={wk}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveWeek(wk)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors mobile:min-h-10 mobile:px-3.5',
                    selected
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'bg-surface text-muted-foreground-2 hover:bg-surface-hover hover:text-foreground'
                  )}
                >
                  Week {wk}
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.2 text-[10px]',
                      selected
                        ? 'bg-primary-foreground/20 text-primary-foreground'
                        : 'bg-layer text-muted-foreground-1'
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleAddWeek}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-dashed border-layer-line px-2.5 py-1.5 text-xs font-semibold text-muted-foreground-2 hover:border-primary hover:text-primary mobile:min-h-10"
            >
              <Plus className="size-3.5" /> Add Week
            </button>
          </div>

          <Button
            type="button"
            variant="soft"
            size="sm"
            onClick={handleCopyWeekToNext}
            className="h-8 shrink-0 text-xs mobile:min-h-10"
          >
            <Copy className="size-3.5" /> Copy Week {activeWeek} → Week {activeWeek + 1}
          </Button>
        </div>
      )}

      {/* Day Navigation Strip + Focused/All View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Workout days"
          className="flex flex-1 items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
        >
          {visibleWeekDays.map((day, idx) => {
            const selected = day.localId === effectiveActiveDayId;
            const dayTag =
              day.day_of_week != null ? SHORT_WEEKDAYS[day.day_of_week] : `D${idx + 1}`;
            return (
              <button
                key={day.localId}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setActiveDayId(day.localId);
                  setPickerTargetDayId(day.localId);
                }}
                className={cn(
                  'inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-left transition-all mobile:min-h-11',
                  selected
                    ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                    : 'border-layer-line bg-layer text-foreground hover:border-primary/50 hover:bg-surface'
                )}
              >
                <span
                  className={cn(
                    'rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider',
                    selected
                      ? 'bg-primary-foreground/20 text-primary-foreground'
                      : 'bg-surface text-muted-foreground-2'
                  )}
                >
                  {dayTag}
                </span>
                <span className="max-w-[140px] truncate text-xs font-bold">
                  {day.name || `Day ${idx + 1}`}
                </span>
                <span
                  className={cn(
                    'text-[11px] font-semibold',
                    selected ? 'text-primary-foreground/85' : 'text-muted-foreground-1'
                  )}
                >
                  {day.is_rest_day ? 'Rest' : `${day.exercises.length} ex`}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => addDay()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-dashed border-layer-line bg-layer/60 px-3 py-2 text-xs font-bold text-primary hover:border-primary hover:bg-primary/5 mobile:min-h-11"
          >
            <Plus className="size-3.5" /> Add Day
          </button>
        </div>

        {/* Desktop Focused Day vs All Days Toggle */}
        {!isMobile && visibleWeekDays.length > 1 && (
          <div
            className="inline-flex shrink-0 items-center rounded-xl border border-layer-line bg-layer p-0.5"
            role="group"
            aria-label="Day layout view"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'focused'}
              onClick={() => setViewMode('focused')}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                viewMode === 'focused'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground-2 hover:text-foreground'
              )}
            >
              <LayoutList className="size-3.5" /> Focus
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'all'}
              onClick={() => setViewMode('all')}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                viewMode === 'all'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground-2 hover:text-foreground'
              )}
            >
              <LayoutGrid className="size-3.5" /> All Days
            </button>
          </div>
        )}
      </div>

      {/* Main Split Workspace (Desktop Side Library + Active Day Canvas) */}
      <div
        className={cn(
          'grid items-start gap-4',
          !isMobile && desktopLibraryOpen && 'lg:grid-cols-[minmax(0,1fr)_350px]'
        )}
      >
        {/* Left: Active Day(s) */}
        <div className="space-y-4 min-w-0">
          {daysToRender.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center space-y-3">
                <p className="text-sm font-bold text-foreground">
                  No workout days in Week {activeWeek} yet
                </p>
                <p className="text-xs text-muted-foreground-1">
                  Add a new day or copy Week {Math.max(1, activeWeek - 1)} to get started quickly.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button type="button" size="sm" onClick={() => addDay(activeWeek)}>
                    <Plus className="size-4" /> Add Day to Week {activeWeek}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            daysToRender.map((day) => {
              const idxInScope = visibleWeekDays.findIndex((d) => d.localId === day.localId);
              return renderDayCard(day, Math.max(0, idxInScope), visibleWeekDays.length);
            })
          )}
        </div>

        {/* Right: Persistent Desktop Exercise Library Side Panel */}
        {!isMobile && desktopLibraryOpen && (
          <aside className="hidden lg:block sticky top-[5.25rem]" aria-label="Exercise library side panel">
            <ExercisePickerPanel
              variant="panel"
              exercises={exercises}
              recentIds={recentExerciseIds}
              dayExerciseCounts={pickerDayExerciseCounts}
              mode={swapTarget ? 'swap' : 'add'}
              targetDayName={pickerDay?.name || 'Active Day'}
              targetDayExerciseTotal={pickerDay?.exercises.length ?? 0}
              swapExerciseName={swapExercise?.exercise_name}
              onSelectExercise={handleSelectExerciseFromPicker}
              onCreateCustomExercise={handleCreateCustomExercise}
              creatingExercise={exercisesSaving}
              onClose={() => {
                setSwapTarget(null);
                setDesktopLibraryOpen(false);
              }}
              onCancelSwap={() => setSwapTarget(null)}
            />
          </aside>
        )}
      </div>

      {/* Mobile / Narrow-Screen Multi-Add Exercise Picker Sheet */}
      <Dialog
        open={mobileSheetOpen}
        onOpenChange={(open) => {
          setMobileSheetOpen(open);
          if (!open) setSwapTarget(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader className="sr-only">
            <DialogTitle>{swapTarget ? 'Swap Exercise' : 'Add Exercises'}</DialogTitle>
            <DialogDescription>
              Choose exercises from the library or create a custom exercise.
            </DialogDescription>
          </DialogHeader>
          <ExercisePickerPanel
            variant="sheet"
            exercises={exercises}
            recentIds={recentExerciseIds}
            dayExerciseCounts={pickerDayExerciseCounts}
            mode={swapTarget ? 'swap' : 'add'}
            targetDayName={pickerDay?.name || 'Active Day'}
            targetDayExerciseTotal={pickerDay?.exercises.length ?? 0}
            swapExerciseName={swapExercise?.exercise_name}
            onSelectExercise={handleSelectExerciseFromPicker}
            onCreateCustomExercise={handleCreateCustomExercise}
            creatingExercise={exercisesSaving}
            onClose={() => {
              setMobileSheetOpen(false);
              setSwapTarget(null);
            }}
            onCancelSwap={() => {
              setSwapTarget(null);
              setMobileSheetOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Delete Plan Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete &ldquo;{name.trim() || 'this plan'}&rdquo; permanently?</DialogTitle>
            <DialogDescription>
              This permanently deletes the plan, all versions, workout days, exercises, and client
              assignments from the database. Past completed workout logs stay intact.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeleteCurrentPlan}
              disabled={saving}
            >
              <Trash2 className="size-4" />
              {saving ? 'Deleting...' : 'Delete Permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mobile Sticky Bottom Action Bar (Add Exercises + Publish) */}
      {isMobile && (
        <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 -mx-1 rounded-2xl border border-card-line bg-card/95 p-2.5 shadow-lg backdrop-blur-md">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="soft"
              size="default"
              disabled={!activeDay || activeDay.is_rest_day}
              onClick={() => activeDay && openPickerForDay(activeDay.localId)}
              className="w-full"
            >
              <Plus className="size-4.5" /> Add Exercises
            </Button>
            <Button type="submit" size="default" disabled={saving} className="w-full">
              <Save className="size-4.5" />
              {saving
                ? 'Saving...'
                : isNew
                  ? 'Publish (v1)'
                  : `Publish v${currentVersionNumber + 1}`}
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
