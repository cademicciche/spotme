import { addMinutes, format } from 'date-fns';
import { formatInTimeZone, fromZonedTime, toZonedTime } from 'date-fns-tz';
import type {
  Appointment,
  AvailabilityException,
  TrainerAvailability,
  TrainerBookingSettings,
} from '@/types/database';

export const COMMON_TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Phoenix',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Toronto',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'UTC',
] as const;

export function detectBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';
  } catch {
    return 'America/New_York';
  }
}

export function formatDateTimeInTz(isoUtc: string, timezone: string, pattern = 'EEE, MMM d • h:mm a zzz'): string {
  try {
    return formatInTimeZone(new Date(isoUtc), timezone || 'America/New_York', pattern);
  } catch {
    return format(new Date(isoUtc), 'EEE, MMM d • h:mm a');
  }
}

export function formatTimeInTz(isoUtc: string, timezone: string): string {
  try {
    return formatInTimeZone(new Date(isoUtc), timezone || 'America/New_York', 'h:mm a');
  } catch {
    return format(new Date(isoUtc), 'h:mm a');
  }
}

export function formatDateKeyInTz(date: Date | string, timezone: string): string {
  try {
    return formatInTimeZone(new Date(date), timezone || 'America/New_York', 'yyyy-MM-dd');
  } catch {
    return format(new Date(date), 'yyyy-MM-dd');
  }
}

export interface BookableSlot {
  startsAtUtc: string;
  endsAtUtc: string;
  localLabel: string;
}

/**
 * Generates DST-safe available booking slots for a given local date (YYYY-MM-DD)
 * in the trainer's IANA timezone, subtracting existing non-cancelled appointments
 * and enforcing minNoticeHours, maxAdvanceDays, duration, and bufferMinutes.
 */
export function generateBookableSlots(params: {
  dateStr: string; // YYYY-MM-DD in trainer timezone
  trainerTimezone: string;
  viewerTimezone: string;
  availability: TrainerAvailability[];
  exceptions: AvailabilityException[];
  existingAppointments: Pick<Appointment, 'starts_at' | 'ends_at' | 'status'>[];
  settings: Pick<
    TrainerBookingSettings,
    'default_duration_minutes' | 'buffer_minutes' | 'min_notice_hours' | 'max_advance_days'
  >;
  now?: Date;
}): BookableSlot[] {
  const {
    dateStr,
    trainerTimezone,
    viewerTimezone,
    availability,
    exceptions,
    existingAppointments,
    settings,
    now = new Date(),
  } = params;

  const tz = trainerTimezone || 'America/New_York';
  const viewTz = viewerTimezone || tz;

  // Determine day of week for dateStr in trainer's timezone
  const noonUtc = fromZonedTime(`${dateStr}T12:00:00`, tz);
  const zonedNoon = toZonedTime(noonUtc, tz);
  const dow = zonedNoon.getDay();

  // Resolve windows: exceptions override recurring availability
  const dayExceptions = exceptions.filter((e) => e.exception_date === dateStr);
  let windows: Array<{ start: string; end: string }> = [];

  if (dayExceptions.length > 0) {
    if (dayExceptions.some((e) => e.is_unavailable)) {
      return [];
    }
    windows = dayExceptions
      .filter((e) => e.start_time && e.end_time)
      .map((e) => ({ start: e.start_time!.slice(0, 5), end: e.end_time!.slice(0, 5) }));
  } else {
    windows = availability
      .filter((a) => a.is_active && a.day_of_week === dow)
      .map((a) => ({ start: a.start_time.slice(0, 5), end: a.end_time.slice(0, 5) }));
  }

  if (windows.length === 0) return [];

  const durationMin = settings.default_duration_minutes || 60;
  const stepMin = durationMin + (settings.buffer_minutes || 0);
  const minNoticeCutoff = addMinutes(now, (settings.min_notice_hours ?? 12) * 60);
  const maxAdvanceCutoff = addMinutes(now, (settings.max_advance_days ?? 30) * 24 * 60);

  const activeBusyRanges = existingAppointments
    .filter((a) => a.status !== 'cancelled')
    .map((a) => ({
      startMs: new Date(a.starts_at).getTime(),
      endMs: new Date(a.ends_at).getTime() + (settings.buffer_minutes || 0) * 60_000,
    }));

  const slots: BookableSlot[] = [];

  for (const win of windows) {
    const windowStartUtc = fromZonedTime(`${dateStr}T${win.start}:00`, tz);
    const windowEndUtc = fromZonedTime(`${dateStr}T${win.end}:00`, tz);

    let cursor = windowStartUtc;
    while (addMinutes(cursor, durationMin).getTime() <= windowEndUtc.getTime()) {
      const slotEnd = addMinutes(cursor, durationMin);
      const startMs = cursor.getTime();
      const endMs = slotEnd.getTime();

      const withinNoticeWindow =
        startMs >= minNoticeCutoff.getTime() && startMs <= maxAdvanceCutoff.getTime();

      const overlaps = activeBusyRanges.some(
        (busy) => startMs < busy.endMs && endMs > busy.startMs
      );

      if (withinNoticeWindow && !overlaps) {
        slots.push({
          startsAtUtc: cursor.toISOString(),
          endsAtUtc: slotEnd.toISOString(),
          localLabel: formatTimeInTz(cursor.toISOString(), viewTz),
        });
      }

      cursor = addMinutes(cursor, Math.max(15, stepMin));
    }
  }

  return slots.sort((a, b) => a.startsAtUtc.localeCompare(b.startsAtUtc));
}
