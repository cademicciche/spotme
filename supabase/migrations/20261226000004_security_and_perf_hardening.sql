-- Harden SECURITY DEFINER execute grants, add missing FK index, and remove overlapping permissive SELECT policies

-- 1. Revoke default PUBLIC / anon execute on all authenticated-only RPCs & trigger functions
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_workout_feedback_insert() from public, anon, authenticated;

revoke execute on function public.create_client_invitation(text, text, uuid, int) from public, anon;
grant execute on function public.create_client_invitation(text, text, uuid, int) to authenticated;

revoke execute on function public.resend_client_invitation(uuid, int) from public, anon;
grant execute on function public.resend_client_invitation(uuid, int) to authenticated;

revoke execute on function public.revoke_client_invitation(uuid) from public, anon;
grant execute on function public.revoke_client_invitation(uuid) to authenticated;

revoke execute on function public.accept_client_invitation(text) from public, anon;
grant execute on function public.accept_client_invitation(text) to authenticated;

revoke execute on function public.assign_workout_plan(uuid, uuid, date, text, jsonb) from public, anon;
grant execute on function public.assign_workout_plan(uuid, uuid, date, text, jsonb) to authenticated;

revoke execute on function public.start_workout_session(uuid, uuid, date) from public, anon;
grant execute on function public.start_workout_session(uuid, uuid, date) to authenticated;

revoke execute on function public.complete_workout_session(uuid, text) from public, anon;
grant execute on function public.complete_workout_session(uuid, text) to authenticated;

revoke execute on function public.book_appointment(uuid, uuid, timestamptz, timestamptz, text, text, text, text, text, int) from public, anon;
grant execute on function public.book_appointment(uuid, uuid, timestamptz, timestamptz, text, text, text, text, text, int) to authenticated;

revoke execute on function public.reschedule_appointment(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.reschedule_appointment(uuid, timestamptz, timestamptz) to authenticated;

revoke execute on function public.cancel_appointment(uuid, text) from public, anon;
grant execute on function public.cancel_appointment(uuid, text) to authenticated;

-- 2. Cover trainer_notes.client_id FK
create index if not exists trainer_notes_client_id_idx on public.trainer_notes (client_id);

-- 3. Replace FOR ALL policies on availability tables with INSERT/UPDATE/DELETE so SELECT has a single permissive policy
drop policy if exists "trainer_availability_manage_trainer" on public.trainer_availability;
create policy "trainer_availability_insert_trainer" on public.trainer_availability
  for insert to authenticated
  with check (trainer_id = (select auth.uid()));
create policy "trainer_availability_update_trainer" on public.trainer_availability
  for update to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));
create policy "trainer_availability_delete_trainer" on public.trainer_availability
  for delete to authenticated
  using (trainer_id = (select auth.uid()));

drop policy if exists "availability_exceptions_manage_trainer" on public.availability_exceptions;
create policy "availability_exceptions_insert_trainer" on public.availability_exceptions
  for insert to authenticated
  with check (trainer_id = (select auth.uid()));
create policy "availability_exceptions_update_trainer" on public.availability_exceptions
  for update to authenticated
  using (trainer_id = (select auth.uid()))
  with check (trainer_id = (select auth.uid()));
create policy "availability_exceptions_delete_trainer" on public.availability_exceptions
  for delete to authenticated
  using (trainer_id = (select auth.uid()));
