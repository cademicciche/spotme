import { useState } from 'react';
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
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Copy,
  Flame,
  Gauge,
  GripVertical,
  Link2,
  MessageSquare,
  Minus,
  Plus,
  Timer,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { WeightUnit } from '@/types/database';
import {
  REP_PRESETS,
  REST_PRESETS,
  formatExerciseSummary,
  formatRestSeconds,
  getRepRangeError,
  getRpeError,
  groupExercisesForDisplay,
  type DraftExercise,
} from './planBuilderTypes';

interface ExercisePrescriptionCardProps {
  item: DraftExercise;
  index: number;
  total: number;
  unit: WeightUnit;
  positionLabel: string;
  inSuperset: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onChange: (next: DraftExercise) => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onSwap: () => void;
  onUnlinkSuperset: () => void;
  onRemove: () => void;
}

export function ExercisePrescriptionCard({
  item,
  index,
  total,
  unit,
  positionLabel,
  inSuperset,
  expanded,
  onToggleExpand,
  onChange,
  onMove,
  onDuplicate,
  onSwap,
  onUnlinkSuperset,
  onRemove,
}: ExercisePrescriptionCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.localId,
  });

  // Progressive disclosure toggles — auto-visible if field already has data
  const [showWarmup, setShowWarmup] = useState(item.warmup_sets > 0);
  const [showRpe, setShowRpe] = useState(Boolean(item.target_rpe));
  const [showTempo, setShowTempo] = useState(Boolean(item.tempo));
  const [showNotes, setShowNotes] = useState(Boolean(item.notes));

  const warmupVisible = showWarmup || item.warmup_sets > 0;
  const rpeVisible = showRpe || Boolean(item.target_rpe);
  const tempoVisible = showTempo || Boolean(item.tempo);
  const notesVisible = showNotes || Boolean(item.notes);

  const repError = getRepRangeError(item);
  const rpeError = getRpeError(item);
  const hasError = Boolean(repError || rpeError);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
  };

  const isRepBased =
    item.measurement_type === 'weight_reps' || item.measurement_type === 'bodyweight_reps';
  const summary = formatExerciseSummary(item, unit);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'rounded-xl border bg-layer transition-colors',
        hasError
          ? 'border-destructive/60'
          : inSuperset
            ? 'border-layer-line/90 shadow-none'
            : 'border-layer-line shadow-2xs',
        isDragging && 'z-20 ring-2 ring-primary/40 shadow-md'
      )}
    >
      {/* Card Header (Always Visible — Doubles as Compact Row) */}
      <div className="flex items-center gap-2 px-3 py-2.5 mobile:px-3 mobile:py-3">
        <button
          type="button"
          className="cursor-grab shrink-0 rounded-lg p-1 text-muted-foreground-1 hover:bg-surface active:cursor-grabbing mobile:inline-flex mobile:size-10 mobile:items-center mobile:justify-center mobile:rounded-xl"
          aria-label={`Drag to reorder ${item.exercise_name}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4 mobile:size-5" />
        </button>

        <span
          className={cn(
            'inline-flex shrink-0 items-center justify-center rounded-md px-1.5 py-0.5 text-[11px] font-extrabold tracking-tight',
            inSuperset
              ? 'bg-primary text-primary-foreground'
              : 'bg-surface text-muted-foreground-2'
          )}
        >
          {positionLabel}
        </span>

        {/* Title & compact summary — click to expand/collapse */}
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${item.exercise_name}`}
          className="min-w-0 flex-1 text-left"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-bold text-foreground mobile:text-[15px]">
              {item.exercise_name}
            </span>
            {hasError && (
              <span
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-destructive"
                title={repError ?? rpeError ?? 'Check exercise values'}
              >
                <AlertCircle className="size-3.5" /> Check values
              </span>
            )}
          </div>
          {!expanded && (
            <p className="mt-0.5 truncate text-xs text-muted-foreground-1">{summary}</p>
          )}
        </button>

        {/* Quick actions */}
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onSwap}
            title="Swap exercise (keep sets & rest)"
            aria-label={`Swap ${item.exercise_name}`}
            className="mobile:size-10"
          >
            <ArrowLeftRight className="size-3.5 text-muted-foreground-2" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onDuplicate}
            title="Duplicate exercise"
            aria-label={`Duplicate ${item.exercise_name}`}
            className="hidden sm:inline-flex"
          >
            <Copy className="size-3.5 text-muted-foreground-2" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label={`Move ${item.exercise_name} up`}
            className="hidden sm:inline-flex"
          >
            <ArrowUp className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            aria-label={`Move ${item.exercise_name} down`}
            className="hidden sm:inline-flex"
          >
            <ArrowDown className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onToggleExpand}
            aria-label={`${expanded ? 'Collapse' : 'Expand'} details for ${item.exercise_name}`}
            className="mobile:size-10"
          >
            {expanded ? (
              <ChevronUp className="size-4 text-muted-foreground-2" />
            ) : (
              <ChevronDown className="size-4 text-muted-foreground-2" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onRemove}
            aria-label={`Remove ${item.exercise_name}`}
            className="mobile:size-10"
          >
            <Trash2 className="size-3.5 text-destructive" />
          </Button>
        </div>
      </div>

      {/* Expanded Prescription Body */}
      {expanded && (
        <div className="@container border-t border-card-divider px-3.5 pb-3.5 pt-3 space-y-3.5">
          {/* Core Prescription Row */}
          <div className="grid grid-cols-1 gap-3 @[520px]:grid-cols-12">
            {/* Working Sets Stepper */}
            <div
              className={cn(
                item.measurement_type === 'weight_reps' && '@[520px]:col-span-4 @[1080px]:col-span-3',
                item.measurement_type === 'bodyweight_reps' &&
                  '@[520px]:col-span-5 @[1080px]:col-span-3',
                item.measurement_type === 'duration' && '@[520px]:col-span-6 @[1080px]:col-span-4',
                item.measurement_type === 'distance_duration' &&
                  '@[520px]:col-span-4 @[1080px]:col-span-3'
              )}
            >
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground-1">
                Working Sets
              </Label>
              <div className="mt-1.5 flex items-center gap-1">
                <button
                  type="button"
                  aria-label={`Decrease working sets for ${item.exercise_name}`}
                  disabled={item.working_sets <= 1}
                  onClick={() =>
                    onChange({ ...item, working_sets: Math.max(1, item.working_sets - 1) })
                  }
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-input bg-surface text-foreground hover:bg-surface-hover disabled:opacity-40 mobile:size-11 mobile:rounded-xl"
                >
                  <Minus className="size-3.5" />
                </button>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  aria-label={`Working sets for ${item.exercise_name}`}
                  value={item.working_sets}
                  onChange={(e) =>
                    onChange({
                      ...item,
                      working_sets: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                    })
                  }
                  className="h-9 px-2 text-center font-bold mobile:h-11"
                />
                <button
                  type="button"
                  aria-label={`Increase working sets for ${item.exercise_name}`}
                  disabled={item.working_sets >= 20}
                  onClick={() =>
                    onChange({ ...item, working_sets: Math.min(20, item.working_sets + 1) })
                  }
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-input bg-surface text-foreground hover:bg-surface-hover disabled:opacity-40 mobile:size-11 mobile:rounded-xl"
                >
                  <Plus className="size-3.5" />
                </button>
              </div>
            </div>

            {/* Rep Range (Weight Reps & Bodyweight Reps) */}
            {isRepBased && (
              <div
                className={cn(
                  item.measurement_type === 'weight_reps'
                    ? '@[520px]:col-span-5 @[1080px]:col-span-3'
                    : '@[520px]:col-span-7 @[1080px]:col-span-5'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground-1">
                    Rep Range
                  </Label>
                  <div className="flex items-center gap-1">
                    {REP_PRESETS.map((preset) => {
                      const active = item.rep_min === preset.min && item.rep_max === preset.max;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            onChange({ ...item, rep_min: preset.min, rep_max: preset.max })
                          }
                          className={cn(
                            'rounded-md px-1.5 py-0.5 text-[10px] font-bold transition-colors',
                            active
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-surface text-muted-foreground-2 hover:bg-surface-hover hover:text-foreground'
                          )}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <Input
                    type="number"
                    min={1}
                    aria-label={`Rep min for ${item.exercise_name}`}
                    value={item.rep_min}
                    onChange={(e) => onChange({ ...item, rep_min: e.target.value })}
                    placeholder="8"
                    className={cn('h-9 text-center mobile:h-11', repError && 'border-destructive')}
                  />
                  <span className="text-xs font-bold text-muted-foreground-1">to</span>
                  <Input
                    type="number"
                    min={1}
                    aria-label={`Rep max for ${item.exercise_name}`}
                    value={item.rep_max}
                    onChange={(e) => onChange({ ...item, rep_max: e.target.value })}
                    placeholder="12"
                    className={cn('h-9 text-center mobile:h-11', repError && 'border-destructive')}
                  />
                </div>
                {repError && (
                  <p className="mt-1 text-[11px] font-medium text-destructive">{repError}</p>
                )}
              </div>
            )}

            {/* Target Weight (Weight Reps) */}
            {item.measurement_type === 'weight_reps' && (
              <div className="@[520px]:col-span-3 @[1080px]:col-span-2">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground-1">
                  Target ({unit})
                </Label>
                <Input
                  type="number"
                  step="0.5"
                  min={0}
                  aria-label={`Target weight for ${item.exercise_name}`}
                  value={item.target_weight_display}
                  onChange={(e) =>
                    onChange({ ...item, target_weight_display: e.target.value })
                  }
                  placeholder="Optional"
                  className="mt-1.5 h-9 mobile:h-11"
                />
              </div>
            )}

            {/* Duration (Timed / Distance & Duration) */}
            {(item.measurement_type === 'duration' ||
              item.measurement_type === 'distance_duration') && (
              <div
                className={cn(
                  item.measurement_type === 'duration'
                    ? '@[520px]:col-span-6 @[1080px]:col-span-4'
                    : '@[520px]:col-span-4 @[1080px]:col-span-2'
                )}
              >
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground-1">
                  Duration (sec)
                </Label>
                <Input
                  type="number"
                  min={1}
                  aria-label={`Target duration for ${item.exercise_name}`}
                  value={item.target_duration_sec}
                  onChange={(e) => onChange({ ...item, target_duration_sec: e.target.value })}
                  placeholder="60"
                  className="mt-1.5 h-9 mobile:h-11"
                />
              </div>
            )}

            {/* Distance (Distance & Duration) */}
            {item.measurement_type === 'distance_duration' && (
              <div className="@[520px]:col-span-4 @[1080px]:col-span-3">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground-1">
                  Distance (m)
                </Label>
                <Input
                  type="number"
                  min={1}
                  aria-label={`Target distance for ${item.exercise_name}`}
                  value={item.target_distance_m}
                  onChange={(e) => onChange({ ...item, target_distance_m: e.target.value })}
                  placeholder="1000"
                  className="mt-1.5 h-9 mobile:h-11"
                />
              </div>
            )}

            {/* Rest Timer with Presets — sits cleanly on its own row until card is wide enough */}
            <div className="@[520px]:col-span-12 @[1080px]:col-span-4">
              <div className="flex items-center gap-2">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground-1">
                  Rest
                </Label>
                <span className="text-[11px] font-bold text-primary">
                  {formatRestSeconds(item.rest_seconds)}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Input
                  type="number"
                  min={0}
                  max={1200}
                  step={15}
                  aria-label={`Rest seconds for ${item.exercise_name}`}
                  value={item.rest_seconds}
                  onChange={(e) =>
                    onChange({ ...item, rest_seconds: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="h-9 w-20 shrink-0 text-center mobile:h-11"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  {REST_PRESETS.map((preset) => {
                    const active = item.rest_seconds === preset.seconds;
                    return (
                      <button
                        key={preset.seconds}
                        type="button"
                        onClick={() => onChange({ ...item, rest_seconds: preset.seconds })}
                        className={cn(
                          'rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors mobile:min-h-9 mobile:px-3',
                          active
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-surface text-muted-foreground-2 hover:bg-surface-hover hover:text-foreground'
                        )}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Progressive Disclosure Optional Fields */}
          {(warmupVisible || rpeVisible || tempoVisible) && (
            <div className="grid gap-2.5 rounded-xl bg-surface/60 p-2.5 sm:grid-cols-3">
              {warmupVisible && (
                <div>
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-semibold text-muted-foreground-2">
                      Warmup Sets
                    </Label>
                    <button
                      type="button"
                      aria-label={`Clear warmup sets for ${item.exercise_name}`}
                      onClick={() => {
                        setShowWarmup(false);
                        onChange({ ...item, warmup_sets: 0 });
                      }}
                      className="text-muted-foreground-1 hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                  <Input
                    type="number"
                    min={0}
                    max={10}
                    aria-label={`Warmup sets for ${item.exercise_name}`}
                    value={item.warmup_sets}
                    onChange={(e) =>
                      onChange({
                        ...item,
                        warmup_sets: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
                      })
                    }
                    className="mt-1 h-8.5 mobile:h-10"
                  />
                </div>
              )}

              {rpeVisible && (
                <div>
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-semibold text-muted-foreground-2">
                      Target RPE (1–10)
                    </Label>
                    <button
                      type="button"
                      aria-label={`Clear RPE for ${item.exercise_name}`}
                      onClick={() => {
                        setShowRpe(false);
                        onChange({ ...item, target_rpe: '' });
                      }}
                      className="text-muted-foreground-1 hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    step="0.5"
                    aria-label={`Target RPE for ${item.exercise_name}`}
                    value={item.target_rpe}
                    onChange={(e) => onChange({ ...item, target_rpe: e.target.value })}
                    placeholder="8.0"
                    className={cn('mt-1 h-8.5 mobile:h-10', rpeError && 'border-destructive')}
                  />
                  {rpeError && (
                    <p className="mt-0.5 text-[11px] font-medium text-destructive">{rpeError}</p>
                  )}
                </div>
              )}

              {tempoVisible && (
                <div>
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-semibold text-muted-foreground-2">
                      Tempo
                    </Label>
                    <button
                      type="button"
                      aria-label={`Clear tempo for ${item.exercise_name}`}
                      onClick={() => {
                        setShowTempo(false);
                        onChange({ ...item, tempo: '' });
                      }}
                      className="text-muted-foreground-1 hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                  <Input
                    aria-label={`Tempo for ${item.exercise_name}`}
                    value={item.tempo}
                    onChange={(e) => onChange({ ...item, tempo: e.target.value })}
                    placeholder="3-1-1-0"
                    className="mt-1 h-8.5 mobile:h-10"
                  />
                </div>
              )}
            </div>
          )}

          {notesVisible && (
            <div className="relative">
              <Input
                aria-label={`Coaching notes for ${item.exercise_name}`}
                value={item.notes}
                onChange={(e) => onChange({ ...item, notes: e.target.value })}
                placeholder="Coaching cue (e.g. Pause 1s at bottom, control eccentric)..."
                className="h-9 pr-8 text-xs mobile:h-11 mobile:text-sm"
              />
              <button
                type="button"
                aria-label={`Clear coaching notes for ${item.exercise_name}`}
                onClick={() => {
                  setShowNotes(false);
                  onChange({ ...item, notes: '' });
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground-1 hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {/* Progressive Disclosure Chip Bar + Mobile Reorder/Superset Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {!warmupVisible && (
                <button
                  type="button"
                  onClick={() => {
                    setShowWarmup(true);
                    if (item.warmup_sets === 0) onChange({ ...item, warmup_sets: 1 });
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-layer-line px-2.5 py-1 text-[11px] font-semibold text-muted-foreground-2 hover:border-primary hover:text-primary mobile:min-h-9"
                >
                  <Flame className="size-3" /> + Warmup
                </button>
              )}
              {!rpeVisible && (
                <button
                  type="button"
                  onClick={() => setShowRpe(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-layer-line px-2.5 py-1 text-[11px] font-semibold text-muted-foreground-2 hover:border-primary hover:text-primary mobile:min-h-9"
                >
                  <Gauge className="size-3" /> + RPE
                </button>
              )}
              {!tempoVisible && (
                <button
                  type="button"
                  onClick={() => setShowTempo(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-layer-line px-2.5 py-1 text-[11px] font-semibold text-muted-foreground-2 hover:border-primary hover:text-primary mobile:min-h-9"
                >
                  <Timer className="size-3" /> + Tempo
                </button>
              )}
              {!notesVisible && (
                <button
                  type="button"
                  onClick={() => setShowNotes(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-layer-line px-2.5 py-1 text-[11px] font-semibold text-muted-foreground-2 hover:border-primary hover:text-primary mobile:min-h-9"
                >
                  <MessageSquare className="size-3" /> + Note
                </button>
              )}
              {inSuperset && (
                <button
                  type="button"
                  onClick={onUnlinkSuperset}
                  className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20 mobile:min-h-9"
                >
                  <Unlink className="size-3" /> Unlink from Superset {item.superset_group}
                </button>
              )}
            </div>

            {/* Mobile-accessible move/duplicate controls */}
            <div className="flex items-center gap-1 sm:hidden">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={onDuplicate}
                aria-label={`Duplicate ${item.exercise_name}`}
                className="size-9"
              >
                <Copy className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={index === 0}
                onClick={() => onMove(-1)}
                aria-label={`Move ${item.exercise_name} up`}
                className="size-9"
              >
                <ArrowUp className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={index === total - 1}
                onClick={() => onMove(1)}
                aria-label={`Move ${item.exercise_name} down`}
                className="size-9"
              >
                <ArrowDown className="size-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface DayExerciseListProps {
  exercises: DraftExercise[];
  unit: WeightUnit;
  expandedIds: Record<string, boolean>;
  onToggleExpand: (localId: string) => void;
  onUpdateExercise: (localId: string, next: DraftExercise) => void;
  onReorderExercises: (oldIdx: number, newIdx: number) => void;
  onMoveExercise: (index: number, dir: -1 | 1) => void;
  onDuplicateExercise: (index: number) => void;
  onSwapExercise: (localId: string) => void;
  onLinkSuperset: (indexA: number, indexB: number) => void;
  onUnlinkExerciseSuperset: (index: number) => void;
  onUnlinkSupersetGroup: (groupLetter: string) => void;
  onRemoveExercise: (localId: string) => void;
}

export function DayExerciseList({
  exercises,
  unit,
  expandedIds,
  onToggleExpand,
  onUpdateExercise,
  onReorderExercises,
  onMoveExercise,
  onDuplicateExercise,
  onSwapExercise,
  onLinkSuperset,
  onUnlinkExerciseSuperset,
  onUnlinkSupersetGroup,
  onRemoveExercise,
}: DayExerciseListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const displayGroups = groupExercisesForDisplay(exercises);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = exercises.findIndex((e) => e.localId === active.id);
    const newIdx = exercises.findIndex((e) => e.localId === over.id);
    if (oldIdx !== -1 && newIdx !== -1) {
      onReorderExercises(oldIdx, newIdx);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={exercises.map((e) => e.localId)}
        strategy={verticalListSortingStrategy}
      >
        <div className="space-y-2.5">
          {displayGroups.map((group, groupIdx) => {
            const lastItemInGroup = group.items[group.items.length - 1];
            const nextGroup = displayGroups[groupIdx + 1];
            const firstItemInNext = nextGroup?.items[0];
            const canLinkToNext =
              Boolean(firstItemInNext) &&
              (!group.supersetGroup || group.supersetGroup !== nextGroup?.supersetGroup);

            return (
              <div key={`${group.type}-${group.items[0].exercise.localId}`}>
                {group.type === 'superset' && group.supersetGroup ? (
                  <div
                    className="rounded-2xl border border-primary/30 border-l-4 border-l-primary bg-primary/[0.03] p-2.5 space-y-2"
                    data-superset-group={group.supersetGroup}
                  >
                    <div className="flex items-center justify-between gap-2 px-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="default" className="font-bold">
                          <Link2 className="size-3" /> Superset {group.supersetGroup}
                        </Badge>
                        <span className="text-[11px] font-medium text-muted-foreground-1">
                          {group.items.length} exercises paired
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUnlinkSupersetGroup(group.supersetGroup!)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-muted-foreground-2 hover:bg-surface hover:text-foreground"
                      >
                        <Unlink className="size-3" /> Unlink group
                      </button>
                    </div>

                    <div className="space-y-2">
                      {group.items.map(({ exercise, index }, posInGroup) => (
                        <ExercisePrescriptionCard
                          key={exercise.localId}
                          item={exercise}
                          index={index}
                          total={exercises.length}
                          unit={unit}
                          positionLabel={`${group.supersetGroup}${posInGroup + 1}`}
                          inSuperset={true}
                          expanded={expandedIds[exercise.localId] ?? true}
                          onToggleExpand={() => onToggleExpand(exercise.localId)}
                          onChange={(next) => onUpdateExercise(exercise.localId, next)}
                          onMove={(dir) => onMoveExercise(index, dir)}
                          onDuplicate={() => onDuplicateExercise(index)}
                          onSwap={() => onSwapExercise(exercise.localId)}
                          onUnlinkSuperset={() => onUnlinkExerciseSuperset(index)}
                          onRemove={() => onRemoveExercise(exercise.localId)}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <ExercisePrescriptionCard
                    item={group.items[0].exercise}
                    index={group.items[0].index}
                    total={exercises.length}
                    unit={unit}
                    positionLabel={`#${group.items[0].index + 1}`}
                    inSuperset={false}
                    expanded={expandedIds[group.items[0].exercise.localId] ?? true}
                    onToggleExpand={() => onToggleExpand(group.items[0].exercise.localId)}
                    onChange={(next) =>
                      onUpdateExercise(group.items[0].exercise.localId, next)
                    }
                    onMove={(dir) => onMoveExercise(group.items[0].index, dir)}
                    onDuplicate={() => onDuplicateExercise(group.items[0].index)}
                    onSwap={() => onSwapExercise(group.items[0].exercise.localId)}
                    onUnlinkSuperset={() =>
                      onUnlinkExerciseSuperset(group.items[0].index)
                    }
                    onRemove={() => onRemoveExercise(group.items[0].exercise.localId)}
                  />
                )}

                {/* Visual Superset Connector between adjacent blocks */}
                {canLinkToNext && firstItemInNext && (
                  <div className="group/link relative flex items-center justify-center py-1">
                    <div
                      aria-hidden="true"
                      className="h-px flex-1 bg-transparent transition-colors group-hover/link:bg-primary/25"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onLinkSuperset(lastItemInGroup.index, firstItemInNext.index)
                      }
                      aria-label={`Link ${lastItemInGroup.exercise.exercise_name} and ${firstItemInNext.exercise.exercise_name} as superset`}
                      className="inline-flex items-center gap-1 rounded-full border border-transparent px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground-1 opacity-75 transition-all hover:border-primary/30 hover:bg-primary/10 hover:text-primary hover:opacity-100 mobile:opacity-100 mobile:border-layer-line mobile:bg-surface/80 mobile:min-h-8"
                    >
                      <Link2 className="size-3" /> Link superset
                    </button>
                    <div
                      aria-hidden="true"
                      className="h-px flex-1 bg-transparent transition-colors group-hover/link:bg-primary/25"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </SortableContext>
    </DndContext>
  );
}
