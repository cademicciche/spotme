import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/**
 * Scheduled job (invoke via pg_cron or scheduled webhook every 15 minutes)
 * Sends deduplicated 24h and 1h appointment reminders for both trainer and client,
 * then triggers email outbox delivery.
 */
Deno.serve(async (req: Request) => {
  const cronSecret = Deno.env.get("CRON_SECRET");
  if (cronSecret && req.headers.get("x-cron-secret") !== cronSecret) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: "Missing configuration" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey);
  const now = Date.now();
  const in24h = new Date(now + 24 * 60 * 60 * 1000).toISOString();
  const in1h = new Date(now + 60 * 60 * 1000).toISOString();
  const nowIso = new Date(now).toISOString();

  let queued = 0;

  // 24-hour reminders
  const { data: due24h } = await admin
    .from("appointments")
    .select("id, trainer_id, client_id, title, starts_at")
    .eq("status", "scheduled")
    .is("reminder_24h_sent_at", null)
    .gt("starts_at", nowIso)
    .lte("starts_at", in24h);

  for (const appt of due24h ?? []) {
    for (const [uid, link] of [
      [appt.client_id, "/client/calendar"],
      [appt.trainer_id, "/trainer/calendar"],
    ] as const) {
      await admin.rpc("notify_user", {
        p_user_id: uid,
        p_type: "appointment_reminder",
        p_title: `Upcoming session tomorrow: ${appt.title}`,
        p_body: `Your training session starts at ${new Date(appt.starts_at).toUTCString()}.`,
        p_link_url: link,
        p_metadata: { appointment_id: appt.id, window: "24h" },
        p_dedup_key: `rem24:${appt.id}:${uid}`,
        p_email_template: "appointment_reminder",
        p_email_subject: `Reminder: ${appt.title} in 24 hours`,
      });
      queued++;
    }
    await admin
      .from("appointments")
      .update({ reminder_24h_sent_at: nowIso })
      .eq("id", appt.id);
  }

  // 1-hour reminders
  const { data: due1h } = await admin
    .from("appointments")
    .select("id, trainer_id, client_id, title, starts_at")
    .eq("status", "scheduled")
    .is("reminder_1h_sent_at", null)
    .gt("starts_at", nowIso)
    .lte("starts_at", in1h);

  for (const appt of due1h ?? []) {
    for (const [uid, link] of [
      [appt.client_id, "/client/calendar"],
      [appt.trainer_id, "/trainer/calendar"],
    ] as const) {
      await admin.rpc("notify_user", {
        p_user_id: uid,
        p_type: "appointment_reminder",
        p_title: `Starting soon: ${appt.title}`,
        p_body: "Your SpotMe session starts in less than 1 hour.",
        p_link_url: link,
        p_metadata: { appointment_id: appt.id, window: "1h" },
        p_dedup_key: `rem1:${appt.id}:${uid}`,
        p_email_template: "appointment_reminder",
        p_email_subject: `Starting soon: ${appt.title}`,
      });
      queued++;
    }
    await admin
      .from("appointments")
      .update({ reminder_1h_sent_at: nowIso })
      .eq("id", appt.id);
  }

  return new Response(
    JSON.stringify({ ok: true, reminders_queued: queued }),
    { headers: { "Content-Type": "application/json" } }
  );
});
