import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type {
  PlanDay,
  PlanScheduleMode,
  PlanVersion,
  SessionMode,
  WorkoutPlan,
} from '@/types/database';
import { indexById, toErrorMessage } from '@/stores/helpers';

export interface WorkoutPlanRecord extends WorkoutPlan {
  current_version?: Pick<PlanVersion, 'id' | 'version_number'> | null;
  plan_assignments?: Array<{ id: string; status: string }>;
}

export interface PublishPlanExerciseInput {
  exercise_id: string;
  superset_group: string | null;
  warmup_sets: number;
  working_sets: number;
  rep_min: number | null;
  rep_max: number | null;
  target_weight_kg: number | null;
  target_duration_sec: number | null;
  target_distance_m: number | null;
  rest_seconds: number;
  tempo: string | null;
  target_rpe?: number | null;
  notes: string;
}

export interface PublishPlanDayInput {
  name: string;
  week_number: number;
  day_of_week: number | null;
  notes: string;
  is_rest_day: boolean;
  session_mode?: SessionMode;
  exercises: PublishPlanExerciseInput[];
}

export interface PublishPlanInput {
  planId?: string;
  trainerId: string;
  name: string;
  description: string;
  durationWeeks: number;
  scheduleMode: PlanScheduleMode;
  changeNotes: string;
  currentVersionNumber: number;
  updateActiveAssignments: boolean;
  days: PublishPlanDayInput[];
}

function mergePlan(
  prev: WorkoutPlanRecord | undefined,
  next: WorkoutPlanRecord
): WorkoutPlanRecord {
  if (!prev) return next;
  return {
    ...prev,
    ...next,
    current_version:
      next.current_version !== undefined ? next.current_version : prev.current_version,
    plan_assignments:
      next.plan_assignments !== undefined ? next.plan_assignments : prev.plan_assignments,
  };
}

interface WorkoutPlansStoreState {
  plansById: Record<string, WorkoutPlanRecord>;
  planIdsByTrainerId: Record<string, string[]>;
  versionsById: Record<string, PlanVersion>;
  daysByVersionId: Record<string, PlanDay[]>;
  loading: boolean;
  detailLoading: boolean;
  saving: boolean;
  error: string | null;

  fetchPlansByTrainer: (trainerId: string) => Promise<WorkoutPlanRecord[]>;
  fetchPlanDetail: (
    planId: string
  ) => Promise<{ plan: WorkoutPlanRecord; version: PlanVersion | null; days: PlanDay[] }>;
  fetchDaysByVersionId: (planVersionId: string) => Promise<PlanDay[]>;
  publishPlan: (input: PublishPlanInput) => Promise<{ planId: string; version: PlanVersion }>;
  duplicatePlan: (sourcePlan: WorkoutPlanRecord, trainerId: string) => Promise<string>;
  setPlanArchived: (planId: string, archived: boolean) => Promise<void>;
  deletePlan: (planId: string) => Promise<void>;
  reset: () => void;
}

const initialState = {
  plansById: {} as Record<string, WorkoutPlanRecord>,
  planIdsByTrainerId: {} as Record<string, string[]>,
  versionsById: {} as Record<string, PlanVersion>,
  daysByVersionId: {} as Record<string, PlanDay[]>,
  loading: false,
  detailLoading: false,
  saving: false,
  error: null as string | null,
};

export const useWorkoutPlansStore = create<WorkoutPlansStoreState>((set, get) => ({
  ...initialState,

  fetchPlansByTrainer: async (trainerId) => {
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('workout_plans')
        .select(
          '*, current_version:plan_versions!workout_plans_current_version_fkey(id, version_number), plan_assignments(id, status)'
        )
        .eq('trainer_id', trainerId)
        .order('updated_at', { ascending: false });

      if (error) throw error;
      const rows = (data ?? []) as WorkoutPlanRecord[];
      set((state) => ({
        plansById: indexById(rows, state.plansById, mergePlan),
        planIdsByTrainerId: {
          ...state.planIdsByTrainerId,
          [trainerId]: rows.map((r) => r.id),
        },
        loading: false,
      }));
      return rows;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load workout plans');
      set({ loading: false, error: msg });
      throw err;
    }
  },

  fetchPlanDetail: async (planId) => {
    set({ detailLoading: true, error: null });
    try {
      const { data: plan, error } = await supabase
        .from('workout_plans')
        .select('*')
        .eq('id', planId)
        .single();
      if (error) throw error;

      const typedPlan = plan as WorkoutPlanRecord;
      let version: PlanVersion | null = null;
      let loadedDays: PlanDay[] = [];

      if (typedPlan.current_version_id) {
        const [verRes, daysRes] = await Promise.all([
          supabase
            .from('plan_versions')
            .select('*')
            .eq('id', typedPlan.current_version_id)
            .single(),
          supabase
            .from('plan_days')
            .select('*, plan_exercises(*, exercise:exercises(*))')
            .eq('plan_version_id', typedPlan.current_version_id)
            .order('week_number')
            .order('day_order'),
        ]);
        if (verRes.data) {
          version = verRes.data as PlanVersion;
        }
        loadedDays = (daysRes.data ?? []) as PlanDay[];
      }

      const planWithVersion: WorkoutPlanRecord = {
        ...typedPlan,
        current_version: version
          ? { id: version.id, version_number: version.version_number }
          : typedPlan.current_version,
      };

      set((state) => ({
        plansById: {
          ...state.plansById,
          [planWithVersion.id]: mergePlan(state.plansById[planWithVersion.id], planWithVersion),
        },
        versionsById: version
          ? { ...state.versionsById, [version.id]: version }
          : state.versionsById,
        daysByVersionId: typedPlan.current_version_id
          ? { ...state.daysByVersionId, [typedPlan.current_version_id]: loadedDays }
          : state.daysByVersionId,
        detailLoading: false,
      }));

      return { plan: planWithVersion, version, days: loadedDays };
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load workout plan');
      set({ detailLoading: false, error: msg });
      throw err;
    }
  },

  fetchDaysByVersionId: async (planVersionId) => {
    try {
      const { data, error } = await supabase
        .from('plan_days')
        .select('*, plan_exercises(*, exercise:exercises(*))')
        .eq('plan_version_id', planVersionId)
        .order('week_number')
        .order('day_order');

      if (error) throw error;
      const days = (data ?? []) as PlanDay[];
      set((state) => ({
        daysByVersionId: {
          ...state.daysByVersionId,
          [planVersionId]: days,
        },
      }));
      return days;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to load plan days');
      set({ error: msg });
      throw err;
    }
  },

  publishPlan: async (input) => {
    const isNew = !input.planId;
    set({ saving: true, error: null });
    try {
      let targetPlanId = input.planId;

      if (isNew) {
        const { data: created, error } = await supabase
          .from('workout_plans')
          .insert({
            trainer_id: input.trainerId,
            name: input.name.trim(),
            description: input.description.trim(),
            duration_weeks: input.durationWeeks,
            schedule_mode: input.scheduleMode,
          })
          .select()
          .single();
        if (error || !created) throw error ?? new Error('Failed to create plan');
        targetPlanId = (created as WorkoutPlan).id;
      } else {
        const { error } = await supabase
          .from('workout_plans')
          .update({
            name: input.name.trim(),
            description: input.description.trim(),
            duration_weeks: input.durationWeeks,
            schedule_mode: input.scheduleMode,
          })
          .eq('id', targetPlanId!);
        if (error) throw error;
      }

      const nextVersionNum = input.currentVersionNumber + 1;
      const { data: ver, error: verErr } = await supabase
        .from('plan_versions')
        .insert({
          plan_id: targetPlanId!,
          version_number: nextVersionNum,
          change_notes:
            input.changeNotes.trim() ||
            (isNew ? 'Initial version' : `Updated to v${nextVersionNum}`),
          created_by: input.trainerId,
        })
        .select()
        .single();
      if (verErr || !ver) throw verErr ?? new Error('Failed to create plan version');
      const createdVersion = ver as PlanVersion;

      for (let i = 0; i < input.days.length; i++) {
        const d = input.days[i];
        const { data: dayRow, error: dayErr } = await supabase
          .from('plan_days')
          .insert({
            plan_version_id: createdVersion.id,
            week_number: d.week_number,
            day_of_week: d.day_of_week,
            day_order: i,
            name: d.name.trim() || `Day ${i + 1}`,
            notes: d.notes.trim(),
            is_rest_day: d.is_rest_day,
            session_mode: d.session_mode ?? 'client_only',
          })
          .select()
          .single();
        if (dayErr || !dayRow) throw dayErr ?? new Error('Failed to save workout day');

        if (!d.is_rest_day && d.exercises.length > 0) {
          const { error: exErr } = await supabase.from('plan_exercises').insert(
            d.exercises.map((ex, idx) => ({
              plan_day_id: (dayRow as PlanDay).id,
              exercise_id: ex.exercise_id,
              sort_order: idx,
              superset_group: ex.superset_group,
              warmup_sets: ex.warmup_sets,
              working_sets: ex.working_sets,
              rep_min: ex.rep_min,
              rep_max: ex.rep_max,
              target_weight_kg: ex.target_weight_kg,
              target_duration_sec: ex.target_duration_sec,
              target_distance_m: ex.target_distance_m,
              rest_seconds: ex.rest_seconds,
              tempo: ex.tempo,
              target_rpe: ex.target_rpe ?? null,
              notes: ex.notes,
            }))
          );
          if (exErr) throw exErr;
        }
      }

      const { error: ptrErr } = await supabase
        .from('workout_plans')
        .update({ current_version_id: createdVersion.id })
        .eq('id', targetPlanId!);
      if (ptrErr) throw ptrErr;

      if (!isNew && input.updateActiveAssignments) {
        await supabase
          .from('plan_assignments')
          .update({ plan_version_id: createdVersion.id })
          .eq('plan_id', targetPlanId!)
          .eq('status', 'active');
      }

      await Promise.all([
        get().fetchPlansByTrainer(input.trainerId).catch(() => {}),
        get().fetchPlanDetail(targetPlanId!).catch(() => {}),
      ]);

      set({ saving: false });
      return { planId: targetPlanId!, version: createdVersion };
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to save plan');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  duplicatePlan: async (sourcePlan, trainerId) => {
    set({ saving: true, error: null });
    try {
      const { data: newPlan, error: planErr } = await supabase
        .from('workout_plans')
        .insert({
          trainer_id: trainerId,
          name: `${sourcePlan.name} (Copy)`,
          description: sourcePlan.description,
          duration_weeks: sourcePlan.duration_weeks,
          schedule_mode: sourcePlan.schedule_mode,
          is_template: sourcePlan.is_template,
        })
        .select()
        .single();
      if (planErr || !newPlan) throw planErr ?? new Error('Failed to duplicate plan');

      const { data: newVer, error: verErr } = await supabase
        .from('plan_versions')
        .insert({
          plan_id: (newPlan as WorkoutPlan).id,
          version_number: 1,
          change_notes: `Duplicated from ${sourcePlan.name}`,
          created_by: trainerId,
        })
        .select()
        .single();
      if (verErr || !newVer) throw verErr ?? new Error('Failed to create version');

      if (sourcePlan.current_version_id) {
        const { data: srcDays } = await supabase
          .from('plan_days')
          .select('*, plan_exercises(*)')
          .eq('plan_version_id', sourcePlan.current_version_id)
          .order('week_number')
          .order('day_order');

        for (const d of (srcDays ?? []) as PlanDay[]) {
          const { data: createdDay } = await supabase
            .from('plan_days')
            .insert({
              plan_version_id: (newVer as PlanVersion).id,
              week_number: d.week_number,
              day_of_week: d.day_of_week,
              day_order: d.day_order,
              name: d.name,
              notes: d.notes,
              is_rest_day: d.is_rest_day,
              session_mode: d.session_mode ?? 'client_only',
            })
            .select()
            .single();

          if (createdDay && d.plan_exercises && d.plan_exercises.length > 0) {
            await supabase.from('plan_exercises').insert(
              d.plan_exercises.map((pe) => ({
                plan_day_id: (createdDay as PlanDay).id,
                exercise_id: pe.exercise_id,
                sort_order: pe.sort_order,
                superset_group: pe.superset_group,
                warmup_sets: pe.warmup_sets,
                working_sets: pe.working_sets,
                rep_min: pe.rep_min,
                rep_max: pe.rep_max,
                target_weight_kg: pe.target_weight_kg,
                target_duration_sec: pe.target_duration_sec,
                target_distance_m: pe.target_distance_m,
                rest_seconds: pe.rest_seconds,
                tempo: pe.tempo,
                target_rpe: pe.target_rpe,
                notes: pe.notes,
              }))
            );
          }
        }
      }

      await supabase
        .from('workout_plans')
        .update({ current_version_id: (newVer as PlanVersion).id })
        .eq('id', (newPlan as WorkoutPlan).id);

      await get().fetchPlansByTrainer(trainerId).catch(() => {});
      set({ saving: false });
      return (newPlan as WorkoutPlan).id;
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to duplicate plan');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  setPlanArchived: async (planId, archived) => {
    set({ saving: true, error: null });
    try {
      const { error } = await supabase
        .from('workout_plans')
        .update({ is_archived: archived })
        .eq('id', planId);
      if (error) throw error;

      set((state) => {
        const existing = state.plansById[planId];
        if (!existing) return { saving: false };
        return {
          plansById: {
            ...state.plansById,
            [planId]: { ...existing, is_archived: archived },
          },
          saving: false,
        };
      });
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to update plan archive state');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  deletePlan: async (planId) => {
    set({ saving: true, error: null });
    try {
      const { error } = await supabase.rpc('delete_workout_plan', {
        p_plan_id: planId,
      });
      if (error) throw error;

      set((state) => {
        const nextPlansById = { ...state.plansById };
        delete nextPlansById[planId];

        const nextPlanIdsByTrainerId: Record<string, string[]> = {};
        for (const [tid, ids] of Object.entries(state.planIdsByTrainerId)) {
          nextPlanIdsByTrainerId[tid] = ids.filter((id) => id !== planId);
        }

        const removedVersionIds = new Set(
          Object.values(state.versionsById)
            .filter((v) => v.plan_id === planId)
            .map((v) => v.id)
        );
        const existingPlan = state.plansById[planId];
        if (existingPlan?.current_version_id) {
          removedVersionIds.add(existingPlan.current_version_id);
        }

        const nextVersionsById = { ...state.versionsById };
        const nextDaysByVersionId = { ...state.daysByVersionId };
        for (const vid of removedVersionIds) {
          delete nextVersionsById[vid];
          delete nextDaysByVersionId[vid];
        }

        return {
          plansById: nextPlansById,
          planIdsByTrainerId: nextPlanIdsByTrainerId,
          versionsById: nextVersionsById,
          daysByVersionId: nextDaysByVersionId,
          saving: false,
        };
      });
    } catch (err) {
      const msg = toErrorMessage(err, 'Failed to delete workout plan');
      set({ saving: false, error: msg });
      throw err;
    }
  },

  reset: () => set({ ...initialState }),
}));
