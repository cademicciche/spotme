-- Complete Account Deletion & Trainer Linked-Client Guard
-- 1. Enforces that trainers must unlink all clients (no 'active' or 'paused' rows
--    in public.trainer_clients) before being permitted to delete their account.
-- 2. Completely wipes all user data across public tables in FK-safe order
--    (including ON DELETE RESTRICT plan_exercises -> exercises and ON DELETE SET NULL
--    tables such as email_outbox and client_invitations).
-- 3. Provides:
--    - public.get_account_deletion_status(): authenticated eligibility check
--    - public.purge_user_database_data(p_user_id): service_role helper used by the
--      delete-account Edge Function and delete_my_account()
--    - public.delete_my_account(): authenticated self-deletion RPC (fallback when
--      called after Storage API avatar cleanup, and testable directly in SQL).

create or replace function public.get_account_deletion_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_active_count int := 0;
  v_paused_count int := 0;
  v_linked_count int := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_user_id;

  if not found then
    raise exception 'User profile not found' using errcode = 'P0002';
  end if;

  if v_profile.role = 'trainer' then
    select
      count(*) filter (where status = 'active'),
      count(*) filter (where status = 'paused')
    into v_active_count, v_paused_count
    from public.trainer_clients
    where trainer_id = v_user_id
      and status <> 'ended';

    v_linked_count := v_active_count + v_paused_count;
  end if;

  return jsonb_build_object(
    'can_delete', (v_linked_count = 0),
    'role', v_profile.role,
    'linked_client_count', v_linked_count,
    'active_client_count', v_active_count,
    'paused_client_count', v_paused_count,
    'reason', case
      when v_linked_count > 0
        then 'You must unlink all clients before deleting your account.'
      else null
    end
  );
end;
$$;

revoke execute on function public.get_account_deletion_status() from public, anon;
grant execute on function public.get_account_deletion_status() to authenticated;

-- Internal transactional database wipe helper (service_role / postgres only)
create or replace function public.purge_user_database_data(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
  v_linked_count int := 0;
begin
  if p_user_id is null then
    raise exception 'User ID is required' using errcode = '22023';
  end if;

  -- Lock profile row to serialize concurrent deletion / mutation attempts
  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'User profile not found' using errcode = 'P0002';
  end if;

  -- Trainers must unlink all clients (both active and paused) before deleting their account
  if v_profile.role = 'trainer' then
    perform 1
    from public.trainer_clients
    where trainer_id = p_user_id
    for update;

    select count(*) into v_linked_count
    from public.trainer_clients
    where trainer_id = p_user_id
      and status <> 'ended';

    if v_linked_count > 0 then
      raise exception 'You must unlink all clients before deleting your account.'
        using errcode = 'P0001';
    end if;
  end if;

  -- 1. Purge email outbox rows referencing this user, their email, or their invitations
  delete from public.email_outbox
  where recipient_user_id = p_user_id
     or (v_profile.email <> '' and lower(recipient_email) = lower(v_profile.email))
     or (
       payload ? 'invitation_id'
       and payload->>'invitation_id' in (
         select id::text from public.client_invitations where trainer_id = p_user_id
       )
     );

  -- 2. Purge client invitations sent by or accepted by / addressed to this user
  delete from public.client_invitations
  where trainer_id = p_user_id
     or accepted_by = p_user_id
     or (v_profile.email <> '' and lower(invitee_email) = lower(v_profile.email));

  -- 3. Purge notifications & preferences
  delete from public.notifications
  where user_id = p_user_id;

  delete from public.notification_preferences
  where user_id = p_user_id;

  -- 4. Purge scheduling, availability, appointments, and private notes
  delete from public.appointment_private_notes
  where trainer_id = p_user_id
     or appointment_id in (
       select id from public.appointments
       where trainer_id = p_user_id or client_id = p_user_id
     );

  delete from public.trainer_notes
  where trainer_id = p_user_id
     or client_id = p_user_id;

  delete from public.appointments
  where trainer_id = p_user_id
     or client_id = p_user_id;

  delete from public.availability_exceptions
  where trainer_id = p_user_id;

  delete from public.trainer_availability
  where trainer_id = p_user_id;

  delete from public.trainer_booking_settings
  where trainer_id = p_user_id;

  -- 5. Purge workout feedback & client's own workout sessions
  delete from public.workout_feedback
  where trainer_id = p_user_id
     or client_id = p_user_id;

  delete from public.workout_sessions
  where client_id = p_user_id;

  -- Detach former clients' workout history from this trainer and their plans/exercises
  update public.workout_sessions
  set trainer_id = null,
      plan_assignment_id = null,
      plan_version_id = null,
      plan_day_id = null
  where trainer_id = p_user_id;

  update public.workout_exercises
  set exercise_id = null
  where exercise_id in (
    select id from public.exercises where owner_trainer_id = p_user_id
  );

  -- 6. Purge plan assignments & workout plans hierarchy BEFORE deleting custom exercises
  --    (plan_exercises.exercise_id uses ON DELETE RESTRICT)
  delete from public.plan_assignments
  where trainer_id = p_user_id
     or client_id = p_user_id;

  update public.workout_plans
  set current_version_id = null
  where trainer_id = p_user_id;

  delete from public.plan_exercises
  where plan_day_id in (
    select pd.id
    from public.plan_days pd
    join public.plan_versions pv on pv.id = pd.plan_version_id
    join public.workout_plans wp on wp.id = pv.plan_id
    where wp.trainer_id = p_user_id
  )
  or exercise_id in (
    select id from public.exercises where owner_trainer_id = p_user_id
  );

  delete from public.plan_days
  where plan_version_id in (
    select pv.id
    from public.plan_versions pv
    join public.workout_plans wp on wp.id = pv.plan_id
    where wp.trainer_id = p_user_id
  );

  delete from public.plan_versions
  where plan_id in (
    select id from public.workout_plans where trainer_id = p_user_id
  )
  or created_by = p_user_id;

  delete from public.workout_plans
  where trainer_id = p_user_id;

  -- 7. Purge custom exercises owned by trainer
  delete from public.exercises
  where owner_trainer_id = p_user_id;

  -- 8. Purge bodyweight logs
  delete from public.bodyweight_logs
  where client_id = p_user_id;

  -- 9. Purge trainer-client relationship records
  delete from public.trainer_clients
  where trainer_id = p_user_id
     or client_id = p_user_id;

  -- 10. Purge profile row
  delete from public.profiles
  where id = p_user_id;

  return jsonb_build_object(
    'deleted_user_id', p_user_id,
    'role', v_profile.role,
    'avatar_url', v_profile.avatar_url
  );
end;
$$;

revoke execute on function public.purge_user_database_data(uuid) from public, anon, authenticated;
grant execute on function public.purge_user_database_data(uuid) to service_role;

-- Authenticated self-service account deletion RPC
-- Note: Avatar files in Supabase Storage should be removed via the Storage API
-- prior to calling this function (handled automatically by the delete-account
-- Edge Function or client fallback).
create or replace function public.delete_my_account()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  v_result := public.purge_user_database_data(v_user_id);

  delete from auth.users
  where id = v_user_id;

  return v_result || jsonb_build_object('auth_deleted', true);
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
