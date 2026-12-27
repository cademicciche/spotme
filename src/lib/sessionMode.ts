import type { PlanAssignment, PlanDay, SessionMode, UserRole, WorkoutSession } from '@/types/database';

export function normalizeSessionMode(value: unknown): SessionMode {
  return value === 'trainer_led' ? 'trainer_led' : 'client_only';
}

export function getPlanAssignmentSessionModes(
  assignment: Pick<PlanAssignment, 'day_overrides'> | null | undefined
): Record<string, SessionMode> {
  const overrides = assignment?.day_overrides;
  if (!overrides || typeof overrides !== 'object') return {};
  const rawModes = (overrides as { session_modes?: unknown }).session_modes;
  if (!rawModes || typeof rawModes !== 'object') return {};
  const result: Record<string, SessionMode> = {};
  for (const [dayId, mode] of Object.entries(rawModes as Record<string, unknown>)) {
    if (mode === 'trainer_led' || mode === 'client_only') {
      result[dayId] = mode;
    }
  }
  return result;
}

export function resolvePlanDaySessionMode(
  assignment: Pick<PlanAssignment, 'day_overrides'> | null | undefined,
  day: Pick<PlanDay, 'id' | 'session_mode'> | null | undefined
): SessionMode {
  if (!day) return 'client_only';
  const overrides = getPlanAssignmentSessionModes(assignment);
  if (overrides[day.id]) {
    return overrides[day.id];
  }
  return normalizeSessionMode(day.session_mode);
}

export function getSessionMode(
  session: Pick<WorkoutSession, 'session_mode'> | null | undefined
): SessionMode {
  return normalizeSessionMode(session?.session_mode);
}

export function canUserStartDay(mode: SessionMode, role: UserRole | null | undefined): boolean {
  if (!role) return false;
  return mode === 'trainer_led' ? role === 'trainer' : role === 'client';
}

export function canUserLogSession(
  session: Pick<WorkoutSession, 'session_mode' | 'status'> | null | undefined,
  role: UserRole | null | undefined
): boolean {
  if (!session || !role) return false;
  if (session.status === 'completed') return false;
  const mode = getSessionMode(session);
  return mode === 'trainer_led' ? role === 'trainer' : role === 'client';
}

export function canUserDeleteSession(
  session: Pick<WorkoutSession, 'session_mode' | 'status'> | null | undefined,
  role: UserRole | null | undefined
): boolean {
  if (!session || !role) return false;
  if (session.status === 'completed') return false;
  const mode = getSessionMode(session);
  if (mode === 'trainer_led') {
    return role === 'trainer';
  }
  return role === 'client' || role === 'trainer';
}

export function getSessionModeLabel(mode: SessionMode): string {
  return mode === 'trainer_led' ? 'Trainer-led' : 'Client-only';
}
