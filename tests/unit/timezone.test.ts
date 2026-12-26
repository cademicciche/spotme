import { describe, expect, it } from 'vitest';
import { generateBookableSlots } from '@/lib/timezone';
import type { AvailabilityException, TrainerAvailability } from '@/types/database';

const baseAvail: TrainerAvailability[] = [
  {
    id: 'a1',
    trainer_id: 't1',
    day_of_week: 1, // Monday
    start_time: '09:00:00',
    end_time: '12:00:00',
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
  },
];

describe('timezone-aware bookable slot generator', () => {
  it('generates slots inside recurring availability and subtracts booked appointments', () => {
    // 2026-11-02 is a Monday in America/New_York (EST, UTC-5 after DST ends Nov 1)
    const now = new Date('2026-10-30T12:00:00Z');
    const slots = generateBookableSlots({
      dateStr: '2026-11-02',
      trainerTimezone: 'America/New_York',
      viewerTimezone: 'America/New_York',
      availability: baseAvail,
      exceptions: [],
      existingAppointments: [
        {
          // 10:00-11:00 EST = 15:00-16:00 UTC
          starts_at: '2026-11-02T15:00:00.000Z',
          ends_at: '2026-11-02T16:00:00.000Z',
          status: 'scheduled',
        },
      ],
      settings: {
        default_duration_minutes: 60,
        buffer_minutes: 0,
        min_notice_hours: 12,
        max_advance_days: 30,
      },
      now,
    });

    // 09:00-10:00 and 11:00-12:00 available; 10:00-11:00 excluded
    expect(slots.map((s) => s.localLabel)).toEqual(['9:00 AM', '11:00 AM']);
  });

  it('respects full-day time-off exceptions', () => {
    const exceptions: AvailabilityException[] = [
      {
        id: 'e1',
        trainer_id: 't1',
        exception_date: '2026-11-02',
        is_unavailable: true,
        start_time: null,
        end_time: null,
        reason: 'Vacation',
        created_at: '2026-01-01T00:00:00Z',
      },
    ];
    const slots = generateBookableSlots({
      dateStr: '2026-11-02',
      trainerTimezone: 'America/New_York',
      viewerTimezone: 'America/New_York',
      availability: baseAvail,
      exceptions,
      existingAppointments: [],
      settings: {
        default_duration_minutes: 60,
        buffer_minutes: 0,
        min_notice_hours: 1,
        max_advance_days: 30,
      },
      now: new Date('2026-10-30T12:00:00Z'),
    });
    expect(slots).toEqual([]);
  });

  it('handles DST transitions accurately when converting local hours to UTC', () => {
    // 2026-03-09 is the Monday right after US spring-forward DST (EDT, UTC-4)
    const slots = generateBookableSlots({
      dateStr: '2026-03-09',
      trainerTimezone: 'America/New_York',
      viewerTimezone: 'America/New_York',
      availability: baseAvail,
      exceptions: [],
      existingAppointments: [],
      settings: {
        default_duration_minutes: 60,
        buffer_minutes: 0,
        min_notice_hours: 1,
        max_advance_days: 30,
      },
      now: new Date('2026-03-06T12:00:00Z'),
    });
    // 9:00 AM EDT = 13:00 UTC (not 14:00 UTC!)
    expect(slots[0].startsAtUtc).toBe('2026-03-09T13:00:00.000Z');
  });
});
