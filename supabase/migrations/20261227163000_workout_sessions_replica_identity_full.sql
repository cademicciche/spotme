-- Ensure FULL replica identity on workout_sessions so Supabase Realtime
-- filters on non-PK columns (such as client_id=eq.<uuid>) deliver all change events reliably.
alter table public.workout_sessions replica identity full;
