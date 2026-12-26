-- SpotMe Transactional RPC Functions
-- Handles invitations (hashed single-use tokens), plan versioning & assignment,
-- immutable workout snapshots, PR detection, and atomic conflict-safe booking.

-- Internal helper: enqueue notification + email respecting preferences
create or replace function public.notify_user(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_link_url text default null,
  p_metadata jsonb default '{}'::jsonb,
  p_dedup_key text default null,
  p_email_template text default null,
  p_email_subject text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefs public.notification_preferences%rowtype;
  v_email text;
  v_send_email boolean := false;
begin
  select * into v_prefs from public.notification_preferences where user_id = p_user_id;
  select email into v_email from public.profiles where id = p_user_id;

  if coalesce(v_prefs.in_app_enabled, true) then
    insert into public.notifications (user_id, type, title, body, link_url, metadata, dedup_key)
    values (p_user_id, p_type, p_title, p_body, p_link_url, p_metadata, p_dedup_key)
    on conflict (dedup_key) where dedup_key is not null do nothing;
  end if;

  if p_email_template is not null and v_email is not null and v_email <> '' then
    v_send_email := case
      when p_type in ('invitation_sent', 'invitation_accepted') then coalesce(v_prefs.email_invitations, true)
      when p_type in ('plan_assigned', 'plan_updated') then coalesce(v_prefs.email_plan_updates, true)
      when p_type in ('workout_completed') then coalesce(v_prefs.email_workout_activity, true)
      when p_type in ('appointment_booked', 'appointment_rescheduled', 'appointment_cancelled') then coalesce(v_prefs.email_appointments, true)
      when p_type in ('appointment_reminder') then coalesce(v_prefs.email_reminders, true)
      when p_type in ('workout_feedback') then coalesce(v_prefs.email_feedback, true)
      else true
    end;

    if v_send_email then
      insert into public.email_outbox (
        recipient_user_id, recipient_email, template, subject, payload, dedup_key
      )
      values (
        p_user_id,
        v_email,
        p_email_template,
        coalesce(p_email_subject, p_title),
        jsonb_build_object(
          'title', p_title,
          'body', p_body,
          'link_url', p_link_url
        ) || coalesce(p_metadata, '{}'::jsonb),
        case when p_dedup_key is not null then 'email:' || p_dedup_key else null end
      )
      on conflict (dedup_key) do nothing;
    end if;
  end if;
end;
$$;

revoke execute on function public.notify_user(uuid, text, text, text, text, jsonb, text, text, text) from public, anon, authenticated;

-- ============================================================================
-- 1. INVITATION RPCs (hashed single-use tokens, rate limiting, atomic accept)
-- ============================================================================
create or replace function public.create_client_invitation(
  p_invitee_name text,
  p_invitee_email text,
  p_initial_plan_id uuid default null,
  p_expires_in_hours int default 168
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trainer_id uuid := (select auth.uid());
  v_trainer_role text;
  v_trainer_name text;
  v_email text := lower(trim(p_invitee_email));
  v_name text := trim(p_invitee_name);
  v_recent_count int;
  v_raw_token text;
  v_token_hash text;
  v_expires_at timestamptz;
  v_invitation_id uuid;
begin
  if v_trainer_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select role, full_name into v_trainer_role, v_trainer_name
  from public.profiles where id = v_trainer_id;

  if v_trainer_role <> 'trainer' then
    raise exception 'Only trainers can invite clients' using errcode = '42501';
  end if;

  if v_name = '' or v_email = '' or position('@' in v_email) = 0 then
    raise exception 'Valid invitee name and email are required' using errcode = '22023';
  end if;

  -- Rate limit: max 25 invitations per 24 hours per trainer
  select count(*) into v_recent_count
  from public.client_invitations
  where trainer_id = v_trainer_id
    and last_sent_at > now() - interval '24 hours';

  if v_recent_count >= 25 then
    raise exception 'Invitation rate limit reached. Please wait before sending more invitations.' using errcode = 'P0001';
  end if;

  -- Prevent inviting an already actively linked client
  if exists (
    select 1 from public.trainer_clients tc
    join public.profiles p on p.id = tc.client_id
    where tc.trainer_id = v_trainer_id
      and tc.status = 'active'
      and lower(p.email) = v_email
  ) then
    raise exception 'This client is already linked to your roster' using errcode = '23505';
  end if;

  -- Validate optional initial plan ownership
  if p_initial_plan_id is not null and not exists (
    select 1 from public.workout_plans wp
    where wp.id = p_initial_plan_id and wp.trainer_id = v_trainer_id and wp.is_archived = false
  ) then
    raise exception 'Selected workout plan was not found' using errcode = '22023';
  end if;

  -- Revoke any prior pending invitation for the same trainer + email so only one token is active
  update public.client_invitations
  set status = 'revoked', revoked_at = now()
  where trainer_id = v_trainer_id
    and lower(invitee_email) = v_email
    and status = 'pending';

  v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(v_raw_token::bytea, 'sha256'), 'hex');
  v_expires_at := now() + make_interval(hours => greatest(1, least(p_expires_in_hours, 720)));

  insert into public.client_invitations (
    trainer_id, invitee_name, invitee_email, token_hash, initial_plan_id, expires_at
  )
  values (
    v_trainer_id, v_name, v_email, v_token_hash, p_initial_plan_id, v_expires_at
  )
  returning id into v_invitation_id;

  -- Queue transactional invitation email
  insert into public.email_outbox (
    recipient_email, template, subject, payload
  )
  values (
    v_email,
    'client_invitation',
    v_trainer_name || ' invited you to train on SpotMe',
    jsonb_build_object(
      'invitation_id', v_invitation_id,
      'trainer_name', v_trainer_name,
      'invitee_name', v_name,
      'invite_path', '/invite/' || v_raw_token,
      'expires_at', v_expires_at
    )
  );

  return jsonb_build_object(
    'invitation_id', v_invitation_id,
    'raw_token', v_raw_token,
    'expires_at', v_expires_at
  );
end;
$$;

grant execute on function public.create_client_invitation(text, text, uuid, int) to authenticated;

create or replace function public.resend_client_invitation(
  p_invitation_id uuid,
  p_expires_in_hours int default 168
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trainer_id uuid := (select auth.uid());
  v_trainer_name text;
  v_inv public.client_invitations%rowtype;
  v_raw_token text;
  v_token_hash text;
  v_expires_at timestamptz;
begin
  if v_trainer_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_inv
  from public.client_invitations
  where id = p_invitation_id and trainer_id = v_trainer_id
  for update;

  if not found then
    raise exception 'Invitation not found' using errcode = 'P0002';
  end if;

  if v_inv.status = 'accepted' then
    raise exception 'Accepted invitations cannot be resent' using errcode = 'P0001';
  end if;

  select full_name into v_trainer_name from public.profiles where id = v_trainer_id;

  v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(v_raw_token::bytea, 'sha256'), 'hex');
  v_expires_at := now() + make_interval(hours => greatest(1, least(p_expires_in_hours, 720)));

  update public.client_invitations
  set token_hash = v_token_hash,
      status = 'pending',
      expires_at = v_expires_at,
      revoked_at = null,
      sent_count = sent_count + 1,
      last_sent_at = now()
  where id = p_invitation_id;

  insert into public.email_outbox (
    recipient_email, template, subject, payload
  )
  values (
    v_inv.invitee_email,
    'client_invitation',
    'Reminder: ' || v_trainer_name || ' invited you to SpotMe',
    jsonb_build_object(
      'invitation_id', p_invitation_id,
      'trainer_name', v_trainer_name,
      'invitee_name', v_inv.invitee_name,
      'invite_path', '/invite/' || v_raw_token,
      'expires_at', v_expires_at
    )
  );

  return jsonb_build_object(
    'invitation_id', p_invitation_id,
    'raw_token', v_raw_token,
    'expires_at', v_expires_at
  );
end;
$$;

grant execute on function public.resend_client_invitation(uuid, int) to authenticated;

create or replace function public.revoke_client_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trainer_id uuid := (select auth.uid());
begin
  if v_trainer_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.client_invitations
  set status = 'revoked', revoked_at = now()
  where id = p_invitation_id
    and trainer_id = v_trainer_id
    and status = 'pending';

  if not found then
    raise exception 'Pending invitation not found' using errcode = 'P0002';
  end if;
end;
$$;

grant execute on function public.revoke_client_invitation(uuid) to authenticated;

-- Public-safe preview of an invitation by raw token (returns trainer identity only)
create or replace function public.preview_client_invitation(p_raw_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token_hash text;
  v_row record;
  v_effective_status text;
begin
  if p_raw_token is null or length(trim(p_raw_token)) < 16 then
    return null;
  end if;

  v_token_hash := encode(extensions.digest(trim(p_raw_token)::bytea, 'sha256'), 'hex');

  select
    ci.id,
    ci.invitee_name,
    ci.invitee_email,
    ci.status,
    ci.expires_at,
    p.full_name as trainer_name,
    p.avatar_url as trainer_avatar,
    p.bio as trainer_bio,
    wp.name as initial_plan_name
  into v_row
  from public.client_invitations ci
  join public.profiles p on p.id = ci.trainer_id
  left join public.workout_plans wp on wp.id = ci.initial_plan_id
  where ci.token_hash = v_token_hash;

  if not found then
    return null;
  end if;

  v_effective_status := case
    when v_row.status = 'pending' and v_row.expires_at < now() then 'expired'
    else v_row.status
  end;

  return jsonb_build_object(
    'id', v_row.id,
    'invitee_name', v_row.invitee_name,
    'invitee_email', v_row.invitee_email,
    'status', v_effective_status,
    'expires_at', v_row.expires_at,
    'trainer_name', v_row.trainer_name,
    'trainer_avatar', v_row.trainer_avatar,
    'trainer_bio', v_row.trainer_bio,
    'initial_plan_name', v_row.initial_plan_name
  );
end;
$$;

grant execute on function public.preview_client_invitation(text) to anon, authenticated;

-- Atomically validate email ownership & token, accept invite, link trainer-client, assign optional plan
create or replace function public.accept_client_invitation(p_raw_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_token_hash text;
  v_inv public.client_invitations%rowtype;
  v_plan_version_id uuid;
  v_assignment_id uuid;
  v_trainer_name text;
begin
  if v_user_id is null then
    raise exception 'Authentication required to accept invitation' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = v_user_id;
  if not found then
    raise exception 'User profile not found' using errcode = 'P0002';
  end if;

  if v_profile.role <> 'client' then
    raise exception 'Only client accounts can accept a client invitation' using errcode = '42501';
  end if;

  v_token_hash := encode(extensions.digest(trim(p_raw_token)::bytea, 'sha256'), 'hex');

  select * into v_inv
  from public.client_invitations
  where token_hash = v_token_hash
  for update;

  if not found then
    raise exception 'Invalid invitation link' using errcode = 'P0002';
  end if;

  if v_inv.trainer_id = v_user_id then
    raise exception 'You cannot accept your own invitation' using errcode = '42501';
  end if;

  if v_inv.status = 'accepted' then
    raise exception 'This invitation has already been accepted' using errcode = 'P0001';
  end if;

  if v_inv.status = 'revoked' then
    raise exception 'This invitation has been revoked by the trainer' using errcode = 'P0001';
  end if;

  if v_inv.expires_at < now() then
    update public.client_invitations set status = 'expired' where id = v_inv.id;
    raise exception 'This invitation has expired' using errcode = 'P0001';
  end if;

  if lower(trim(v_profile.email)) <> lower(trim(v_inv.invitee_email)) then
    raise exception 'Please sign in with the invited email address (%)', v_inv.invitee_email using errcode = '42501';
  end if;

  -- 1. Mark single-use invitation accepted
  update public.client_invitations
  set status = 'accepted',
      accepted_at = now(),
      accepted_by = v_user_id
  where id = v_inv.id;

  -- 2. Link client and trainer (re-activate if previously paused/ended)
  insert into public.trainer_clients (trainer_id, client_id, status, started_at, ended_at)
  values (v_inv.trainer_id, v_user_id, 'active', now(), null)
  on conflict (trainer_id, client_id) do update
    set status = 'active', ended_at = null, updated_at = now();

  -- 3. Assign optional initial workout plan using its current immutable version
  if v_inv.initial_plan_id is not null then
    select current_version_id into v_plan_version_id
    from public.workout_plans
    where id = v_inv.initial_plan_id and trainer_id = v_inv.trainer_id;

    if v_plan_version_id is not null then
      insert into public.plan_assignments (
        plan_id, plan_version_id, trainer_id, client_id, start_date, status
      )
      values (
        v_inv.initial_plan_id, v_plan_version_id, v_inv.trainer_id, v_user_id, current_date, 'active'
      )
      returning id into v_assignment_id;
    end if;
  end if;

  select full_name into v_trainer_name from public.profiles where id = v_inv.trainer_id;

  -- 4. Notify trainer and client
  perform public.notify_user(
    v_inv.trainer_id,
    'invitation_accepted',
    v_profile.full_name || ' accepted your invitation',
    v_profile.full_name || ' is now linked to your active client roster.',
    '/trainer/clients/' || v_user_id::text,
    jsonb_build_object('client_id', v_user_id, 'invitation_id', v_inv.id),
    'inv-accept:' || v_inv.id::text,
    'invitation_accepted',
    v_profile.full_name || ' joined your SpotMe roster'
  );

  perform public.notify_user(
    v_user_id,
    'invitation_accepted',
    'Welcome to SpotMe!',
    'You are now connected with ' || coalesce(v_trainer_name, 'your trainer') || '.',
    '/client',
    jsonb_build_object('trainer_id', v_inv.trainer_id, 'assignment_id', v_assignment_id),
    'inv-welcome:' || v_inv.id::text,
    null,
    null
  );

  return jsonb_build_object(
    'trainer_id', v_inv.trainer_id,
    'client_id', v_user_id,
    'assignment_id', v_assignment_id
  );
end;
$$;

grant execute on function public.accept_client_invitation(text) to authenticated;

-- ============================================================================
-- 2. PLAN ASSIGNMENT & VERSIONING RPC
-- ============================================================================
create or replace function public.assign_workout_plan(
  p_plan_id uuid,
  p_client_id uuid,
  p_start_date date default current_date,
  p_notes text default '',
  p_day_overrides jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trainer_id uuid := (select auth.uid());
  v_plan public.workout_plans%rowtype;
  v_assignment_id uuid;
begin
  if v_trainer_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.trainer_clients tc
    where tc.trainer_id = v_trainer_id
      and tc.client_id = p_client_id
      and tc.status = 'active'
  ) then
    raise exception 'Client is not actively linked to you' using errcode = '42501';
  end if;

  select * into v_plan
  from public.workout_plans
  where id = p_plan_id and trainer_id = v_trainer_id;

  if not found or v_plan.current_version_id is null then
    raise exception 'Workout plan must exist and have at least one saved version' using errcode = 'P0002';
  end if;

  insert into public.plan_assignments (
    plan_id, plan_version_id, trainer_id, client_id, start_date, end_date, status, day_overrides, notes
  )
  values (
    p_plan_id,
    v_plan.current_version_id,
    v_trainer_id,
    p_client_id,
    coalesce(p_start_date, current_date),
    coalesce(p_start_date, current_date) + (v_plan.duration_weeks * 7),
    'active',
    coalesce(p_day_overrides, '{}'::jsonb),
    coalesce(p_notes, '')
  )
  returning id into v_assignment_id;

  perform public.notify_user(
    p_client_id,
    'plan_assigned',
    'New workout plan assigned: ' || v_plan.name,
    'Your trainer assigned ' || v_plan.name || ' starting ' || to_char(coalesce(p_start_date, current_date), 'Mon DD, YYYY') || '.',
    '/client/workouts',
    jsonb_build_object('plan_id', p_plan_id, 'assignment_id', v_assignment_id),
    null,
    'plan_assigned',
    'New workout plan: ' || v_plan.name
  );

  return v_assignment_id;
end;
$$;

grant execute on function public.assign_workout_plan(uuid, uuid, date, text, jsonb) to authenticated;

-- ============================================================================
-- 3. WORKOUT SESSION SNAPSHOT START & COMPLETION WITH PR DETECTION
-- ============================================================================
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
  v_client_id uuid := (select auth.uid());
  v_existing_id uuid;
  v_assign public.plan_assignments%rowtype;
  v_plan_name text;
  v_day public.plan_days%rowtype;
  v_session_id uuid;
  v_ex record;
  v_we_id uuid;
  v_set_num int;
  v_snapshot jsonb;
  v_rep_label text;
begin
  if v_client_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- Idempotently resume an existing in-progress session for the same assignment/day/date
  select id into v_existing_id
  from public.workout_sessions
  where client_id = v_client_id
    and plan_assignment_id = p_plan_assignment_id
    and plan_day_id = p_plan_day_id
    and scheduled_date = coalesce(p_scheduled_date, current_date)
    and status = 'in_progress'
  limit 1;

  if v_existing_id is not null then
    return v_existing_id;
  end if;

  select * into v_assign
  from public.plan_assignments
  where id = p_plan_assignment_id and client_id = v_client_id;

  if not found then
    raise exception 'Assigned workout plan not found' using errcode = '42501';
  end if;

  select name into v_plan_name from public.workout_plans where id = v_assign.plan_id;

  select * into v_day
  from public.plan_days
  where id = p_plan_day_id and plan_version_id = v_assign.plan_version_id;

  if not found then
    raise exception 'Workout day not found in assigned plan version' using errcode = 'P0002';
  end if;

  -- Build immutable JSON prescription snapshot
  select jsonb_build_object(
    'plan_id', v_assign.plan_id,
    'plan_name', v_plan_name,
    'plan_version_id', v_assign.plan_version_id,
    'day_id', v_day.id,
    'day_name', v_day.name,
    'day_notes', v_day.notes,
    'week_number', v_day.week_number,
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
    title, scheduled_date, status, prescription_snapshot, started_at
  )
  values (
    v_client_id, v_assign.trainer_id, v_assign.id, v_assign.plan_version_id, v_day.id,
    v_day.name, coalesce(p_scheduled_date, current_date), 'in_progress', v_snapshot, now()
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

  return v_session_id;
end;
$$;

grant execute on function public.start_workout_session(uuid, uuid, date) to authenticated;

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
  v_client_id uuid := (select auth.uid());
  v_session public.workout_sessions%rowtype;
  v_client_name text;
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
  if v_client_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_session
  from public.workout_sessions
  where id = p_session_id and client_id = v_client_id
  for update;

  if not found then
    raise exception 'Workout session not found' using errcode = 'P0002';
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

  -- Detect weight PRs per exercise compared to prior completed sessions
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
      where prev_sess.client_id = v_client_id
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
      where prev_sess.client_id = v_client_id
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

  if v_session.trainer_id is not null then
    select full_name into v_client_name from public.profiles where id = v_client_id;
    perform public.notify_user(
      v_session.trainer_id,
      'workout_completed',
      v_client_name || ' completed ' || v_session.title,
      v_working_sets::text || ' working sets logged' ||
        case when v_pr_count > 0 then ' • ' || v_pr_count::text || ' new PR' || case when v_pr_count > 1 then 's' else '' end else '' end || '.',
      '/trainer/clients/' || v_client_id::text || '?session=' || p_session_id::text,
      jsonb_build_object('session_id', p_session_id, 'client_id', v_client_id, 'pr_count', v_pr_count),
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

grant execute on function public.complete_workout_session(uuid, text) to authenticated;

-- ============================================================================
-- 4. SCHEDULING: AVAILABILITY CHECK + ATOMIC CONFLICT-SAFE BOOKING
-- ============================================================================
create or replace function public.assert_trainer_available(
  p_trainer_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_local_start timestamp;
  v_local_end timestamp;
  v_local_date date;
  v_dow int;
  v_has_exception boolean := false;
  v_exc_ok boolean := false;
begin
  select timezone into v_tz from public.profiles where id = p_trainer_id;
  v_tz := coalesce(nullif(v_tz, ''), 'America/New_York');

  v_local_start := p_starts_at at time zone v_tz;
  v_local_end := p_ends_at at time zone v_tz;
  v_local_date := v_local_start::date;
  v_dow := extract(dow from v_local_start)::int;

  if v_local_end::date <> v_local_date then
    raise exception 'Appointments must start and end on the same local day' using errcode = '22023';
  end if;

  -- Check date-specific exceptions first
  select exists (
    select 1 from public.availability_exceptions
    where trainer_id = p_trainer_id and exception_date = v_local_date
  ) into v_has_exception;

  if v_has_exception then
    select exists (
      select 1 from public.availability_exceptions
      where trainer_id = p_trainer_id
        and exception_date = v_local_date
        and is_unavailable = false
        and start_time <= v_local_start::time
        and end_time >= v_local_end::time
    ) into v_exc_ok;

    if not v_exc_ok then
      raise exception 'Trainer is unavailable during the selected time on %', v_local_date using errcode = 'P0001';
    end if;
    return;
  end if;

  -- Otherwise enforce recurring weekly availability windows
  if not exists (
    select 1 from public.trainer_availability
    where trainer_id = p_trainer_id
      and day_of_week = v_dow
      and is_active = true
      and start_time <= v_local_start::time
      and end_time >= v_local_end::time
  ) then
    raise exception 'Selected slot is outside the trainer''s available hours' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.assert_trainer_available(uuid, timestamptz, timestamptz) from public, anon, authenticated;

create or replace function public.book_appointment(
  p_trainer_id uuid,
  p_client_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_title text default 'Training Session',
  p_location text default '',
  p_meeting_url text default '',
  p_shared_notes text default '',
  p_recurrence_rule text default null,
  p_recurrence_count int default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_trainer boolean;
  v_settings public.trainer_booking_settings%rowtype;
  v_tz text;
  v_group_id uuid;
  v_step interval;
  v_i int;
  v_s timestamptz;
  v_e timestamptz;
  v_duration interval := p_ends_at - p_starts_at;
  v_created_ids uuid[] := '{}';
  v_appt_id uuid;
  v_other_user uuid;
  v_caller_name text;
  v_recent_bookings int;
begin
  if v_caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if v_caller <> p_trainer_id and v_caller <> p_client_id then
    raise exception 'Not authorized to book for these users' using errcode = '42501';
  end if;

  v_is_trainer := (v_caller = p_trainer_id);

  if not exists (
    select 1 from public.trainer_clients tc
    where tc.trainer_id = p_trainer_id
      and tc.client_id = p_client_id
      and tc.status = 'active'
  ) then
    raise exception 'Active trainer-client relationship required to book appointments' using errcode = '42501';
  end if;

  if p_ends_at <= p_starts_at then
    raise exception 'Appointment end time must be after start time' using errcode = '22023';
  end if;

  -- Rate limit client booking spam (max 15 bookings per hour)
  if not v_is_trainer then
    select count(*) into v_recent_bookings
    from public.appointments
    where client_id = p_client_id and created_at > now() - interval '1 hour';
    if v_recent_bookings >= 15 then
      raise exception 'Too many booking requests. Please wait a moment.' using errcode = 'P0001';
    end if;
  end if;

  select * into v_settings from public.trainer_booking_settings where trainer_id = p_trainer_id;
  select timezone into v_tz from public.profiles where id = p_trainer_id;
  v_tz := coalesce(nullif(v_tz, ''), 'America/New_York');

  -- Client self-booking enforces min notice, max advance, and availability windows
  if not v_is_trainer then
    if p_starts_at < now() + make_interval(hours => coalesce(v_settings.min_notice_hours, 12)) then
      raise exception 'Appointments must be booked at least % hours in advance', coalesce(v_settings.min_notice_hours, 12) using errcode = 'P0001';
    end if;
    if p_starts_at > now() + make_interval(days => coalesce(v_settings.max_advance_days, 30)) then
      raise exception 'Appointments cannot be booked more than % days in advance', coalesce(v_settings.max_advance_days, 30) using errcode = 'P0001';
    end if;
  end if;

  if p_recurrence_rule is not null and p_recurrence_count > 1 then
    v_group_id := gen_random_uuid();
    v_step := case when p_recurrence_rule = 'BIWEEKLY' then interval '14 days' else interval '7 days' end;
  else
    p_recurrence_count := 1;
    p_recurrence_rule := null;
  end if;

  p_recurrence_count := least(greatest(p_recurrence_count, 1), 12);

  for v_i in 0..(p_recurrence_count - 1) loop
    -- Preserve local wall-clock time across DST boundaries for recurring series
    if v_i = 0 then
      v_s := p_starts_at;
      v_e := p_ends_at;
    else
      v_s := (((p_starts_at at time zone v_tz) + (v_step * v_i)) at time zone v_tz);
      v_e := v_s + v_duration;
    end if;

    if not v_is_trainer then
      perform public.assert_trainer_available(p_trainer_id, v_s, v_e);
    end if;

    -- Exclusion constraint atomically prevents concurrent double-booking
    begin
      insert into public.appointments (
        trainer_id, client_id, title, starts_at, ends_at, status,
        recurrence_rule, recurrence_group_id, location, meeting_url, shared_notes
      )
      values (
        p_trainer_id, p_client_id, coalesce(nullif(trim(p_title), ''), 'Training Session'),
        v_s, v_e, 'scheduled',
        p_recurrence_rule, v_group_id,
        coalesce(nullif(p_location, ''), coalesce(v_settings.default_location, '')),
        coalesce(nullif(p_meeting_url, ''), coalesce(v_settings.default_meeting_url, '')),
        coalesce(p_shared_notes, '')
      )
      returning id into v_appt_id;
    exception
      when exclusion_violation then
        raise exception 'APPOINTMENT_OVERLAP: This time slot conflicts with an existing appointment' using errcode = '23P01';
    end;

    v_created_ids := array_append(v_created_ids, v_appt_id);
  end loop;

  select full_name into v_caller_name from public.profiles where id = v_caller;
  v_other_user := case when v_is_trainer then p_client_id else p_trainer_id end;

  perform public.notify_user(
    v_other_user,
    'appointment_booked',
    'New session booked by ' || v_caller_name,
    coalesce(nullif(trim(p_title), ''), 'Training Session') ||
      case when p_recurrence_count > 1 then ' (' || p_recurrence_count::text || ' recurring sessions)' else '' end,
    case when v_is_trainer then '/client/calendar' else '/trainer/calendar' end,
    jsonb_build_object('appointment_ids', v_created_ids, 'starts_at', p_starts_at),
    null,
    'appointment_booked',
    'Session confirmed with ' || v_caller_name
  );

  return jsonb_build_object(
    'appointment_ids', v_created_ids,
    'recurrence_group_id', v_group_id
  );
end;
$$;

grant execute on function public.book_appointment(uuid, uuid, timestamptz, timestamptz, text, text, text, text, text, int) to authenticated;

create or replace function public.reschedule_appointment(
  p_appointment_id uuid,
  p_new_starts_at timestamptz,
  p_new_ends_at timestamptz
)
returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_appt public.appointments%rowtype;
  v_is_trainer boolean;
  v_caller_name text;
  v_other_user uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'Appointment not found' using errcode = 'P0002';
  end if;

  if v_caller <> v_appt.trainer_id and v_caller <> v_appt.client_id then
    raise exception 'Not authorized to reschedule this appointment' using errcode = '42501';
  end if;

  if v_appt.status <> 'scheduled' then
    raise exception 'Only scheduled appointments can be rescheduled' using errcode = 'P0001';
  end if;

  if p_new_ends_at <= p_new_starts_at then
    raise exception 'End time must be after start time' using errcode = '22023';
  end if;

  v_is_trainer := (v_caller = v_appt.trainer_id);
  if not v_is_trainer then
    perform public.assert_trainer_available(v_appt.trainer_id, p_new_starts_at, p_new_ends_at);
  end if;

  begin
    update public.appointments
    set starts_at = p_new_starts_at,
        ends_at = p_new_ends_at,
        reminder_24h_sent_at = null,
        reminder_1h_sent_at = null
    where id = p_appointment_id
    returning * into v_appt;
  exception
    when exclusion_violation then
      raise exception 'APPOINTMENT_OVERLAP: Requested time conflicts with an existing appointment' using errcode = '23P01';
  end;

  select full_name into v_caller_name from public.profiles where id = v_caller;
  v_other_user := case when v_is_trainer then v_appt.client_id else v_appt.trainer_id end;

  perform public.notify_user(
    v_other_user,
    'appointment_rescheduled',
    v_caller_name || ' rescheduled your session',
    v_appt.title || ' was moved to a new time.',
    case when v_is_trainer then '/client/calendar' else '/trainer/calendar' end,
    jsonb_build_object('appointment_id', v_appt.id, 'starts_at', p_new_starts_at),
    null,
    'appointment_rescheduled',
    'Session rescheduled: ' || v_appt.title
  );

  return v_appt;
end;
$$;

grant execute on function public.reschedule_appointment(uuid, timestamptz, timestamptz) to authenticated;

create or replace function public.cancel_appointment(
  p_appointment_id uuid,
  p_reason text default ''
)
returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_appt public.appointments%rowtype;
  v_settings public.trainer_booking_settings%rowtype;
  v_is_trainer boolean;
  v_caller_name text;
  v_other_user uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'Appointment not found' using errcode = 'P0002';
  end if;

  if v_caller <> v_appt.trainer_id and v_caller <> v_appt.client_id then
    raise exception 'Not authorized to cancel this appointment' using errcode = '42501';
  end if;

  if v_appt.status <> 'scheduled' then
    raise exception 'Only scheduled appointments can be cancelled' using errcode = 'P0001';
  end if;

  v_is_trainer := (v_caller = v_appt.trainer_id);
  select * into v_settings from public.trainer_booking_settings where trainer_id = v_appt.trainer_id;

  if not v_is_trainer and v_appt.starts_at < now() + make_interval(hours => coalesce(v_settings.cancellation_window_hours, 12)) then
    raise exception 'Cancellations must be made at least % hours before the session', coalesce(v_settings.cancellation_window_hours, 12) using errcode = 'P0001';
  end if;

  update public.appointments
  set status = 'cancelled',
      cancelled_by = v_caller,
      cancellation_reason = nullif(trim(p_reason), '')
  where id = p_appointment_id
  returning * into v_appt;

  select full_name into v_caller_name from public.profiles where id = v_caller;
  v_other_user := case when v_is_trainer then v_appt.client_id else v_appt.trainer_id end;

  perform public.notify_user(
    v_other_user,
    'appointment_cancelled',
    v_caller_name || ' cancelled a session',
    v_appt.title || case when nullif(trim(p_reason), '') is not null then ' — ' || trim(p_reason) else '' end,
    case when v_is_trainer then '/client/calendar' else '/trainer/calendar' end,
    jsonb_build_object('appointment_id', v_appt.id),
    null,
    'appointment_cancelled',
    'Session cancelled: ' || v_appt.title
  );

  return v_appt;
end;
$$;

grant execute on function public.cancel_appointment(uuid, text) to authenticated;

-- Notify client when trainer leaves feedback on a completed workout
create or replace function public.handle_workout_feedback_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trainer_name text;
  v_session_title text;
begin
  select full_name into v_trainer_name from public.profiles where id = new.trainer_id;
  select title into v_session_title from public.workout_sessions where id = new.workout_session_id;

  perform public.notify_user(
    new.client_id,
    'workout_feedback',
    coalesce(v_trainer_name, 'Your trainer') || ' left workout feedback',
    left(new.comment, 140),
    '/client/workouts/history/' || new.workout_session_id::text,
    jsonb_build_object('workout_session_id', new.workout_session_id, 'feedback_id', new.id),
    'feedback:' || new.id::text,
    'workout_feedback',
    'Feedback on ' || coalesce(v_session_title, 'your workout')
  );
  return new;
end;
$$;

create trigger workout_feedback_notify_client
  after insert on public.workout_feedback
  for each row execute function public.handle_workout_feedback_insert();

-- Storage bucket for optional exercise demo media & user avatars
insert into storage.buckets (id, name, public)
values ('spotme-media', 'spotme-media', false)
on conflict (id) do nothing;

create policy "spotme_media_select_authenticated" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'spotme-media'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.trainer_clients tc
        where tc.status = 'active'
          and (
            (tc.trainer_id = (select auth.uid()) and tc.client_id::text = (storage.foldername(name))[1])
            or (tc.client_id = (select auth.uid()) and tc.trainer_id::text = (storage.foldername(name))[1])
          )
      )
    )
  );

create policy "spotme_media_insert_own_folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'spotme-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "spotme_media_update_own_folder" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'spotme-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'spotme-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "spotme_media_delete_own_folder" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'spotme-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
