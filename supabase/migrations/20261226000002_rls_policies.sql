-- SpotMe Row-Level Security Policies
-- Enforces strict tenant isolation, active trainer-client links, and trainer-only private notes.
-- Follows Supabase Postgres best practices: (select auth.uid()), TO authenticated, USING + WITH CHECK.

-- Enable RLS on ALL tables in public schema
alter table public.profiles enable row level security;
alter table public.bodyweight_logs enable row level security;
alter table public.trainer_clients enable row level security;
alter table public.client_invitations enable row level security;
alter table public.exercises enable row level security;
alter table public.workout_plans enable row level security;
alter table public.plan_versions enable row level security;
alter table public.plan_days enable row level security;
alter table public.plan_exercises enable row level security;
alter table public.plan_assignments enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.workout_sets enable row level security;
alter table public.workout_feedback enable row level security;
alter table public.trainer_notes enable row level security;
alter table public.trainer_booking_settings enable row level security;
alter table public.trainer_availability enable row level security;
alter table public.availability_exceptions enable row level security;
alter table public.appointments enable row level security;
alter table public.appointment_private_notes enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.email_outbox enable row level security;

-- ============================================================================
-- 1. PROFILES
-- ============================================================================
create policy "profiles_select_self_or_linked" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1 from public.trainer_clients tc
      where tc.status = 'active'
        and (
          (tc.trainer_id = (select auth.uid()) and tc.client_id = profiles.id)
          or (tc.client_id = (select auth.uid()) and tc.trainer_id = profiles.id)
        )
    )
  );

create policy "profiles_update_self" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ============================================================================
-- 2. BODYWEIGHT LOGS
-- ============================================================================
create policy "bodyweight_logs_select_owner_or_trainer" on public.bodyweight_logs
  for select to authenticated
  using (
    client_id = (select auth.uid())
    or exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = bodyweight_logs.client_id
        and tc.status = 'active'
    )
  );

create policy "bodyweight_logs_insert_client" on public.bodyweight_logs
  for insert to authenticated
  with check (client_id = (select auth.uid()));

create policy "bodyweight_logs_update_client" on public.bodyweight_logs
  for update to authenticated
  using (client_id = (select auth.uid()))
  with check (client_id = (select auth.uid()));

create policy "bodyweight_logs_delete_client" on public.bodyweight_logs
  for delete to authenticated
  using (client_id = (select auth.uid()));

-- ============================================================================
-- 3. TRAINER_CLIENTS
-- ============================================================================
create policy "trainer_clients_select_participants" on public.trainer_clients
  for select to authenticated
  using (
    trainer_id = (select auth.uid())
    or client_id = (select auth.uid())
  );

create policy "trainer_clients_update_trainer" on public.trainer_clients
  for update to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));

-- Inserts happen via transactional accept_client_invitation RPC (no direct client self-linking)

-- ============================================================================
-- 4. CLIENT_INVITATIONS
-- ============================================================================
create policy "client_invitations_select_trainer" on public.client_invitations
  for select to authenticated
  using (trainer_id = (select auth.uid()));

-- Mutations go through secure RPCs (create_client_invitation, resend_client_invitation, revoke_client_invitation, accept_client_invitation)

-- ============================================================================
-- 5. EXERCISES
-- ============================================================================
create policy "exercises_select_global_own_or_linked_trainer" on public.exercises
  for select to authenticated
  using (
    owner_trainer_id is null
    or owner_trainer_id = (select auth.uid())
    or exists (
      select 1 from public.trainer_clients tc
      where tc.client_id = (select auth.uid())
        and tc.trainer_id = exercises.owner_trainer_id
        and tc.status = 'active'
    )
  );

create policy "exercises_insert_trainer_custom" on public.exercises
  for insert to authenticated
  with check (
    owner_trainer_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'trainer'
    )
  );

create policy "exercises_update_trainer_custom" on public.exercises
  for update to authenticated
  using (owner_trainer_id = (select auth.uid()))
  with check (owner_trainer_id = (select auth.uid()));

create policy "exercises_delete_trainer_custom" on public.exercises
  for delete to authenticated
  using (owner_trainer_id = (select auth.uid()));

-- ============================================================================
-- 6. WORKOUT PLANS, VERSIONS, DAYS, EXERCISES
-- ============================================================================
create policy "workout_plans_select_owner_or_assigned_client" on public.workout_plans
  for select to authenticated
  using (
    trainer_id = (select auth.uid())
    or exists (
      select 1 from public.plan_assignments pa
      join public.trainer_clients tc
        on tc.trainer_id = pa.trainer_id
       and tc.client_id = pa.client_id
       and tc.status = 'active'
      where pa.plan_id = workout_plans.id
        and pa.client_id = (select auth.uid())
    )
  );

create policy "workout_plans_insert_trainer" on public.workout_plans
  for insert to authenticated
  with check (
    trainer_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'trainer'
    )
  );

create policy "workout_plans_update_trainer" on public.workout_plans
  for update to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));

create policy "workout_plans_delete_trainer" on public.workout_plans
  for delete to authenticated
  using (trainer_id = (select auth.uid()));

create policy "plan_versions_select_owner_or_assigned_client" on public.plan_versions
  for select to authenticated
  using (
    exists (
      select 1 from public.workout_plans wp
      where wp.id = plan_versions.plan_id
        and wp.trainer_id = (select auth.uid())
    )
    or exists (
      select 1 from public.plan_assignments pa
      join public.trainer_clients tc
        on tc.trainer_id = pa.trainer_id
       and tc.client_id = pa.client_id
       and tc.status = 'active'
      where pa.plan_version_id = plan_versions.id
        and pa.client_id = (select auth.uid())
    )
  );

create policy "plan_versions_insert_trainer" on public.plan_versions
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.workout_plans wp
      where wp.id = plan_versions.plan_id
        and wp.trainer_id = (select auth.uid())
    )
  );

create policy "plan_days_select_owner_or_assigned_client" on public.plan_days
  for select to authenticated
  using (
    exists (
      select 1 from public.plan_versions pv
      join public.workout_plans wp on wp.id = pv.plan_id
      where pv.id = plan_days.plan_version_id
        and wp.trainer_id = (select auth.uid())
    )
    or exists (
      select 1 from public.plan_assignments pa
      join public.trainer_clients tc
        on tc.trainer_id = pa.trainer_id
       and tc.client_id = pa.client_id
       and tc.status = 'active'
      where pa.plan_version_id = plan_days.plan_version_id
        and pa.client_id = (select auth.uid())
    )
  );

create policy "plan_days_insert_trainer" on public.plan_days
  for insert to authenticated
  with check (
    exists (
      select 1 from public.plan_versions pv
      join public.workout_plans wp on wp.id = pv.plan_id
      where pv.id = plan_days.plan_version_id
        and wp.trainer_id = (select auth.uid())
    )
  );

create policy "plan_exercises_select_owner_or_assigned_client" on public.plan_exercises
  for select to authenticated
  using (
    exists (
      select 1 from public.plan_days pd
      join public.plan_versions pv on pv.id = pd.plan_version_id
      join public.workout_plans wp on wp.id = pv.plan_id
      where pd.id = plan_exercises.plan_day_id
        and wp.trainer_id = (select auth.uid())
    )
    or exists (
      select 1 from public.plan_days pd
      join public.plan_assignments pa on pa.plan_version_id = pd.plan_version_id
      join public.trainer_clients tc
        on tc.trainer_id = pa.trainer_id
       and tc.client_id = pa.client_id
       and tc.status = 'active'
      where pd.id = plan_exercises.plan_day_id
        and pa.client_id = (select auth.uid())
    )
  );

create policy "plan_exercises_insert_trainer" on public.plan_exercises
  for insert to authenticated
  with check (
    exists (
      select 1 from public.plan_days pd
      join public.plan_versions pv on pv.id = pd.plan_version_id
      join public.workout_plans wp on wp.id = pv.plan_id
      where pd.id = plan_exercises.plan_day_id
        and wp.trainer_id = (select auth.uid())
    )
  );

-- ============================================================================
-- 7. PLAN ASSIGNMENTS
-- ============================================================================
create policy "plan_assignments_select_trainer_or_client" on public.plan_assignments
  for select to authenticated
  using (
    client_id = (select auth.uid())
    or (
      trainer_id = (select auth.uid())
      and exists (
        select 1 from public.trainer_clients tc
        where tc.trainer_id = (select auth.uid())
          and tc.client_id = plan_assignments.client_id
          and tc.status = 'active'
      )
    )
  );

create policy "plan_assignments_insert_trainer" on public.plan_assignments
  for insert to authenticated
  with check (
    trainer_id = (select auth.uid())
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = plan_assignments.client_id
        and tc.status = 'active'
    )
  );

create policy "plan_assignments_update_trainer" on public.plan_assignments
  for update to authenticated
  using (
    trainer_id = (select auth.uid())
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = plan_assignments.client_id
        and tc.status = 'active'
    )
  )
  with check (trainer_id = (select auth.uid()));

-- ============================================================================
-- 8. WORKOUT SESSIONS, EXERCISES, SETS & FEEDBACK
-- ============================================================================
create policy "workout_sessions_select_client_or_active_trainer" on public.workout_sessions
  for select to authenticated
  using (
    client_id = (select auth.uid())
    or exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = workout_sessions.client_id
        and tc.status = 'active'
    )
  );

create policy "workout_sessions_insert_client" on public.workout_sessions
  for insert to authenticated
  with check (client_id = (select auth.uid()));

create policy "workout_sessions_update_client" on public.workout_sessions
  for update to authenticated
  using (client_id = (select auth.uid()))
  with check (client_id = (select auth.uid()));

create policy "workout_exercises_select_client_or_active_trainer" on public.workout_exercises
  for select to authenticated
  using (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_exercises.session_id
        and (
          ws.client_id = (select auth.uid())
          or exists (
            select 1 from public.trainer_clients tc
            where tc.trainer_id = (select auth.uid())
              and tc.client_id = ws.client_id
              and tc.status = 'active'
          )
        )
    )
  );

create policy "workout_exercises_insert_client" on public.workout_exercises
  for insert to authenticated
  with check (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_exercises.session_id
        and ws.client_id = (select auth.uid())
    )
  );

create policy "workout_exercises_update_client" on public.workout_exercises
  for update to authenticated
  using (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_exercises.session_id
        and ws.client_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_exercises.session_id
        and ws.client_id = (select auth.uid())
    )
  );

create policy "workout_sets_select_client_or_active_trainer" on public.workout_sets
  for select to authenticated
  using (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_sets.session_id
        and (
          ws.client_id = (select auth.uid())
          or exists (
            select 1 from public.trainer_clients tc
            where tc.trainer_id = (select auth.uid())
              and tc.client_id = ws.client_id
              and tc.status = 'active'
          )
        )
    )
  );

create policy "workout_sets_insert_client" on public.workout_sets
  for insert to authenticated
  with check (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_sets.session_id
        and ws.client_id = (select auth.uid())
    )
  );

create policy "workout_sets_update_client" on public.workout_sets
  for update to authenticated
  using (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_sets.session_id
        and ws.client_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_sets.session_id
        and ws.client_id = (select auth.uid())
    )
  );

create policy "workout_sets_delete_client" on public.workout_sets
  for delete to authenticated
  using (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_sets.session_id
        and ws.client_id = (select auth.uid())
        and ws.status <> 'completed'
    )
  );

create policy "workout_feedback_select_client_or_active_trainer" on public.workout_feedback
  for select to authenticated
  using (
    client_id = (select auth.uid())
    or (
      trainer_id = (select auth.uid())
      and exists (
        select 1 from public.trainer_clients tc
        where tc.trainer_id = (select auth.uid())
          and tc.client_id = workout_feedback.client_id
          and tc.status = 'active'
      )
    )
  );

create policy "workout_feedback_insert_trainer" on public.workout_feedback
  for insert to authenticated
  with check (
    trainer_id = (select auth.uid())
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = workout_feedback.client_id
        and tc.status = 'active'
    )
  );

create policy "workout_feedback_update_trainer" on public.workout_feedback
  for update to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));

create policy "workout_feedback_delete_trainer" on public.workout_feedback
  for delete to authenticated
  using (trainer_id = (select auth.uid()));

-- ============================================================================
-- 9. TRAINER PRIVATE NOTES (NEVER CLIENT-READABLE)
-- ============================================================================
create policy "trainer_notes_select_owner_trainer_only" on public.trainer_notes
  for select to authenticated
  using (
    trainer_id = (select auth.uid())
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = trainer_notes.client_id
        and tc.status = 'active'
    )
  );

create policy "trainer_notes_insert_owner_trainer_only" on public.trainer_notes
  for insert to authenticated
  with check (
    trainer_id = (select auth.uid())
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = trainer_notes.client_id
        and tc.status = 'active'
    )
  );

create policy "trainer_notes_update_owner_trainer_only" on public.trainer_notes
  for update to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));

create policy "trainer_notes_delete_owner_trainer_only" on public.trainer_notes
  for delete to authenticated
  using (trainer_id = (select auth.uid()));

-- ============================================================================
-- 10. SCHEDULING, AVAILABILITY & APPOINTMENTS
-- ============================================================================
create policy "trainer_booking_settings_select_trainer_or_linked_client" on public.trainer_booking_settings
  for select to authenticated
  using (
    trainer_id = (select auth.uid())
    or exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = trainer_booking_settings.trainer_id
        and tc.client_id = (select auth.uid())
        and tc.status = 'active'
    )
  );

create policy "trainer_booking_settings_upsert_trainer" on public.trainer_booking_settings
  for insert to authenticated
  with check (trainer_id = (select auth.uid()));

create policy "trainer_booking_settings_update_trainer" on public.trainer_booking_settings
  for update to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));

create policy "trainer_availability_select_trainer_or_linked_client" on public.trainer_availability
  for select to authenticated
  using (
    trainer_id = (select auth.uid())
    or exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = trainer_availability.trainer_id
        and tc.client_id = (select auth.uid())
        and tc.status = 'active'
    )
  );

create policy "trainer_availability_manage_trainer" on public.trainer_availability
  for all to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));

create policy "availability_exceptions_select_trainer_or_linked_client" on public.availability_exceptions
  for select to authenticated
  using (
    trainer_id = (select auth.uid())
    or exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = availability_exceptions.trainer_id
        and tc.client_id = (select auth.uid())
        and tc.status = 'active'
    )
  );

create policy "availability_exceptions_manage_trainer" on public.availability_exceptions
  for all to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));

create policy "appointments_select_participants" on public.appointments
  for select to authenticated
  using (
    client_id = (select auth.uid())
    or (
      trainer_id = (select auth.uid())
      and exists (
        select 1 from public.trainer_clients tc
        where tc.trainer_id = (select auth.uid())
          and tc.client_id = appointments.client_id
          and tc.status = 'active'
      )
    )
  );

-- Direct trainer status updates (e.g., marking completed / no_show / location / shared_notes)
create policy "appointments_update_trainer" on public.appointments
  for update to authenticated
  using (
    trainer_id = (select auth.uid())
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = appointments.client_id
        and tc.status = 'active'
    )
  )
  with check (trainer_id = (select auth.uid()));

-- Appointment private notes: STRICTLY trainer-only!
create policy "appointment_private_notes_select_trainer" on public.appointment_private_notes
  for select to authenticated
  using (trainer_id = (select auth.uid()));

create policy "appointment_private_notes_insert_trainer" on public.appointment_private_notes
  for insert to authenticated
  with check (trainer_id = (select auth.uid()));

create policy "appointment_private_notes_update_trainer" on public.appointment_private_notes
  for update to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));

create policy "appointment_private_notes_delete_trainer" on public.appointment_private_notes
  for delete to authenticated
  using (trainer_id = (select auth.uid()));

-- ============================================================================
-- 11. NOTIFICATIONS & PREFERENCES
-- ============================================================================
create policy "notifications_select_self" on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "notifications_update_self" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "notification_preferences_select_self" on public.notification_preferences
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "notification_preferences_upsert_self" on public.notification_preferences
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "notification_preferences_update_self" on public.notification_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- email_outbox intentionally has ZERO policies for anon/authenticated (service_role only)
