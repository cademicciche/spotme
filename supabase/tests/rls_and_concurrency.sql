-- SpotMe Database Authorization (RLS), Plan Versioning & Concurrency Verification Suite
-- Run against a PostgreSQL/Supabase instance:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_concurrency.sql
-- Everything executes inside a rolled-back transaction so the DB stays clean.

begin;

-- Deterministic test UUIDs for 2 unrelated trainers and 2 clients
create temp table test_ids (label text primary key, id uuid not null);
insert into test_ids values
  ('trainer_a', '11111111-1111-4111-8111-111111111111'),
  ('trainer_b', '22222222-2222-4222-8222-222222222222'),
  ('client_a',  '33333333-3333-4333-8333-333333333333'),
  ('client_b',  '44444444-4444-4444-8444-444444444444');

-- Seed auth.users (triggers handle_new_user -> profiles, notification_preferences, trainer_booking_settings)
insert into auth.users (id, instance_id, email, raw_user_meta_data, aud, role, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'trainer.a@spotme.test', '{"role":"trainer","full_name":"Coach Alex"}', 'authenticated', 'authenticated', '', now(), now(), now()),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'trainer.b@spotme.test', '{"role":"trainer","full_name":"Coach Morgan"}', 'authenticated', 'authenticated', '', now(), now(), now()),
  ('33333333-3333-4333-8333-333333333333', '00000000-0000-0000-0000-000000000000', 'client.a@spotme.test',  '{"role":"client","full_name":"Jordan Lee"}',  'authenticated', 'authenticated', '', now(), now(), now()),
  ('44444444-4444-4444-8444-444444444444', '00000000-0000-0000-0000-000000000000', 'client.b@spotme.test',  '{"role":"client","full_name":"Sam Patel"}',   'authenticated', 'authenticated', '', now(), now(), now());

-- Helper to impersonate a Supabase authenticated user
create or replace function pg_temp.act_as(p_user_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user_id::text, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end;
$$;

create or replace function pg_temp.reset_admin() returns void language plpgsql as $$
begin
  execute 'reset role';
end;
$$;

-- ============================================================================
-- TEST 1: Trainer A invites Client A; wrong email rejected; Client A accepts once
-- ============================================================================
do $$
declare
  v_inv jsonb;
  v_token text;
  v_failed boolean := false;
begin
  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  v_inv := public.create_client_invitation('Jordan Lee', 'client.a@spotme.test', null, 48);
  v_token := v_inv->>'raw_token';
  assert v_token is not null and length(v_token) = 64, 'Expected 64-char hex token';

  -- Client B (wrong email) must be rejected
  perform pg_temp.act_as('44444444-4444-4444-8444-444444444444');
  begin
    perform public.accept_client_invitation(v_token);
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Client B must not be able to accept Client A invitation';

  -- Client A accepts successfully
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  perform public.accept_client_invitation(v_token);

  -- Reusing the single-use token must fail
  v_failed := false;
  begin
    perform public.accept_client_invitation(v_token);
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Invitation token must be single-use';

  perform pg_temp.reset_admin();
end $$;

-- ============================================================================
-- TEST 2: Role escalation prevention
-- ============================================================================
do $$
declare
  v_failed boolean := false;
begin
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  begin
    update public.profiles set role = 'trainer' where id = '33333333-3333-4333-8333-333333333333';
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Client must NEVER be able to elevate role to trainer';
  perform pg_temp.reset_admin();
end $$;

-- ============================================================================
-- TEST 3: Private trainer notes are invisible to Client A and Trainer B
-- ============================================================================
do $$
declare
  v_count int;
begin
  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  insert into public.trainer_notes (trainer_id, client_id, content)
  values ('11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333', 'Confidential coaching cue');

  -- Client A must see 0 private notes
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  select count(*) into v_count from public.trainer_notes;
  assert v_count = 0, 'Client must NEVER read private trainer_notes';

  -- Unrelated Trainer B must see 0 private notes and 0 Client A profiles
  perform pg_temp.act_as('22222222-2222-4222-8222-222222222222');
  select count(*) into v_count from public.trainer_notes;
  assert v_count = 0, 'Unrelated Trainer B must not read Trainer A notes';

  select count(*) into v_count from public.profiles where id = '33333333-3333-4333-8333-333333333333';
  assert v_count = 0, 'Unrelated Trainer B must not read Client A profile';

  perform pg_temp.reset_admin();
end $$;

-- ============================================================================
-- TEST 4: Atomic appointment overlap exclusion constraint
-- ============================================================================
do $$
declare
  v_start timestamptz := date_trunc('day', now() + interval '3 days') + interval '14 hours';
  v_end   timestamptz := v_start + interval '1 hour';
  v_overlap_blocked boolean := false;
begin
  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  perform public.book_appointment(
    '11111111-1111-4111-8111-111111111111',
    '33333333-3333-4333-8333-333333333333',
    v_start, v_end, 'Strength Session'
  );

  -- Attempt overlapping booking 30 minutes later -> must fail with overlap violation
  begin
    perform public.book_appointment(
      '11111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333333',
      v_start + interval '30 minutes', v_end + interval '30 minutes', 'Overlapping Session'
    );
  exception when sqlstate '23P01' then
    v_overlap_blocked := true;
  end;
  assert v_overlap_blocked, 'Exclusion constraint must block overlapping appointments';

  perform pg_temp.reset_admin();
end $$;

-- ============================================================================
-- TEST 5: Session mode ('trainer_led' vs 'client_only') authorization & RLS
-- ============================================================================
do $$
declare
  v_ex_id uuid;
  v_plan_id uuid;
  v_ver_id uuid;
  v_trainer_day_id uuid;
  v_client_day_id uuid;
  v_assign_id uuid;
  v_trainer_session_id uuid;
  v_client_session_id uuid;
  v_trainer_set_id uuid;
  v_client_set_id uuid;
  v_failed boolean;
  v_updated_rows int;
  v_visible_count int;
begin
  -- Seed one custom exercise, plan, version, and two days (one trainer_led, one client_only)
  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  insert into public.exercises (owner_trainer_id, name, equipment, exercise_type, measurement_type)
  values ('11111111-1111-4111-8111-111111111111', 'Test Squat', 'barbell', 'strength', 'weight_reps')
  returning id into v_ex_id;

  insert into public.workout_plans (trainer_id, name)
  values ('11111111-1111-4111-8111-111111111111', 'Hybrid Program')
  returning id into v_plan_id;

  insert into public.plan_versions (plan_id, version_number, created_by)
  values (v_plan_id, 1, '11111111-1111-4111-8111-111111111111')
  returning id into v_ver_id;

  insert into public.plan_days (plan_version_id, week_number, day_order, name, session_mode)
  values (v_ver_id, 1, 0, 'Coach Strength Day', 'trainer_led')
  returning id into v_trainer_day_id;

  insert into public.plan_days (plan_version_id, week_number, day_order, name, session_mode)
  values (v_ver_id, 1, 1, 'Solo Conditioning Day', 'client_only')
  returning id into v_client_day_id;

  insert into public.plan_exercises (plan_day_id, exercise_id, sort_order, working_sets, rep_min, rep_max)
  values
    (v_trainer_day_id, v_ex_id, 0, 2, 5, 5),
    (v_client_day_id, v_ex_id, 0, 2, 8, 10);

  update public.workout_plans set current_version_id = v_ver_id where id = v_plan_id;

  v_assign_id := public.assign_workout_plan(
    v_plan_id,
    '33333333-3333-4333-8333-333333333333',
    current_date,
    'Hybrid plan'
  );

  -- Trainer CANNOT start a client_only day
  v_failed := false;
  begin
    perform public.start_workout_session(v_assign_id, v_client_day_id, current_date);
  exception when sqlstate '42501' then
    v_failed := true;
  end;
  assert v_failed, 'Trainer must NOT be able to start a client_only session';

  -- Client CANNOT start a trainer_led day
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  v_failed := false;
  begin
    perform public.start_workout_session(v_assign_id, v_trainer_day_id, current_date);
  exception when sqlstate '42501' then
    v_failed := true;
  end;
  assert v_failed, 'Client must NOT be able to start a trainer_led session';

  -- Trainer CAN start a trainer_led day, update rest timer, and log sets
  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  v_trainer_session_id := public.start_workout_session(v_assign_id, v_trainer_day_id, current_date);
  update public.workout_sessions
    set rest_timer_ends_at = now() + interval '90 seconds'
    where id = v_trainer_session_id;
  get diagnostics v_updated_rows = row_count;
  assert v_updated_rows = 1, 'Trainer must be able to update rest_timer_ends_at on a trainer_led session';

  select id into v_trainer_set_id from public.workout_sets where session_id = v_trainer_session_id limit 1;
  update public.workout_sets set actual_weight_kg = 100, actual_reps = 5, is_completed = true where id = v_trainer_set_id;
  get diagnostics v_updated_rows = row_count;
  assert v_updated_rows = 1, 'Trainer must be able to log sets on a trainer_led session';

  -- Client CAN read the live trainer_led session, rest timer, and sets, but CANNOT modify or complete it
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  select count(*) into v_visible_count
    from public.workout_sessions
    where id = v_trainer_session_id and rest_timer_ends_at is not null;
  assert v_visible_count = 1, 'Client must be able to read rest_timer_ends_at on a trainer_led session';

  update public.workout_sessions set rest_timer_ends_at = null where id = v_trainer_session_id;
  get diagnostics v_updated_rows = row_count;
  assert v_updated_rows = 0, 'Client must NOT be able to modify or skip rest_timer_ends_at on a trainer_led session';

  select count(*) into v_visible_count from public.workout_sets where session_id = v_trainer_session_id and is_completed = true;
  assert v_visible_count = 1, 'Client must be able to see live updates on a trainer_led session';

  update public.workout_sets set actual_reps = 99 where id = v_trainer_set_id;
  get diagnostics v_updated_rows = row_count;
  assert v_updated_rows = 0, 'Client must NOT be able to update sets on a trainer_led session';

  v_failed := false;
  begin
    perform public.complete_workout_session(v_trainer_session_id, 'client attempt');
  exception when sqlstate '42501' then
    v_failed := true;
  end;
  assert v_failed, 'Client must NOT be able to complete a trainer_led session';

  -- Trainer CAN complete the trainer_led session
  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  perform public.complete_workout_session(v_trainer_session_id, 'Strong session');

  -- Client CAN start, log, and complete a client_only day; Trainer CANNOT log or complete it
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  v_client_session_id := public.start_workout_session(v_assign_id, v_client_day_id, current_date);
  select id into v_client_set_id from public.workout_sets where session_id = v_client_session_id limit 1;
  update public.workout_sets set actual_weight_kg = 60, actual_reps = 10, is_completed = true where id = v_client_set_id;
  get diagnostics v_updated_rows = row_count;
  assert v_updated_rows = 1, 'Client must be able to log sets on a client_only session';

  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  update public.workout_sets set actual_reps = 1 where id = v_client_set_id;
  get diagnostics v_updated_rows = row_count;
  assert v_updated_rows = 0, 'Trainer must NOT be able to update sets on a client_only session';

  v_failed := false;
  begin
    perform public.complete_workout_session(v_client_session_id, 'trainer attempt');
  exception when sqlstate '42501' then
    v_failed := true;
  end;
  assert v_failed, 'Trainer must NOT be able to complete a client_only session';

  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  perform public.complete_workout_session(v_client_session_id, 'Felt good');

  -- TEST 5b: Deleting unfinished workout sessions, unassigning plans, and permanently deleting plans
  -- Completed sessions CANNOT be deleted by client or trainer
  v_failed := false;
  begin
    perform public.delete_unfinished_workout_session(v_client_session_id);
  exception when sqlstate 'P0001' then
    v_failed := true;
  end;
  assert v_failed, 'Client must NOT be able to delete a completed workout session';

  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  v_failed := false;
  begin
    perform public.delete_unfinished_workout_session(v_trainer_session_id);
  exception when sqlstate 'P0001' then
    v_failed := true;
  end;
  assert v_failed, 'Trainer must NOT be able to delete a completed workout session';

  -- Start an unfinished trainer_led session: client CANNOT delete, trainer CAN delete
  v_trainer_session_id := public.start_workout_session(v_assign_id, v_trainer_day_id, current_date + 1);

  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  v_failed := false;
  begin
    perform public.delete_unfinished_workout_session(v_trainer_session_id);
  exception when sqlstate '42501' then
    v_failed := true;
  end;
  assert v_failed, 'Client must NOT be able to delete an unfinished trainer_led session';

  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  perform public.delete_unfinished_workout_session(v_trainer_session_id);
  select count(*) into v_visible_count from public.workout_sessions where id = v_trainer_session_id;
  assert v_visible_count = 0, 'Trainer must be able to delete an unfinished trainer_led session';

  -- Start an unfinished client_only session: trainer CAN delete it
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  v_client_session_id := public.start_workout_session(v_assign_id, v_client_day_id, current_date + 1);

  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  perform public.delete_unfinished_workout_session(v_client_session_id);
  select count(*) into v_visible_count from public.workout_sessions where id = v_client_session_id;
  assert v_visible_count = 0, 'Trainer must be able to delete an unfinished client_only session';

  -- Start another unfinished client_only session: client CAN delete it
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  v_client_session_id := public.start_workout_session(v_assign_id, v_client_day_id, current_date + 2);
  perform public.delete_unfinished_workout_session(v_client_session_id);
  select count(*) into v_visible_count from public.workout_sessions where id = v_client_session_id;
  assert v_visible_count = 0, 'Client must be able to delete an unfinished client_only session';

  -- Client CANNOT unassign or delete trainer plan
  v_failed := false;
  begin
    perform public.unassign_workout_plan(v_assign_id);
  exception when sqlstate '42501' then
    v_failed := true;
  end;
  assert v_failed, 'Client must NOT be able to unassign a workout plan';

  v_failed := false;
  begin
    perform public.delete_workout_plan(v_plan_id);
  exception when sqlstate '42501' then
    v_failed := true;
  end;
  assert v_failed, 'Client must NOT be able to delete a workout plan';

  -- Trainer CAN unassign plan and permanently delete all plan data
  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  perform public.unassign_workout_plan(v_assign_id);
  select count(*) into v_visible_count from public.plan_assignments where id = v_assign_id;
  assert v_visible_count = 0, 'Trainer must be able to unassign a workout plan';

  -- Re-assign and verify permanent plan deletion cleans up plan + versions + days + exercises + assignments
  v_assign_id := public.assign_workout_plan(v_plan_id, '33333333-3333-4333-8333-333333333333', current_date, 'Reassigned');
  perform public.delete_workout_plan(v_plan_id);
  perform pg_temp.reset_admin();

  select count(*) into v_visible_count from public.workout_plans where id = v_plan_id;
  assert v_visible_count = 0, 'Deleted plan must be removed from workout_plans';
  select count(*) into v_visible_count from public.plan_versions where plan_id = v_plan_id;
  assert v_visible_count = 0, 'Deleted plan must remove all plan_versions';
  select count(*) into v_visible_count from public.plan_days where plan_version_id = v_ver_id;
  assert v_visible_count = 0, 'Deleted plan must remove all plan_days';
  select count(*) into v_visible_count from public.plan_assignments where plan_id = v_plan_id;
  assert v_visible_count = 0, 'Deleted plan must remove all plan_assignments';

  perform pg_temp.reset_admin();
end $$;

-- ============================================================================
-- TEST 6: Ending relationship revokes trainer access to client data
-- ============================================================================
do $$
declare
  v_count int;
begin
  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  update public.trainer_clients
  set status = 'ended', ended_at = now()
  where trainer_id = '11111111-1111-4111-8111-111111111111'
    and client_id = '33333333-3333-4333-8333-333333333333';

  select count(*) into v_count from public.profiles where id = '33333333-3333-4333-8333-333333333333';
  assert v_count = 0, 'Ending relationship must immediately revoke trainer access to client profile';
  perform pg_temp.reset_admin();
end $$;

-- ============================================================================
-- TEST 7: Avatars storage bucket configuration & per-user folder RLS
-- ============================================================================
do $$
declare
  v_public boolean;
  v_limit bigint;
  v_mimes text[];
  v_count int;
  v_failed boolean := false;
begin
  select public, file_size_limit, allowed_mime_types
    into v_public, v_limit, v_mimes
  from storage.buckets
  where id = 'avatars';

  assert v_public is true, 'avatars bucket must be public';
  assert v_limit = 2097152, 'avatars bucket file_size_limit must be 2 MiB';
  assert v_mimes @> array['image/jpeg', 'image/png', 'image/webp'], 'avatars bucket must allow JPEG/PNG/WebP';
  assert not (v_mimes @> array['image/svg+xml']), 'avatars bucket must NOT allow SVG';

  -- Client A can insert into their own folder
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  insert into storage.objects (bucket_id, name, owner)
  values ('avatars', '33333333-3333-4333-8333-333333333333/test-avatar.webp', '33333333-3333-4333-8333-333333333333');

  -- Client B cannot list, overwrite, or delete Client A's avatar object
  perform pg_temp.act_as('44444444-4444-4444-8444-444444444444');
  select count(*) into v_count
  from storage.objects
  where bucket_id = 'avatars' and name = '33333333-3333-4333-8333-333333333333/test-avatar.webp';
  assert v_count = 0, 'Users must not be able to list other users avatar objects';

  v_failed := false;
  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('avatars', '33333333-3333-4333-8333-333333333333/hijack.webp', '44444444-4444-4444-8444-444444444444');
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Users must NOT be able to upload into another users avatar folder';

  delete from storage.objects
  where bucket_id = 'avatars' and name = '33333333-3333-4333-8333-333333333333/test-avatar.webp';

  -- Owner can still see and delete their own avatar object
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  select count(*) into v_count
  from storage.objects
  where bucket_id = 'avatars' and name = '33333333-3333-4333-8333-333333333333/test-avatar.webp';
  assert v_count = 1, 'Other users delete attempt must not remove owners avatar';

  delete from storage.objects
  where bucket_id = 'avatars' and name = '33333333-3333-4333-8333-333333333333/test-avatar.webp';

  select count(*) into v_count
  from storage.objects
  where bucket_id = 'avatars' and name = '33333333-3333-4333-8333-333333333333/test-avatar.webp';
  assert v_count = 0, 'Owner must be able to delete their own avatar object';

  perform pg_temp.reset_admin();
end $$;

-- ============================================================================
-- TEST 8: Complete account deletion & trainer linked-client guard
-- ============================================================================
do $$
declare
  v_status jsonb;
  v_failed boolean := false;
  v_ex_id uuid;
  v_plan_id uuid;
  v_ver_id uuid;
  v_day_id uuid;
  v_count int;
begin
  -- Authenticated users must NOT be able to call purge_user_database_data directly
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  begin
    perform public.purge_user_database_data('11111111-1111-4111-8111-111111111111');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'Authenticated users must not be allowed to execute purge_user_database_data';

  -- Re-link Trainer A and Client A as active, and seed trainer-owned data including a custom exercise used in a plan
  perform pg_temp.reset_admin();
  update public.trainer_clients
  set status = 'active', ended_at = null
  where trainer_id = '11111111-1111-4111-8111-111111111111'
    and client_id = '33333333-3333-4333-8333-333333333333';

  perform pg_temp.act_as('11111111-1111-4111-8111-111111111111');

  insert into public.exercises (owner_trainer_id, name, equipment, exercise_type, measurement_type)
  values ('11111111-1111-4111-8111-111111111111', 'Coach Custom Press', 'barbell', 'strength', 'weight_reps')
  returning id into v_ex_id;

  insert into public.workout_plans (trainer_id, name)
  values ('11111111-1111-4111-8111-111111111111', 'Coach Deletion Plan')
  returning id into v_plan_id;

  insert into public.plan_versions (plan_id, version_number, created_by)
  values (v_plan_id, 1, '11111111-1111-4111-8111-111111111111')
  returning id into v_ver_id;

  insert into public.plan_days (plan_version_id, week_number, day_order, name)
  values (v_ver_id, 1, 0, 'Day 1')
  returning id into v_day_id;

  insert into public.plan_exercises (plan_day_id, exercise_id, sort_order, working_sets)
  values (v_day_id, v_ex_id, 0, 3);

  update public.workout_plans set current_version_id = v_ver_id where id = v_plan_id;

  insert into public.trainer_availability (trainer_id, day_of_week, start_time, end_time)
  values ('11111111-1111-4111-8111-111111111111', 1, '09:00', '17:00');

  perform public.create_client_invitation('Pending Prospect', 'prospect@spotme.test', v_plan_id, 48);

  -- Active linked client MUST block trainer account deletion
  v_status := public.get_account_deletion_status();
  assert (v_status->>'can_delete')::boolean is false, 'Trainer with active client must not be permitted to delete';
  assert (v_status->>'linked_client_count')::int = 1, 'Expected 1 linked client';
  assert (v_status->>'active_client_count')::int = 1, 'Expected 1 active client';

  v_failed := false;
  begin
    perform public.delete_my_account();
  exception when sqlstate 'P0001' then
    v_failed := true;
  end;
  assert v_failed, 'delete_my_account must reject trainer with active client';

  -- Paused linked client MUST ALSO block trainer account deletion
  update public.trainer_clients
  set status = 'paused'
  where trainer_id = '11111111-1111-4111-8111-111111111111'
    and client_id = '33333333-3333-4333-8333-333333333333';

  v_status := public.get_account_deletion_status();
  assert (v_status->>'can_delete')::boolean is false, 'Trainer with paused client must not be permitted to delete';
  assert (v_status->>'paused_client_count')::int = 1, 'Expected 1 paused client';

  v_failed := false;
  begin
    perform public.delete_my_account();
  exception when sqlstate 'P0001' then
    v_failed := true;
  end;
  assert v_failed, 'delete_my_account must reject trainer with paused client';

  -- Once Trainer A unlinks all clients (status = 'ended'), deletion succeeds and wipes all trainer data
  update public.trainer_clients
  set status = 'ended', ended_at = now()
  where trainer_id = '11111111-1111-4111-8111-111111111111'
    and client_id = '33333333-3333-4333-8333-333333333333';

  v_status := public.get_account_deletion_status();
  assert (v_status->>'can_delete')::boolean is true, 'Trainer with all clients unlinked must be permitted to delete';
  assert (v_status->>'linked_client_count')::int = 0, 'Expected 0 linked clients';

  perform public.delete_my_account();
  perform pg_temp.reset_admin();

  select count(*) into v_count from auth.users where id = '11111111-1111-4111-8111-111111111111';
  assert v_count = 0, 'Deleted trainer must be removed from auth.users';
  select count(*) into v_count from public.profiles where id = '11111111-1111-4111-8111-111111111111';
  assert v_count = 0, 'Deleted trainer must be removed from profiles';
  select count(*) into v_count from public.workout_plans where trainer_id = '11111111-1111-4111-8111-111111111111';
  assert v_count = 0, 'Deleted trainer workout_plans must be wiped';
  select count(*) into v_count from public.exercises where owner_trainer_id = '11111111-1111-4111-8111-111111111111';
  assert v_count = 0, 'Deleted trainer custom exercises must be wiped';
  select count(*) into v_count from public.trainer_availability where trainer_id = '11111111-1111-4111-8111-111111111111';
  assert v_count = 0, 'Deleted trainer availability must be wiped';
  select count(*) into v_count from public.trainer_booking_settings where trainer_id = '11111111-1111-4111-8111-111111111111';
  assert v_count = 0, 'Deleted trainer booking settings must be wiped';
  select count(*) into v_count from public.client_invitations where trainer_id = '11111111-1111-4111-8111-111111111111';
  assert v_count = 0, 'Deleted trainer invitations must be wiped';
  select count(*) into v_count from public.email_outbox where lower(recipient_email) = 'trainer.a@spotme.test' or lower(recipient_email) = 'prospect@spotme.test';
  assert v_count = 0, 'Deleted trainer email_outbox records must be wiped';
  select count(*) into v_count from public.trainer_notes where trainer_id = '11111111-1111-4111-8111-111111111111';
  assert v_count = 0, 'Deleted trainer notes must be wiped';
  select count(*) into v_count from public.notifications where user_id = '11111111-1111-4111-8111-111111111111';
  assert v_count = 0, 'Deleted trainer notifications must be wiped';

  -- Client A can delete their account and have all their data wiped
  perform pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  insert into public.bodyweight_logs (client_id, weight_kg, notes)
  values ('33333333-3333-4333-8333-333333333333', 75.5, 'Morning weigh-in');

  v_status := public.get_account_deletion_status();
  assert (v_status->>'can_delete')::boolean is true, 'Client must be permitted to delete their account';

  perform public.delete_my_account();
  perform pg_temp.reset_admin();

  select count(*) into v_count from auth.users where id = '33333333-3333-4333-8333-333333333333';
  assert v_count = 0, 'Deleted client must be removed from auth.users';
  select count(*) into v_count from public.profiles where id = '33333333-3333-4333-8333-333333333333';
  assert v_count = 0, 'Deleted client must be removed from profiles';
  select count(*) into v_count from public.bodyweight_logs where client_id = '33333333-3333-4333-8333-333333333333';
  assert v_count = 0, 'Deleted client bodyweight_logs must be wiped';
  select count(*) into v_count from public.workout_sessions where client_id = '33333333-3333-4333-8333-333333333333';
  assert v_count = 0, 'Deleted client workout_sessions must be wiped';
  select count(*) into v_count from public.notifications where user_id = '33333333-3333-4333-8333-333333333333';
  assert v_count = 0, 'Deleted client notifications must be wiped';
  select count(*) into v_count from public.email_outbox where lower(recipient_email) = 'client.a@spotme.test';
  assert v_count = 0, 'Deleted client email_outbox records must be wiped';
end $$;

rollback;
