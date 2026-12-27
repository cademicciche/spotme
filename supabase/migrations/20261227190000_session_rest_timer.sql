-- Persist active rest timer end timestamp on workout_sessions so live trainer-led
-- sessions sync the countdown clock to clients across Realtime and page reloads.
-- Existing RLS policies on workout_sessions already restrict updates on trainer_led
-- sessions to the active trainer while allowing the client read-only SELECT access.

alter table public.workout_sessions
  add column if not exists rest_timer_ends_at timestamptz;
