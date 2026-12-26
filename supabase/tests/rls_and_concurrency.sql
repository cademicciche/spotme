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
-- TEST 5: Ending relationship revokes trainer access to client data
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

rollback;
