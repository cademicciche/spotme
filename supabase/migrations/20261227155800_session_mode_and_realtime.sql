-- Session Mode ('client_only' | 'trainer_led') & Live Realtime Updates
-- Allows trainers to mark plan days and training sessions as 'trainer_led' or 'client_only'.
-- Enforces strict write permissions via RLS and SECURITY DEFINER RPCs:
--   * 'client_only' (default): client starts, logs, and completes; trainer can view only (cannot start/log).
--   * 'trainer_led': active trainer starts, logs, and completes; client sees live updates read-only (cannot start/log).

-- ============================================================================
-- 1. SCHEMA CHANGES
-- ============================================================================
alter table public.plan_days
  add column if not exists session_mode text not null default 'client_only'
  check (session_mode in ('client_only', 'trainer_led'));

alter table public.workout_sessions
  add column if not exists session_mode text not null default 'client_only'
  check (session_mode in ('client_only', 'trainer_led'));

create index if not exists workout_sessions_mode_status_idx
  on public.workout_sessions (client_id, session_mode, status);

-- Enable FULL replica identity on child tables so Realtime filters on session_id
-- work reliably for INSERT, UPDATE, and DELETE events.
alter table public.workout_exercises replica identity full;
alter table public.workout_sets replica identity full;

-- Add workout session tables to supabase_realtime publication if present
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'workout_sessions'
    ) then
      alter publication supabase_realtime add table public.workout_sessions;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'workout_exercises'
    ) then
      alter publication supabase_realtime add table public.workout_exercises;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'workout_sets'
    ) then
      alter publication supabase_realtime add table public.workout_sets;
    end if;
  end if;
end $$;

-- ============================================================================
-- 2. ROW-LEVEL SECURITY POLICIES (ENFORCE SESSION MODE OWNERSHIP)
-- ============================================================================

-- workout_sessions write policies
drop policy if exists "workout_sessions_insert_client" on public.workout_sessions;
drop policy if exists "workout_sessions_update_client" on public.workout_sessions;
drop policy if exists "workout_sessions_insert_trainer_led" on public.workout_sessions;
drop policy if exists "workout_sessions_update_trainer_led" on public.workout_sessions;

create policy "workout_sessions_insert_client" on public.workout_sessions
  for insert to authenticated
  with check (
    client_id = (select auth.uid())
    and session_mode = 'client_only'
  );

create policy "workout_sessions_update_client" on public.workout_sessions
  for update to authenticated
  using (
    client_id = (select auth.uid())
    and session_mode = 'client_only'
  )
  with check (
    client_id = (select auth.uid())
    and session_mode = 'client_only'
  );

create policy "workout_sessions_insert_trainer_led" on public.workout_sessions
  for insert to authenticated
  with check (
    trainer_id = (select auth.uid())
    and session_mode = 'trainer_led'
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = workout_sessions.client_id
        and tc.status = 'active'
    )
  );

create policy "workout_sessions_update_trainer_led" on public.workout_sessions
  for update to authenticated
  using (
    trainer_id = (select auth.uid())
    and session_mode = 'trainer_led'
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = workout_sessions.client_id
        and tc.status = 'active'
    )
  )
  with check (
    trainer_id = (select auth.uid())
    and session_mode = 'trainer_led'
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = (select auth.uid())
        and tc.client_id = workout_sessions.client_id
        and tc.status = 'active'
    )
  );

-- workout_exercises write policies
drop policy if exists "workout_exercises_insert_client" on public.workout_exercises;
drop policy if exists "workout_exercises_update_client" on public.workout_exercises;
drop policy if exists "workout_exercises_insert_trainer_led" on public.workout_exercises;
drop policy if exists "workout_exercises_update_trainer_led" on public.workout_exercises;

create policy "workout_exercises_insert_client" on public.workout_exercises
  for insert to authenticated
  with check (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_exercises.session_id
        and ws.client_id = (select auth.uid())
        and ws.session_mode = 'client_only'
    )
  );

create policy "workout_exercises_update_client" on public.workout_exercises
  for update to authenticated
  using (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_exercises.session_id
        and ws.client_id = (select auth.uid())
        and ws.session_mode = 'client_only'
    )
  )
  with check (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_exercises.session_id
        and ws.client_id = (select auth.uid())
        and ws.session_mode = 'client_only'
    )
  );

create policy "workout_exercises_insert_trainer_led" on public.workout_exercises
  for insert to authenticated
  with check (
    exists (
      select 1 from public.workout_sessions ws
      join public.trainer_clients tc
        on tc.trainer_id = ws.trainer_id
       and tc.client_id = ws.client_id
       and tc.status = 'active'
      where ws.id = workout_exercises.session_id
        and ws.trainer_id = (select auth.uid())
        and ws.session_mode = 'trainer_led'
    )
  );

create policy "workout_exercises_update_trainer_led" on public.workout_exercises
  for update to authenticated
  using (
    exists (
      select 1 from public.workout_sessions ws
      join public.trainer_clients tc
        on tc.trainer_id = ws.trainer_id
       and tc.client_id = ws.client_id
       and tc.status = 'active'
      where ws.id = workout_exercises.session_id
        and ws.trainer_id = (select auth.uid())
        and ws.session_mode = 'trainer_led'
    )
  )
  with check (
    exists (
      select 1 from public.workout_sessions ws
      join public.trainer_clients tc
        on tc.trainer_id = ws.trainer_id
       and tc.client_id = ws.client_id
       and tc.status = 'active'
      where ws.id = workout_exercises.session_id
        and ws.trainer_id = (select auth.uid())
        and ws.session_mode = 'trainer_led'
    )
  );

-- workout_sets write policies
drop policy if exists "workout_sets_insert_client" on public.workout_sets;
drop policy if exists "workout_sets_update_client" on public.workout_sets;
drop policy if exists "workout_sets_delete_client" on public.workout_sets;
drop policy if exists "workout_sets_insert_trainer_led" on public.workout_sets;
drop policy if exists "workout_sets_update_trainer_led" on public.workout_sets;
drop policy if exists "workout_sets_delete_trainer_led" on public.workout_sets;

create policy "workout_sets_insert_client" on public.workout_sets
  for insert to authenticated
  with check (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_sets.session_id
        and ws.client_id = (select auth.uid())
        and ws.session_mode = 'client_only'
    )
  );

create policy "workout_sets_update_client" on public.workout_sets
  for update to authenticated
  using (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_sets.session_id
        and ws.client_id = (select auth.uid())
        and ws.session_mode = 'client_only'
    )
  )
  with check (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_sets.session_id
        and ws.client_id = (select auth.uid())
        and ws.session_mode = 'client_only'
    )
  );

create policy "workout_sets_delete_client" on public.workout_sets
  for delete to authenticated
  using (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = workout_sets.session_id
        and ws.client_id = (select auth.uid())
        and ws.session_mode = 'client_only'
        and ws.status <> 'completed'
    )
  );

create policy "workout_sets_insert_trainer_led" on public.workout_sets
  for insert to authenticated
  with check (
    exists (
      select 1 from public.workout_sessions ws
      join public.trainer_clients tc
        on tc.trainer_id = ws.trainer_id
       and tc.client_id = ws.client_id
       and tc.status = 'active'
      where ws.id = workout_sets.session_id
        and ws.trainer_id = (select auth.uid())
        and ws.session_mode = 'trainer_led'
    )
  );

create policy "workout_sets_update_trainer_led" on public.workout_sets
  for update to authenticated
  using (
    exists (
      select 1 from public.workout_sessions ws
      join public.trainer_clients tc
        on tc.trainer_id = ws.trainer_id
       and tc.client_id = ws.client_id
       and tc.status = 'active'
      where ws.id = workout_sets.session_id
        and ws.trainer_id = (select auth.uid())
        and ws.session_mode = 'trainer_led'
    )
  )
  with check (
    exists (
      select 1 from public.workout_sessions ws
      join public.trainer_clients tc
        on tc.trainer_id = ws.trainer_id
       and tc.client_id = ws.client_id
       and tc.status = 'active'
      where ws.id = workout_sets.session_id
        and ws.trainer_id = (select auth.uid())
        and ws.session_mode = 'trainer_led'
    )
  );

create policy "workout_sets_delete_trainer_led" on public.workout_sets
  for delete to authenticated
  using (
    exists (
      select 1 from public.workout_sessions ws
      join public.trainer_clients tc
        on tc.trainer_id = ws.trainer_id
       and tc.client_id = ws.client_id
       and tc.status = 'active'
      where ws.id = workout_sets.session_id
        and ws.trainer_id = (select auth.uid())
        and ws.session_mode = 'trainer_led'
        and ws.status <> 'completed'
    )
  );

-- ============================================================================
-- 3. TRANSACTIONAL RPC UPDATES
-- ============================================================================

-- Start (or idempotently resume) a workout session respecting session_mode
create or replace function public.start_workout_session(
  p_plan_assignment_id uuid,
  p_plan_day_id uuid,
  p_scheduled_date date default current_date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_assign public.plan_assignments%rowtype;
  v_is_client boolean := false;
  v_is_trainer boolean := false;
  v_existing public.workout_sessions%rowtype;
  v_plan_name text;
  v_trainer_name text;
  v_day public.plan_days%rowtype;
  v_raw_mode text;
  v_session_mode text;
  v_session_id uuid;
  v_ex record;
  v_we_id uuid;
  v_set_num int;
  v_snapshot jsonb;
  v_rep_label text;
  v_target_date date := coalesce(p_scheduled_date, current_date);
begin
  if v_caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_assign
  from public.plan_assignments
  where id = p_plan_assignment_id;

  if not found then
    raise exception 'Assigned workout plan not found' using errcode = '42501';
  end if;

  v_is_client := (v_caller = v_assign.client_id);
  v_is_trainer := (
    v_caller = v_assign.trainer_id
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = v_assign.trainer_id
        and tc.client_id = v_assign.client_id
        and tc.status = 'active'
    )
  );

  if not v_is_client and not v_is_trainer then
    raise exception 'Not authorized to access this workout assignment' using errcode = '42501';
  end if;

  select * into v_day
  from public.plan_days
  where id = p_plan_day_id and plan_version_id = v_assign.plan_version_id;

  if not found then
    raise exception 'Workout day not found in assigned plan version' using errcode = 'P0002';
  end if;

  -- Effective mode: per-assignment day override -> plan_days default -> 'client_only'
  v_raw_mode := coalesce(
    nullif(v_assign.day_overrides->'session_modes'->>v_day.id::text, ''),
    v_day.session_mode,
    'client_only'
  );
  v_session_mode := case
    when v_raw_mode = 'trainer_led' then 'trainer_led'
    else 'client_only'
  end;

  -- Check for an existing in-progress or not_started session for this assignment/day/date
  select * into v_existing
  from public.workout_sessions
  where client_id = v_assign.client_id
    and plan_assignment_id = p_plan_assignment_id
    and plan_day_id = p_plan_day_id
    and scheduled_date = v_target_date
    and status in ('in_progress', 'not_started')
  order by case when status = 'in_progress' then 0 else 1 end, created_at desc
  limit 1
  for update;

  if found then
    if v_existing.session_mode = 'trainer_led' and not v_is_trainer then
      raise exception 'This session is trainer-led and can only be started by your trainer' using errcode = '42501';
    end if;
    if v_existing.session_mode = 'client_only' and not v_is_client then
      raise exception 'This session is client-only and can only be started by the client' using errcode = '42501';
    end if;

    if v_existing.status = 'not_started' then
      update public.workout_sessions
      set status = 'in_progress',
          started_at = coalesce(started_at, now()),
          last_synced_at = now()
      where id = v_existing.id;
    end if;

    return v_existing.id;
  end if;

  -- Enforce who is allowed to start a new session
  if v_session_mode = 'trainer_led' and not v_is_trainer then
    raise exception 'This session is trainer-led and can only be started by your trainer' using errcode = '42501';
  end if;

  if v_session_mode = 'client_only' and not v_is_client then
    raise exception 'This session is client-only and can only be started by the client' using errcode = '42501';
  end if;

  select name into v_plan_name from public.workout_plans where id = v_assign.plan_id;

  -- Build immutable JSON prescription snapshot
  select jsonb_build_object(
    'plan_id', v_assign.plan_id,
    'plan_name', v_plan_name,
    'plan_version_id', v_assign.plan_version_id,
    'day_id', v_day.id,
    'day_name', v_day.name,
    'day_notes', v_day.notes,
    'week_number', v_day.week_number,
    'session_mode', v_session_mode,
    'exercises', coalesce((
      select jsonb_agg(jsonb_build_object(
        'exercise_id', pe.exercise_id,
        'exercise_name', e.name,
        'measurement_type', e.measurement_type,
        'sort_order', pe.sort_order,
        'superset_group', pe.superset_group,
        'warmup_sets', pe.warmup_sets,
        'working_sets', pe.working_sets,
        'rep_min', pe.rep_min,
        'rep_max', pe.rep_max,
        'target_weight_kg', pe.target_weight_kg,
        'target_duration_sec', pe.target_duration_sec,
        'target_distance_m', pe.target_distance_m,
        'rest_seconds', pe.rest_seconds,
        'tempo', pe.tempo,
        'notes', pe.notes
      ) order by pe.sort_order)
      from public.plan_exercises pe
      join public.exercises e on e.id = pe.exercise_id
      where pe.plan_day_id = v_day.id
    ), '[]'::jsonb)
  ) into v_snapshot;

  insert into public.workout_sessions (
    client_id, trainer_id, plan_assignment_id, plan_version_id, plan_day_id,
    title, scheduled_date, status, session_mode, prescription_snapshot, started_at
  )
  values (
    v_assign.client_id, v_assign.trainer_id, v_assign.id, v_assign.plan_version_id, v_day.id,
    v_day.name, v_target_date, 'in_progress', v_session_mode, v_snapshot, now()
  )
  returning id into v_session_id;

  -- Materialize snapshot exercises and sets
  for v_ex in
    select pe.*, e.name as exercise_name, e.measurement_type
    from public.plan_exercises pe
    join public.exercises e on e.id = pe.exercise_id
    where pe.plan_day_id = v_day.id
    order by pe.sort_order asc
  loop
    insert into public.workout_exercises (
      session_id, exercise_id, exercise_name, measurement_type, sort_order, superset_group,
      prescribed_sets, prescribed_warmup_sets, prescribed_rep_min, prescribed_rep_max,
      prescribed_weight_kg, prescribed_duration_sec, prescribed_distance_m,
      prescribed_rest_seconds, prescribed_tempo, prescribed_notes
    )
    values (
      v_session_id, v_ex.exercise_id, v_ex.exercise_name, v_ex.measurement_type, v_ex.sort_order, v_ex.superset_group,
      v_ex.working_sets, v_ex.warmup_sets, v_ex.rep_min, v_ex.rep_max,
      v_ex.target_weight_kg, v_ex.target_duration_sec, v_ex.target_distance_m,
      v_ex.rest_seconds, v_ex.tempo, v_ex.notes
    )
    returning id into v_we_id;

    v_rep_label := case
      when v_ex.rep_min is not null and v_ex.rep_max is not null and v_ex.rep_min <> v_ex.rep_max
        then v_ex.rep_min::text || '-' || v_ex.rep_max::text
      when v_ex.rep_min is not null then v_ex.rep_min::text
      when v_ex.rep_max is not null then v_ex.rep_max::text
      else null
    end;

    -- Warmup sets
    for v_set_num in 1..v_ex.warmup_sets loop
      insert into public.workout_sets (
        workout_exercise_id, session_id, set_number, set_type,
        prescribed_reps, prescribed_weight_kg, prescribed_duration_sec, prescribed_distance_m
      )
      values (
        v_we_id, v_session_id, v_set_num, 'warmup',
        v_rep_label,
        case when v_ex.target_weight_kg is not null then round(v_ex.target_weight_kg * 0.6, 1) else null end,
        v_ex.target_duration_sec,
        v_ex.target_distance_m
      );
    end loop;

    -- Working sets
    for v_set_num in 1..v_ex.working_sets loop
      insert into public.workout_sets (
        workout_exercise_id, session_id, set_number, set_type,
        prescribed_reps, prescribed_weight_kg, prescribed_duration_sec, prescribed_distance_m
      )
      values (
        v_we_id, v_session_id, v_ex.warmup_sets + v_set_num, 'working',
        v_rep_label,
        v_ex.target_weight_kg,
        v_ex.target_duration_sec,
        v_ex.target_distance_m
      );
    end loop;
  end loop;

  -- Notify client when their trainer starts a live trainer-led session
  if v_session_mode = 'trainer_led' then
    select full_name into v_trainer_name from public.profiles where id = v_assign.trainer_id;
    perform public.notify_user(
      v_assign.client_id,
      'workout_started',
      coalesce(v_trainer_name, 'Your trainer') || ' started ' || v_day.name,
      'Follow your trainer-led session live as sets are logged.',
      '/client/workouts/log/' || v_session_id::text,
      jsonb_build_object('session_id', v_session_id, 'session_mode', v_session_mode),
      'workout-start:' || v_session_id::text,
      null,
      null
    );
  end if;

  return v_session_id;
end;
$$;

revoke execute on function public.start_workout_session(uuid, uuid, date) from public, anon;
grant execute on function public.start_workout_session(uuid, uuid, date) to authenticated;

-- Complete a workout session respecting session_mode ownership
create or replace function public.complete_workout_session(
  p_session_id uuid,
  p_client_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_session public.workout_sessions%rowtype;
  v_is_client boolean := false;
  v_is_trainer boolean := false;
  v_client_name text;
  v_trainer_name text;
  v_volume_kg numeric(12,2);
  v_working_sets int;
  v_total_reps int;
  v_duration int;
  v_pr_count int := 0;
  v_we record;
  v_prior_best numeric;
  v_best_set_id uuid;
  v_best_weight numeric;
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

  v_is_client := (v_caller = v_session.client_id);
  v_is_trainer := (
    v_session.trainer_id is not null
    and v_caller = v_session.trainer_id
    and exists (
      select 1 from public.trainer_clients tc
      where tc.trainer_id = v_session.trainer_id
        and tc.client_id = v_session.client_id
        and tc.status = 'active'
    )
  );

  if v_session.session_mode = 'trainer_led' then
    if not v_is_trainer then
      raise exception 'Only the trainer can complete a trainer-led workout session' using errcode = '42501';
    end if;
  else
    if not v_is_client then
      raise exception 'Only the client can complete a client-only workout session' using errcode = '42501';
    end if;
  end if;

  -- Compute volume = sum(weight * reps) strictly for completed working sets
  select
    coalesce(sum(coalesce(ws.actual_weight_kg, 0) * coalesce(ws.actual_reps, 0)), 0),
    count(*),
    coalesce(sum(coalesce(ws.actual_reps, 0)), 0)
  into v_volume_kg, v_working_sets, v_total_reps
  from public.workout_sets ws
  where ws.session_id = p_session_id
    and ws.set_type = 'working'
    and ws.is_completed = true;

  v_duration := greatest(60, extract(epoch from (now() - coalesce(v_session.started_at, v_session.created_at)))::int);

  -- Reset PR flags for this session before recalculating
  update public.workout_sets set is_pr = false where session_id = p_session_id;

  -- Detect weight PRs per exercise compared to prior completed sessions for the client
  for v_we in
    select id, exercise_id, measurement_type
    from public.workout_exercises
    where session_id = p_session_id and exercise_id is not null and is_skipped = false
  loop
    if v_we.measurement_type = 'weight_reps' then
      select max(prev_s.actual_weight_kg) into v_prior_best
      from public.workout_sets prev_s
      join public.workout_exercises prev_e on prev_e.id = prev_s.workout_exercise_id
      join public.workout_sessions prev_sess on prev_sess.id = prev_s.session_id
      where prev_sess.client_id = v_session.client_id
        and prev_sess.status = 'completed'
        and prev_sess.id <> p_session_id
        and prev_e.exercise_id = v_we.exercise_id
        and prev_s.set_type = 'working'
        and prev_s.is_completed = true
        and prev_s.actual_weight_kg is not null;

      select ws.id, ws.actual_weight_kg into v_best_set_id, v_best_weight
      from public.workout_sets ws
      where ws.workout_exercise_id = v_we.id
        and ws.set_type = 'working'
        and ws.is_completed = true
        and ws.actual_weight_kg is not null
        and ws.actual_weight_kg > 0
      order by ws.actual_weight_kg desc, coalesce(ws.actual_reps, 0) desc
      limit 1;

      if v_best_set_id is not null and (v_prior_best is null or v_best_weight > v_prior_best) then
        update public.workout_sets set is_pr = true where id = v_best_set_id;
        v_pr_count := v_pr_count + 1;
      end if;
    elsif v_we.measurement_type = 'bodyweight_reps' then
      select max(prev_s.actual_reps) into v_prior_best
      from public.workout_sets prev_s
      join public.workout_exercises prev_e on prev_e.id = prev_s.workout_exercise_id
      join public.workout_sessions prev_sess on prev_sess.id = prev_s.session_id
      where prev_sess.client_id = v_session.client_id
        and prev_sess.status = 'completed'
        and prev_sess.id <> p_session_id
        and prev_e.exercise_id = v_we.exercise_id
        and prev_s.set_type = 'working'
        and prev_s.is_completed = true
        and prev_s.actual_reps is not null;

      select ws.id, ws.actual_reps into v_best_set_id, v_best_weight
      from public.workout_sets ws
      where ws.workout_exercise_id = v_we.id
        and ws.set_type = 'working'
        and ws.is_completed = true
        and ws.actual_reps is not null
        and ws.actual_reps > 0
      order by ws.actual_reps desc
      limit 1;

      if v_best_set_id is not null and (v_prior_best is null or v_best_weight > v_prior_best) then
        update public.workout_sets set is_pr = true where id = v_best_set_id;
        v_pr_count := v_pr_count + 1;
      end if;
    end if;
  end loop;

  update public.workout_sessions
  set status = 'completed',
      completed_at = now(),
      duration_seconds = v_duration,
      total_volume_kg = v_volume_kg,
      total_working_sets = v_working_sets,
      total_reps = v_total_reps,
      client_notes = coalesce(p_client_notes, client_notes),
      last_synced_at = now()
  where id = p_session_id;

  if v_session.session_mode = 'trainer_led' then
    select full_name into v_trainer_name from public.profiles where id = v_session.trainer_id;
    perform public.notify_user(
      v_session.client_id,
      'workout_completed',
      coalesce(v_trainer_name, 'Your trainer') || ' completed ' || v_session.title,
      v_working_sets::text || ' working sets logged' ||
        case when v_pr_count > 0 then ' • ' || v_pr_count::text || ' new PR' || case when v_pr_count > 1 then 's' else '' end else '' end || '.',
      '/client/workouts/history/' || p_session_id::text,
      jsonb_build_object('session_id', p_session_id, 'client_id', v_session.client_id, 'pr_count', v_pr_count, 'session_mode', v_session.session_mode),
      'workout-done:' || p_session_id::text,
      'workout_completed',
      'Trainer-led workout finished: ' || v_session.title
    );
  elsif v_session.trainer_id is not null then
    select full_name into v_client_name from public.profiles where id = v_session.client_id;
    perform public.notify_user(
      v_session.trainer_id,
      'workout_completed',
      v_client_name || ' completed ' || v_session.title,
      v_working_sets::text || ' working sets logged' ||
        case when v_pr_count > 0 then ' • ' || v_pr_count::text || ' new PR' || case when v_pr_count > 1 then 's' else '' end else '' end || '.',
      '/trainer/clients/' || v_session.client_id::text || '?session=' || p_session_id::text,
      jsonb_build_object('session_id', p_session_id, 'client_id', v_session.client_id, 'pr_count', v_pr_count, 'session_mode', v_session.session_mode),
      'workout-done:' || p_session_id::text,
      'workout_completed',
      v_client_name || ' finished ' || v_session.title
    );
  end if;

  return jsonb_build_object(
    'session_id', p_session_id,
    'duration_seconds', v_duration,
    'total_volume_kg', v_volume_kg,
    'total_working_sets', v_working_sets,
    'total_reps', v_total_reps,
    'pr_count', v_pr_count
  );
end;
$$;

revoke execute on function public.complete_workout_session(uuid, text) from public, anon;
grant execute on function public.complete_workout_session(uuid, text) to authenticated;

-- Allow active trainers to switch an existing non-completed workout session's mode
create or replace function public.set_workout_session_mode(
  p_session_id uuid,
  p_session_mode text
)
returns public.workout_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_session public.workout_sessions%rowtype;
begin
  if v_caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_session_mode not in ('client_only', 'trainer_led') then
    raise exception 'Invalid session mode: must be client_only or trainer_led' using errcode = '22023';
  end if;

  select * into v_session
  from public.workout_sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'Workout session not found' using errcode = 'P0002';
  end if;

  if v_session.trainer_id is distinct from v_caller
     or not exists (
       select 1 from public.trainer_clients tc
       where tc.trainer_id = v_caller
         and tc.client_id = v_session.client_id
         and tc.status = 'active'
     ) then
    raise exception 'Only the active trainer can change session mode' using errcode = '42501';
  end if;

  if v_session.status = 'completed' then
    raise exception 'Completed sessions cannot change session mode' using errcode = 'P0001';
  end if;

  update public.workout_sessions
  set session_mode = p_session_mode,
      last_synced_at = now()
  where id = p_session_id
  returning * into v_session;

  return v_session;
end;
$$;

revoke execute on function public.set_workout_session_mode(uuid, text) from public, anon;
grant execute on function public.set_workout_session_mode(uuid, text) to authenticated;
