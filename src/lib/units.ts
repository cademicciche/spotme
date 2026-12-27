import type { WeightUnit, WorkoutSet } from '@/types/database';

const LB_PER_KG = 2.2046226218;

export function kgToDisplay(kg: number | null | undefined, unit: WeightUnit): number | null {
  if (kg === null || kg === undefined) return null;
  const num = typeof kg === 'number' ? kg : Number(kg);
  if (Number.isNaN(num)) return null;
  const val = unit === 'lb' ? num * LB_PER_KG : num;
  return Math.round(val * 10) / 10;
}

export function displayToKg(value: number | null | undefined, unit: WeightUnit): number | null {
  if (value === null || value === undefined) return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(num)) return null;
  const kg = unit === 'lb' ? num / LB_PER_KG : num;
  return Math.round(kg * 100) / 100;
}

export function formatWeight(kg: number | null | undefined, unit: WeightUnit): string {
  const v = kgToDisplay(kg, unit);
  if (v === null) return '—';
  return `${v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)} ${unit}`;
}

export function formatVolume(volumeKg: number, unit: WeightUnit): string {
  const num = Number(volumeKg) || 0;
  const converted = unit === 'lb' ? num * LB_PER_KG : num;
  if (converted >= 1000) {
    return `${Math.round(converted).toLocaleString()} ${unit}`;
  }
  return `${Math.round(converted * 10) / 10} ${unit}`;
}

/**
 * Volume = sum(weight * reps) strictly for completed working sets.
 */
export function calculateWorkingVolumeKg(
  sets: Array<Pick<WorkoutSet, 'set_type' | 'is_completed' | 'actual_weight_kg' | 'actual_reps'>>
): number {
  let total = 0;
  for (const s of sets) {
    const weight = s.actual_weight_kg != null ? Number(s.actual_weight_kg) : 0;
    const reps = s.actual_reps != null ? Number(s.actual_reps) : 0;
    if (s.set_type === 'working' && s.is_completed && weight > 0 && reps > 0) {
      total += weight * reps;
    }
  }
  return Math.round(total * 100) / 100;
}

export function estimateOneRepMaxKg(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return weightKg;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return '0:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatDistance(meters: number | null | undefined, unit: WeightUnit): string {
  if (!meters || meters <= 0) return '—';
  if (unit === 'lb') {
    const miles = meters / 1609.344;
    if (miles >= 0.25) return `${miles.toFixed(2)} mi`;
    return `${Math.round(meters * 3.28084)} ft`;
  }
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

export function formatRepRange(min: number | null | undefined, max: number | null | undefined): string {
  if (min != null && max != null) {
    return min === max ? `${min}` : `${min}–${max}`;
  }
  if (min != null) return `${min}`;
  if (max != null) return `${max}`;
  return '—';
}
