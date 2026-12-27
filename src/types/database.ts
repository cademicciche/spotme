export type UserRole = 'trainer' | 'client';
export type WeightUnit = 'lb' | 'kg';
export type RelationshipStatus = 'active' | 'paused' | 'ended';
export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';
export type MeasurementType = 'weight_reps' | 'bodyweight_reps' | 'duration' | 'distance_duration';
export type ExerciseEquipment =
  | 'barbell'
  | 'dumbbell'
  | 'kettlebell'
  | 'cable'
  | 'machine'
  | 'bodyweight'
  | 'bands'
  | 'cardio'
  | 'medicine_ball'
  | 'other';
export type ExerciseType = 'strength' | 'hypertrophy' | 'cardio' | 'mobility' | 'plyometric' | 'core';
export type ExerciseDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type PlanScheduleMode = 'weekly' | 'multi_week';
export type AssignmentStatus = 'active' | 'paused' | 'completed' | 'archived';
export type SessionMode = 'client_only' | 'trainer_led';
export type WorkoutSessionStatus = 'not_started' | 'in_progress' | 'completed';
export type WorkoutSetType = 'warmup' | 'working';
export type AppointmentStatus = 'scheduled' | 'completed' | 'cancelled' | 'no_show';
export type RecurrenceRule = 'WEEKLY' | 'BIWEEKLY';

export interface Profile {
  id: string;
  role: UserRole;
  email: string;
  full_name: string;
  avatar_url: string | null;
  bio: string;
  goals: string;
  timezone: string;
  preferred_unit: WeightUnit;
  height_cm: number | null;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface BodyweightLog {
  id: string;
  client_id: string;
  weight_kg: number;
  logged_at: string;
  notes: string;
  created_at: string;
}

export interface TrainerClient {
  id: string;
  trainer_id: string;
  client_id: string;
  status: RelationshipStatus;
  started_at: string;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
  client?: Profile;
  trainer?: Profile;
}

export interface ClientInvitation {
  id: string;
  trainer_id: string;
  invitee_name: string;
  invitee_email: string;
  initial_plan_id: string | null;
  status: InvitationStatus;
  expires_at: string;
  accepted_at: string | null;
  accepted_by: string | null;
  revoked_at: string | null;
  sent_count: number;
  last_sent_at: string;
  created_at: string;
  updated_at: string;
  initial_plan?: { id: string; name: string } | null;
}

export interface InvitationPreview {
  id: string;
  invitee_name: string;
  invitee_email: string;
  status: InvitationStatus;
  expires_at: string;
  trainer_name: string;
  trainer_avatar: string | null;
  trainer_bio: string;
  initial_plan_name: string | null;
}

export interface Exercise {
  id: string;
  owner_trainer_id: string | null;
  name: string;
  instructions: string;
  equipment: ExerciseEquipment;
  exercise_type: ExerciseType;
  difficulty: ExerciseDifficulty;
  primary_muscles: string[];
  secondary_muscles: string[];
  measurement_type: MeasurementType;
  demo_media_url: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkoutPlan {
  id: string;
  trainer_id: string;
  name: string;
  description: string;
  duration_weeks: number;
  schedule_mode: PlanScheduleMode;
  is_template: boolean;
  is_archived: boolean;
  current_version_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlanVersion {
  id: string;
  plan_id: string;
  version_number: number;
  change_notes: string;
  created_by: string;
  created_at: string;
}

export interface PlanDay {
  id: string;
  plan_version_id: string;
  week_number: number;
  day_of_week: number | null;
  day_order: number;
  name: string;
  notes: string;
  is_rest_day: boolean;
  session_mode?: SessionMode;
  plan_exercises?: PlanExercise[];
}

export interface PlanExercise {
  id: string;
  plan_day_id: string;
  exercise_id: string;
  sort_order: number;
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
  target_rpe: number | null;
  notes: string;
  exercise?: Exercise;
}

export interface PlanAssignment {
  id: string;
  plan_id: string;
  plan_version_id: string;
  trainer_id: string;
  client_id: string;
  start_date: string;
  end_date: string | null;
  status: AssignmentStatus;
  day_overrides: Record<string, unknown>;
  notes: string;
  created_at: string;
  updated_at: string;
  workout_plans?: WorkoutPlan;
  plan_versions?: PlanVersion;
  client?: Profile;
  trainer?: Profile;
}

export interface WorkoutSession {
  id: string;
  client_id: string;
  trainer_id: string | null;
  plan_assignment_id: string | null;
  plan_version_id: string | null;
  plan_day_id: string | null;
  title: string;
  scheduled_date: string | null;
  status: WorkoutSessionStatus;
  session_mode?: SessionMode;
  prescription_snapshot: Record<string, unknown>;
  started_at: string | null;
  completed_at: string | null;
  rest_timer_ends_at?: string | null;
  duration_seconds: number | null;
  total_volume_kg: number;
  total_working_sets: number;
  total_reps: number;
  client_notes: string;
  last_synced_at: string;
  created_at: string;
  updated_at: string;
  workout_exercises?: WorkoutExercise[];
  workout_feedback?: WorkoutFeedback[];
  client?: Profile;
  trainer?: Pick<Profile, 'id' | 'full_name' | 'avatar_url'>;
}

export interface WorkoutExercise {
  id: string;
  session_id: string;
  exercise_id: string | null;
  exercise_name: string;
  measurement_type: MeasurementType;
  sort_order: number;
  superset_group: string | null;
  prescribed_sets: number;
  prescribed_warmup_sets: number;
  prescribed_rep_min: number | null;
  prescribed_rep_max: number | null;
  prescribed_weight_kg: number | null;
  prescribed_duration_sec: number | null;
  prescribed_distance_m: number | null;
  prescribed_rest_seconds: number;
  prescribed_tempo: string | null;
  prescribed_notes: string;
  is_skipped: boolean;
  client_notes: string;
  workout_sets?: WorkoutSet[];
}

export interface WorkoutSet {
  id: string;
  workout_exercise_id: string;
  session_id: string;
  set_number: number;
  set_type: WorkoutSetType;
  prescribed_reps: string | null;
  prescribed_weight_kg: number | null;
  prescribed_duration_sec: number | null;
  prescribed_distance_m: number | null;
  actual_weight_kg: number | null;
  actual_reps: number | null;
  actual_duration_sec: number | null;
  actual_distance_m: number | null;
  rpe: number | null;
  rir: number | null;
  is_completed: boolean;
  completed_at: string | null;
  is_pr: boolean;
  notes: string;
  updated_at: string;
}

export interface WorkoutFeedback {
  id: string;
  workout_session_id: string;
  trainer_id: string;
  client_id: string;
  comment: string;
  rating: number | null;
  created_at: string;
  updated_at: string;
  trainer?: Pick<Profile, 'id' | 'full_name' | 'avatar_url'>;
}

export interface TrainerNote {
  id: string;
  trainer_id: string;
  client_id: string;
  workout_session_id: string | null;
  appointment_id: string | null;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface TrainerBookingSettings {
  trainer_id: string;
  default_duration_minutes: number;
  buffer_minutes: number;
  min_notice_hours: number;
  max_advance_days: number;
  cancellation_window_hours: number;
  default_location: string;
  default_meeting_url: string;
  updated_at: string;
}

export interface TrainerAvailability {
  id: string;
  trainer_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_active: boolean;
  created_at: string;
}

export interface AvailabilityException {
  id: string;
  trainer_id: string;
  exception_date: string;
  is_unavailable: boolean;
  start_time: string | null;
  end_time: string | null;
  reason: string;
  created_at: string;
}

export interface Appointment {
  id: string;
  trainer_id: string;
  client_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  recurrence_rule: RecurrenceRule | null;
  recurrence_group_id: string | null;
  location: string;
  meeting_url: string;
  shared_notes: string;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  reminder_24h_sent_at: string | null;
  reminder_1h_sent_at: string | null;
  created_at: string;
  updated_at: string;
  client?: Pick<Profile, 'id' | 'full_name' | 'email' | 'avatar_url' | 'timezone'>;
  trainer?: Pick<Profile, 'id' | 'full_name' | 'email' | 'avatar_url' | 'timezone'>;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link_url: string | null;
  metadata: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPreferences {
  user_id: string;
  in_app_enabled: boolean;
  email_invitations: boolean;
  email_plan_updates: boolean;
  email_workout_activity: boolean;
  email_appointments: boolean;
  email_reminders: boolean;
  email_feedback: boolean;
  updated_at: string;
}
