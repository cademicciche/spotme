import { useAppointmentsStore } from '@/stores/appointmentsStore';
import { useBodyweightLogsStore } from '@/stores/bodyweightLogsStore';
import { useClientInvitationsStore } from '@/stores/clientInvitationsStore';
import { useExercisesStore } from '@/stores/exercisesStore';
import { useNotificationsStore } from '@/stores/notificationsStore';
import { usePlanAssignmentsStore } from '@/stores/planAssignmentsStore';
import { useProfilesStore } from '@/stores/profilesStore';
import { useTrainerAvailabilityStore } from '@/stores/trainerAvailabilityStore';
import { useTrainerClientsStore } from '@/stores/trainerClientsStore';
import { useTrainerNotesStore } from '@/stores/trainerNotesStore';
import { useWorkoutFeedbackStore } from '@/stores/workoutFeedbackStore';
import { useWorkoutPlansStore } from '@/stores/workoutPlansStore';
import { useWorkoutSessionsStore } from '@/stores/workoutSessionsStore';

export { useAppointmentsStore } from '@/stores/appointmentsStore';
export { useBodyweightLogsStore } from '@/stores/bodyweightLogsStore';
export { useClientInvitationsStore } from '@/stores/clientInvitationsStore';
export { useExercisesStore } from '@/stores/exercisesStore';
export { useNotificationsStore } from '@/stores/notificationsStore';
export { usePlanAssignmentsStore } from '@/stores/planAssignmentsStore';
export { useProfilesStore } from '@/stores/profilesStore';
export { useTrainerAvailabilityStore } from '@/stores/trainerAvailabilityStore';
export { useTrainerClientsStore } from '@/stores/trainerClientsStore';
export { trainerNotePairKey, useTrainerNotesStore } from '@/stores/trainerNotesStore';
export { useWorkoutFeedbackStore } from '@/stores/workoutFeedbackStore';
export { useWorkoutPlansStore } from '@/stores/workoutPlansStore';
export { useWorkoutSessionsStore } from '@/stores/workoutSessionsStore';

export type { BookAppointmentInput, BusyAppointmentWindow } from '@/stores/appointmentsStore';
export type { AcceptInvitationResult, CreateInvitationResult } from '@/stores/clientInvitationsStore';
export type { ExerciseMutationPayload } from '@/stores/exercisesStore';
export type { ProfileUpdatePatch } from '@/stores/profilesStore';
export type {
  PublishPlanDayInput,
  PublishPlanExerciseInput,
  PublishPlanInput,
  WorkoutPlanRecord,
} from '@/stores/workoutPlansStore';
export type {
  CompletionSummary,
  PrSetSummary,
  RealtimeConnectionStatus,
  WorkoutSessionWithPrSets,
} from '@/stores/workoutSessionsStore';

export function resetAllStores(): void {
  useProfilesStore.getState().reset();
  useBodyweightLogsStore.getState().reset();
  useTrainerClientsStore.getState().reset();
  useClientInvitationsStore.getState().reset();
  useExercisesStore.getState().reset();
  useWorkoutPlansStore.getState().reset();
  usePlanAssignmentsStore.getState().reset();
  useWorkoutSessionsStore.getState().reset();
  useWorkoutFeedbackStore.getState().reset();
  useTrainerNotesStore.getState().reset();
  useAppointmentsStore.getState().reset();
  useTrainerAvailabilityStore.getState().reset();
  useNotificationsStore.getState().reset();
}
