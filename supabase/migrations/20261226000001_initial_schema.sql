-- SpotMe Initial Database Schema
-- Extensions, tables, constraints, indexes, and integrity triggers

create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- Shared updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ============================================================================
-- 1. PROFILES & BODYWEIGHT LOGS
-- ============================================================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('trainer', 'client')),
  email text not null,
  full_name text not null,
  avatar_url text,
  bio text not null default '',
  goals text not null default '',
  timezone text not null default 'America/New_York',
  preferred_unit text not null default 'lb' check (preferred_unit in ('lb', 'kg')),
  height_cm numeric(5,1) check (height_cm is null or (height_cm > 50 and height_cm < 300)),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_role_idx on public.profiles (role);
create index profiles_email_lower_idx on public.profiles (lower(email));

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Protect profiles.role from client-side escalation
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    if current_user not in ('postgres', 'supabase_admin', 'service_role') then
      raise exception 'Role cannot be changed directly' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_prevent_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_role_escalation();

-- Automatically provision profile, notification prefs, and trainer booking settings on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_name text;
  v_tz text;
begin
  -- Role is fixed once at registration; defaults to 'client' unless trainer signup requested
  v_role := case
    when coalesce(new.raw_app_meta_data->>'role', new.raw_user_meta_data->>'role', 'client') = 'trainer'
      then 'trainer'
    else 'client'
  end;
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );
  v_tz := coalesce(nullif(trim(new.raw_user_meta_data->>'timezone'), ''), 'America/New_York');

  insert into public.profiles (id, role, email, full_name, timezone)
  values (new.id, v_role, lower(coalesce(new.email, '')), v_name, v_tz)
  on conflict (id) do nothing;

  insert into public.notification_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  if v_role = 'trainer' then
    insert into public.trainer_booking_settings (trainer_id)
    values (new.id)
    on conflict (trainer_id) do nothing;
  end if;

  return new;
end;
$$;

create table public.bodyweight_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  weight_kg numeric(6,2) not null check (weight_kg > 20 and weight_kg < 500),
  logged_at timestamptz not null default now(),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index bodyweight_logs_client_logged_idx on public.bodyweight_logs (client_id, logged_at desc);

-- ============================================================================
-- 2. TRAINER-CLIENT RELATIONSHIPS & INVITATIONS
-- ============================================================================
create table public.trainer_clients (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trainer_clients_distinct_users check (trainer_id <> client_id),
  constraint trainer_clients_unique_pair unique (trainer_id, client_id)
);

create index trainer_clients_trainer_status_idx on public.trainer_clients (trainer_id, status, client_id);
create index trainer_clients_client_status_idx on public.trainer_clients (client_id, status, trainer_id);

create trigger trainer_clients_set_updated_at
  before update on public.trainer_clients
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. EXERCISE LIBRARY
-- ============================================================================
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  owner_trainer_id uuid references public.profiles(id) on delete cascade,
  name text not null,
  instructions text not null default '',
  equipment text not null check (equipment in (
    'barbell', 'dumbbell', 'kettlebell', 'cable', 'machine',
    'bodyweight', 'bands', 'cardio', 'medicine_ball', 'other'
  )),
  exercise_type text not null check (exercise_type in (
    'strength', 'hypertrophy', 'cardio', 'mobility', 'plyometric', 'core'
  )),
  difficulty text not null default 'intermediate' check (difficulty in ('beginner', 'intermediate', 'advanced')),
  primary_muscles text[] not null default '{}',
  secondary_muscles text[] not null default '{}',
  measurement_type text not null default 'weight_reps' check (measurement_type in (
    'weight_reps', 'bodyweight_reps', 'duration', 'distance_duration'
  )),
  demo_media_url text,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index exercises_owner_idx on public.exercises (owner_trainer_id);
create index exercises_type_equip_idx on public.exercises (exercise_type, equipment, difficulty);
create index exercises_primary_muscles_gin_idx on public.exercises using gin (primary_muscles);

create trigger exercises_set_updated_at
  before update on public.exercises
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 4. WORKOUT PROGRAMMING & IMMUTABLE VERSIONING
-- ============================================================================
create table public.workout_plans (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text not null default '',
  duration_weeks int not null default 4 check (duration_weeks >= 1 and duration_weeks <= 52),
  schedule_mode text not null default 'weekly' check (schedule_mode in ('weekly', 'multi_week')),
  is_template boolean not null default true,
  is_archived boolean not null default false,
  current_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index workout_plans_trainer_idx on public.workout_plans (trainer_id, is_archived);

create trigger workout_plans_set_updated_at
  before update on public.workout_plans
  for each row execute function public.set_updated_at();

create table public.plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.workout_plans(id) on delete cascade,
  version_number int not null check (version_number >= 1),
  change_notes text not null default '',
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint plan_versions_unique_num unique (plan_id, version_number)
);

create index plan_versions_plan_idx on public.plan_versions (plan_id, version_number desc);
create index plan_versions_created_by_idx on public.plan_versions (created_by);

alter table public.workout_plans
  add constraint workout_plans_current_version_fkey
  foreign key (current_version_id) references public.plan_versions(id) on delete set null;

create index workout_plans_current_version_idx on public.workout_plans (current_version_id);

create table public.plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_version_id uuid not null references public.plan_versions(id) on delete cascade,
  week_number int not null default 1 check (week_number >= 1),
  day_of_week int check (day_of_week is null or (day_of_week >= 0 and day_of_week <= 6)),
  day_order int not null default 0,
  name text not null,
  notes text not null default '',
  is_rest_day boolean not null default false
);

create index plan_days_version_order_idx on public.plan_days (plan_version_id, week_number, day_order);

create table public.plan_exercises (
  id uuid primary key default gen_random_uuid(),
  plan_day_id uuid not null references public.plan_days(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  sort_order int not null default 0,
  superset_group text,
  warmup_sets int not null default 0 check (warmup_sets >= 0 and warmup_sets <= 10),
  working_sets int not null default 3 check (working_sets >= 1 and working_sets <= 20),
  rep_min int check (rep_min is null or rep_min >= 0),
  rep_max int check (rep_max is null or rep_max >= 0),
  target_weight_kg numeric(7,2) check (target_weight_kg is null or target_weight_kg >= 0),
  target_duration_sec int check (target_duration_sec is null or target_duration_sec >= 0),
  target_distance_m numeric(9,2) check (target_distance_m is null or target_distance_m >= 0),
  rest_seconds int not null default 90 check (rest_seconds >= 0 and rest_seconds <= 1200),
  tempo text,
  target_rpe numeric(3,1) check (target_rpe is null or (target_rpe >= 1 and target_rpe <= 10)),
  notes text not null default '',
  constraint plan_exercises_rep_range check (rep_min is null or rep_max is null or rep_max >= rep_min)
);

create index plan_exercises_day_order_idx on public.plan_exercises (plan_day_id, sort_order);
create index plan_exercises_exercise_idx on public.plan_exercises (exercise_id);

-- Invitations (defined after workout_plans so initial_plan_id FK works)
create table public.client_invitations (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  invitee_name text not null,
  invitee_email text not null,
  token_hash text not null unique,
  initial_plan_id uuid references public.workout_plans(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'expired', 'revoked')),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles(id) on delete set null,
  revoked_at timestamptz,
  sent_count int not null default 1 check (sent_count >= 1),
  last_sent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index client_invitations_trainer_status_idx on public.client_invitations (trainer_id, status, created_at desc);
create index client_invitations_email_idx on public.client_invitations (lower(invitee_email), status);
create index client_invitations_initial_plan_idx on public.client_invitations (initial_plan_id);
create index client_invitations_accepted_by_idx on public.client_invitations (accepted_by);

create trigger client_invitations_set_updated_at
  before update on public.client_invitations
  for each row execute function public.set_updated_at();

create table public.plan_assignments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.workout_plans(id) on delete cascade,
  plan_version_id uuid not null references public.plan_versions(id) on delete restrict,
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  start_date date not null default current_date,
  end_date date,
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'archived')),
  day_overrides jsonb not null default '{}'::jsonb,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index plan_assignments_client_status_idx on public.plan_assignments (client_id, status, start_date desc);
create index plan_assignments_trainer_status_idx on public.plan_assignments (trainer_id, status);
create index plan_assignments_plan_idx on public.plan_assignments (plan_id);
create index plan_assignments_version_idx on public.plan_assignments (plan_version_id);

create trigger plan_assignments_set_updated_at
  before update on public.plan_assignments
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 5. WORKOUT SESSIONS, SNAPSHOTS, LOGGED SETS & FEEDBACK
-- ============================================================================
create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  trainer_id uuid references public.profiles(id) on delete set null,
  plan_assignment_id uuid references public.plan_assignments(id) on delete set null,
  plan_version_id uuid references public.plan_versions(id) on delete set null,
  plan_day_id uuid references public.plan_days(id) on delete set null,
  title text not null,
  scheduled_date date,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  prescription_snapshot jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  completed_at timestamptz,
  duration_seconds int check (duration_seconds is null or duration_seconds >= 0),
  total_volume_kg numeric(12,2) not null default 0,
  total_working_sets int not null default 0,
  total_reps int not null default 0,
  client_notes text not null default '',
  last_synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index workout_sessions_client_status_date_idx on public.workout_sessions (client_id, status, completed_at desc);
create index workout_sessions_client_sched_idx on public.workout_sessions (client_id, scheduled_date desc);
create index workout_sessions_trainer_completed_idx on public.workout_sessions (trainer_id, completed_at desc);
create index workout_sessions_assignment_idx on public.workout_sessions (plan_assignment_id);
create index workout_sessions_plan_version_idx on public.workout_sessions (plan_version_id);
create index workout_sessions_plan_day_idx on public.workout_sessions (plan_day_id);

create trigger workout_sessions_set_updated_at
  before update on public.workout_sessions
  for each row execute function public.set_updated_at();

create table public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  exercise_id uuid references public.exercises(id) on delete set null,
  exercise_name text not null,
  measurement_type text not null default 'weight_reps' check (measurement_type in (
    'weight_reps', 'bodyweight_reps', 'duration', 'distance_duration'
  )),
  sort_order int not null default 0,
  superset_group text,
  prescribed_sets int not null default 0,
  prescribed_warmup_sets int not null default 0,
  prescribed_rep_min int,
  prescribed_rep_max int,
  prescribed_weight_kg numeric(7,2),
  prescribed_duration_sec int,
  prescribed_distance_m numeric(9,2),
  prescribed_rest_seconds int not null default 90,
  prescribed_tempo text,
  prescribed_notes text not null default '',
  is_skipped boolean not null default false,
  client_notes text not null default ''
);

create index workout_exercises_session_order_idx on public.workout_exercises (session_id, sort_order);
create index workout_exercises_exercise_idx on public.workout_exercises (exercise_id);

create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  workout_exercise_id uuid not null references public.workout_exercises(id) on delete cascade,
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  set_number int not null check (set_number >= 1),
  set_type text not null default 'working' check (set_type in ('warmup', 'working')),
  prescribed_reps text,
  prescribed_weight_kg numeric(7,2),
  prescribed_duration_sec int,
  prescribed_distance_m numeric(9,2),
  actual_weight_kg numeric(7,2) check (actual_weight_kg is null or actual_weight_kg >= 0),
  actual_reps int check (actual_reps is null or actual_reps >= 0),
  actual_duration_sec int check (actual_duration_sec is null or actual_duration_sec >= 0),
  actual_distance_m numeric(9,2) check (actual_distance_m is null or actual_distance_m >= 0),
  rpe numeric(3,1) check (rpe is null or (rpe >= 1 and rpe <= 10)),
  rir int check (rir is null or (rir >= 0 and rir <= 10)),
  is_completed boolean not null default false,
  completed_at timestamptz,
  is_pr boolean not null default false,
  notes text not null default '',
  updated_at timestamptz not null default now(),
  constraint workout_sets_unique_order unique (workout_exercise_id, set_number)
);

create index workout_sets_session_idx on public.workout_sets (session_id);
create index workout_sets_exercise_completed_idx on public.workout_sets (workout_exercise_id, is_completed);

create trigger workout_sets_set_updated_at
  before update on public.workout_sets
  for each row execute function public.set_updated_at();

create table public.workout_feedback (
  id uuid primary key default gen_random_uuid(),
  workout_session_id uuid not null references public.workout_sessions(id) on delete cascade,
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  comment text not null,
  rating int check (rating is null or (rating >= 1 and rating <= 5)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index workout_feedback_session_idx on public.workout_feedback (workout_session_id, created_at desc);
create index workout_feedback_client_idx on public.workout_feedback (client_id, created_at desc);
create index workout_feedback_trainer_idx on public.workout_feedback (trainer_id);

create trigger workout_feedback_set_updated_at
  before update on public.workout_feedback
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 6. SCHEDULING, AVAILABILITY & ATOMIC OVERLAP PROTECTION
-- ============================================================================
create table public.trainer_booking_settings (
  trainer_id uuid primary key references public.profiles(id) on delete cascade,
  default_duration_minutes int not null default 60 check (default_duration_minutes in (30, 45, 60, 75, 90, 120)),
  buffer_minutes int not null default 15 check (buffer_minutes >= 0 and buffer_minutes <= 60),
  min_notice_hours int not null default 12 check (min_notice_hours >= 0 and min_notice_hours <= 168),
  max_advance_days int not null default 30 check (max_advance_days >= 1 and max_advance_days <= 180),
  cancellation_window_hours int not null default 12 check (cancellation_window_hours >= 0 and cancellation_window_hours <= 168),
  default_location text not null default '',
  default_meeting_url text not null default '',
  updated_at timestamptz not null default now()
);

create trigger trainer_booking_settings_set_updated_at
  before update on public.trainer_booking_settings
  for each row execute function public.set_updated_at();

create table public.trainer_availability (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  day_of_week int not null check (day_of_week >= 0 and day_of_week <= 6),
  start_time time not null,
  end_time time not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint trainer_availability_valid_window check (end_time > start_time)
);

create index trainer_availability_trainer_day_idx on public.trainer_availability (trainer_id, day_of_week, is_active);

create table public.availability_exceptions (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  exception_date date not null,
  is_unavailable boolean not null default true,
  start_time time,
  end_time time,
  reason text not null default '',
  created_at timestamptz not null default now(),
  constraint availability_exceptions_valid check (
    is_unavailable = true or (start_time is not null and end_time is not null and end_time > start_time)
  )
);

create index availability_exceptions_trainer_date_idx on public.availability_exceptions (trainer_id, exception_date);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'Training Session',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  time_range tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored,
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled', 'no_show')),
  recurrence_rule text check (recurrence_rule is null or recurrence_rule in ('WEEKLY', 'BIWEEKLY')),
  recurrence_group_id uuid,
  location text not null default '',
  meeting_url text not null default '',
  shared_notes text not null default '',
  cancelled_by uuid references public.profiles(id) on delete set null,
  cancellation_reason text,
  reminder_24h_sent_at timestamptz,
  reminder_1h_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_valid_range check (ends_at > starts_at),
  constraint appointments_distinct_users check (trainer_id <> client_id),
  -- Concurrency-safe database exclusion constraints prevent double-booking
  constraint appointments_no_trainer_overlap exclude using gist (
    trainer_id with =,
    time_range with &&
  ) where (status in ('scheduled', 'completed', 'no_show')),
  constraint appointments_no_client_overlap exclude using gist (
    client_id with =,
    time_range with &&
  ) where (status in ('scheduled', 'completed', 'no_show'))
);

create index appointments_trainer_starts_idx on public.appointments (trainer_id, starts_at desc);
create index appointments_client_starts_idx on public.appointments (client_id, starts_at desc);
create index appointments_status_starts_idx on public.appointments (status, starts_at) where status = 'scheduled';
create index appointments_recurrence_group_idx on public.appointments (recurrence_group_id) where recurrence_group_id is not null;
create index appointments_cancelled_by_idx on public.appointments (cancelled_by) where cancelled_by is not null;

create trigger appointments_set_updated_at
  before update on public.appointments
  for each row execute function public.set_updated_at();

-- Private trainer notes (NEVER readable by clients)
create table public.trainer_notes (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  workout_session_id uuid references public.workout_sessions(id) on delete set null,
  appointment_id uuid references public.appointments(id) on delete set null,
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index trainer_notes_trainer_client_idx on public.trainer_notes (trainer_id, client_id, created_at desc);
create index trainer_notes_session_idx on public.trainer_notes (workout_session_id) where workout_session_id is not null;
create index trainer_notes_appointment_idx on public.trainer_notes (appointment_id) where appointment_id is not null;

create trigger trainer_notes_set_updated_at
  before update on public.trainer_notes
  for each row execute function public.set_updated_at();

create table public.appointment_private_notes (
  appointment_id uuid primary key references public.appointments(id) on delete cascade,
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

create index appointment_private_notes_trainer_idx on public.appointment_private_notes (trainer_id);

create trigger appointment_private_notes_set_updated_at
  before update on public.appointment_private_notes
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 7. NOTIFICATIONS, PREFERENCES & TRANSACTIONAL EMAIL OUTBOX
-- ============================================================================
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  link_url text,
  metadata jsonb not null default '{}'::jsonb,
  dedup_key text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;
create unique index notifications_dedup_key_uidx on public.notifications (dedup_key) where dedup_key is not null;

create table public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  in_app_enabled boolean not null default true,
  email_invitations boolean not null default true,
  email_plan_updates boolean not null default true,
  email_workout_activity boolean not null default true,
  email_appointments boolean not null default true,
  email_reminders boolean not null default true,
  email_feedback boolean not null default true,
  updated_at timestamptz not null default now()
);

create trigger notification_preferences_set_updated_at
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid references public.profiles(id) on delete set null,
  recipient_email text not null,
  template text not null,
  subject text not null,
  payload jsonb not null default '{}'::jsonb,
  dedup_key text unique,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts int not null default 0,
  last_error text,
  next_retry_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index email_outbox_pending_idx on public.email_outbox (status, next_retry_at) where status in ('pending', 'failed');
create index email_outbox_recipient_idx on public.email_outbox (recipient_user_id) where recipient_user_id is not null;

-- Attach auth signup trigger after notification_preferences & trainer_booking_settings exist
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
