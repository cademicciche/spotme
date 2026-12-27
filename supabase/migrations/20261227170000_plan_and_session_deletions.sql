-- Plan Unassignment, Permanent Plan Deletion, and Unfinished Workout Session Deletion
-- 1. Allows trainers to unassign plans from clients (deleting the plan_assignment while preserving completed session history).
-- 2. Allows trainers to permanently delete a workout plan and all of its versions, days, exercises, and assignments (keeping archive functionality intact).
-- 3. Allows deleting unfinished (status <> 'completed') workout sessions with strict session_mode rules:
--    * trainer_led: ONLY the active trainer is permitted to delete.
--    * client_only: BOTH the client AND their active trainer are permitted to delete.
--    * completed: neither client nor trainer may delete.

-- ============================================================================
-- 1. FOREIGN KEY ADJUSTMENT FOR CLEAN PLAN DELETION
-- ============================================================================
-- Previously plan_assignments.plan_version_id used ON DELETE RESTRICT, which blocked
-- deleting a workout_plan whenever any plan_assignment referenced one of its versions.
alter table public.plan_assignments
  drop constraint if exists plan_assignments_plan_version_id_fkey;

alter table public.plan_assignments
  add constraint plan_assignments_plan_version_id_fkey
  foreign key (plan_version_id) references public.plan_versions(id) on delete cascade;

-- ============================================================================
-- 2. ROW-LEVEL SECURITY DELETE POLICIES
-- ============================================================================

-- Plan hierarchy delete policies for owning trainer
drop policy if exists "plan_versions_delete_trainer" on public.plan_versions;
create policy "plan_versions_delete_trainer" on public.plan_versions
  for delete to authenticated
  using (
    exists (
      select 1 from public.workout_plans wp
      where wp.id = plan_versions.plan_id
        and wp.trainer_id = (select auth.uid())
    )
  );

drop policy if exists "plan_days_delete_trainer" on public.plan_days;
create policy "plan_days_delete_trainer" on public.plan_days
  for delete to authenticated
  using (
    exists (
      select 1 from public.plan_versions pv
      join public.workout_plans wp on wp.id = pv.plan_id
      where pv.id = plan_days.plan_version_id
        and wp.trainer_id = (select auth.uid())
    )
  );

drop policy if exists "plan_exercises_delete_trainer" on public.plan_exercises;
create policy "plan_exercises_delete_trainer" on public.plan_exercises
  for delete to authenticated
  using (
    exists (
      select 1 from public.plan_days pd
      join public.plan_versions pv on pv.id = pd.plan_version_id
      join public.workout_plans wp on wp.id = pv.plan_id
      where pd.id = plan_exercises.plan_day_id
        and wp.trainer_id = (select auth.uid())
    )
  );

-- Plan assignments delete policy for owning trainer (unassign)
drop policy if exists "plan_assignments_delete_trainer" on public.plan_assignments;
create policy "plan_assignments_delete_trainer" on public.plan_assignments
  for delete to authenticated
  using (trainer_id = (select auth.uid()));

-- Workout sessions delete policies (unfinished sessions only)
drop policy if exists "workout_sessions_delete_client" on public.workout_sessions;
drop policy if exists "workout_sessions_delete_trainer" on public.workout_sessions;

-- Clients may delete their own unfinished client_only sessions (never trainer_led, never completed)
create policy "workout_sessions_delete_client" on public.workout_sessions
  for delete to authenticated
  using (
    client_id = (select auth.uid())
    and session_mode = 'client_only'
    and status <> 'completed'
  );

-- Active trainers may delete unfinished sessions for their active clients
-- (both trainer_led sessions they own and client_only sessions)
create policy "workout_sessions_delete_trainer" on public.workout_sessions
  for delete to authenticated
  using (
    status <> 'completed'
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = workout_sessions.client_id
        and tc.status = 'active'
    )
    and (
      session_mode = 'client_only'
      or trainer_id is null
      or trainer_id = (select auth.uid())
    )
  );

-- ============================================================================
-- 3. TRANSACTIONAL RPC FUNCTIONS
-- ============================================================================

-- Unassign a workout plan from a client (trainer only)
create or replace function public.unassign_workout_plan(
  p_assignment_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_assignment public.plan_assignments%rowtype;
begin
  if v_caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_assignment
  from public.plan_assignments
  where id = p_assignment_id
  for update;

  if not found then
    raise exception 'Plan assignment not found' using errcode = 'P0002';
  end if;

  if v_assignment.trainer_id <> v_caller then
    raise exception 'Only the trainer who assigned this plan can unassign it' using errcode = '42501';
  end if;

  delete from public.plan_assignments
  where id = p_assignment_id;

  return true;
end;
$$;

revoke execute on function public.unassign_workout_plan(uuid) from public, anon;
grant execute on function public.unassign_workout_plan(uuid) to authenticated;

-- Permanently delete a workout plan and all associated plan data from the database (trainer only)
create or replace function public.delete_workout_plan(
  p_plan_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_plan public.workout_plans%rowtype;
begin
  if v_caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_plan
  from public.workout_plans
  where id = p_plan_id
  for update;

  if not found then
    raise exception 'Workout plan not found' using errcode = 'P0002';
  end if;

  if v_plan.trainer_id <> v_caller then
    raise exception 'Only the plan owner can delete this workout plan' using errcode = '42501';
  end if;

  -- Remove all assignments referencing this plan
  delete from public.plan_assignments
  where plan_id = p_plan_id;

  -- Break circular current_version_id pointer before deleting versions
  update public.workout_plans
  set current_version_id = null
  where id = p_plan_id;

  -- Explicitly purge all plan exercises, days, and versions
  delete from public.plan_exercises
  where plan_day_id in (
    select pd.id
    from public.plan_days pd
    join public.plan_versions pv on pv.id = pd.plan_version_id
    where pv.plan_id = p_plan_id
  );

  delete from public.plan_days
  where plan_version_id in (
    select id from public.plan_versions where plan_id = p_plan_id
  );

  delete from public.plan_versions
  where plan_id = p_plan_id;

  -- Delete the workout plan itself
  delete from public.workout_plans
  where id = p_plan_id;

  return true;
end;
$$;

revoke execute on function public.delete_workout_plan(uuid) from public, anon;
grant execute on function public.delete_workout_plan(uuid) to authenticated;

-- Delete an unfinished workout session enforcing role + session_mode rules
create or replace function public.delete_unfinished_workout_session(
  p_session_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_session public.workout_sessions%rowtype;
  v_is_client boolean := false;
  v_is_active_trainer boolean := false;
begin
  if v_caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_session
  from public.workout_sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'Workout session not found' using errcode = 'P0002';
  end if;

  if v_session.status = 'completed' then
    raise exception 'Completed workout sessions cannot be deleted' using errcode = 'P0001';
  end if;

  v_is_client := (v_caller = v_session.client_id);
  v_is_active_trainer := exists (
    select 1 from public.trainer_clients tc
    where tc.trainer_id = v_caller
      and tc.client_id = v_session.client_id
      and tc.status = 'active'
  );

  if v_session.session_mode = 'trainer_led' then
    if not (
      v_is_active_trainer
      and (v_session.trainer_id is null or v_session.trainer_id = v_caller)
    ) then
      raise exception 'Only the trainer can delete a trainer-led workout session' using errcode = '42501';
    end if;
  else
    if not (v_is_client or v_is_active_trainer) then
      raise exception 'Not authorized to delete this workout session' using errcode = '42501';
    end if;
  end if;

  -- Cascades to workout_exercises, workout_sets, and workout_feedback;
  -- trainer_notes.workout_session_id is set to null.
  delete from public.workout_sessions
  where id = p_session_id;

  return true;
end;
$$;

revoke execute on function public.delete_unfinished_workout_session(uuid) from public, anon;
grant execute on function public.delete_unfinished_workout_session(uuid) to authenticated;
