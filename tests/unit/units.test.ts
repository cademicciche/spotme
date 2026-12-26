import { describe, expect, it } from 'vitest';
import {
  calculateWorkingVolumeKg,
  displayToKg,
  estimateOneRepMaxKg,
  formatDistance,
  formatDuration,
  formatWeight,
  kgToDisplay,
} from '@/lib/units';

describe('units & workout volume calculations', () => {
  it('converts cleanly between kg and lb', () => {
    expect(kgToDisplay(100, 'lb')).toBeCloseTo(220.5, 1);
    expect(kgToDisplay(100, 'kg')).toBe(100);
    expect(displayToKg(220.5, 'lb')).toBeCloseTo(100, 0);
    expect(formatWeight(60, 'kg')).toBe('60 kg');
  });

  it('computes volume strictly from completed working sets (excluding warmup and incomplete sets)', () => {
    const volume = calculateWorkingVolumeKg([
      { set_type: 'warmup', is_completed: true, actual_weight_kg: 60, actual_reps: 10 },
      { set_type: 'working', is_completed: true, actual_weight_kg: 100, actual_reps: 8 },
      { set_type: 'working', is_completed: true, actual_weight_kg: 100, actual_reps: 8 },
      { set_type: 'working', is_completed: false, actual_weight_kg: 100, actual_reps: 8 },
    ]);
    expect(volume).toBe(1600);
  });

  it('estimates 1RM using Epley formula', () => {
    expect(estimateOneRepMaxKg(100, 1)).toBe(100);
    expect(estimateOneRepMaxKg(100, 6)).toBe(120);
  });

  it('formats duration and distance across units', () => {
    expect(formatDuration(95)).toBe('1:35');
    expect(formatDuration(3720)).toBe('1h 2m');
    expect(formatDistance(1500, 'kg')).toBe('1.50 km');
    expect(formatDistance(1609.344, 'lb')).toBe('1.00 mi');
  });
});
