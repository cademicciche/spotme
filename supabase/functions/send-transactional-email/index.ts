import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

interface OutboxRow {
  id: string;
  recipient_email: string;
  template: string;
  subject: string;
  payload: Record<string, unknown>;
  attempts: number;
}

function renderEmailHtml(row: OutboxRow, appUrl: string): string {
  const title = String(row.payload.title ?? row.subject);
  const body = String(row.payload.body ?? "");
  const invitePath = row.payload.invite_path
    ? String(row.payload.invite_path)
    : null;
  const linkUrl = row.payload.link_url
    ? String(row.payload.link_url)
    : invitePath;
  const ctaHref = linkUrl
    ? linkUrl.startsWith("http")
      ? linkUrl
      : `${appUrl.replace(/\/$/, "")}${linkUrl}`
    : appUrl;
  const ctaLabel =
    row.template === "client_invitation"
      ? "Accept Invitation"
      : "Open in SpotMe";

  const wordmarkUrl = `${appUrl.replace(/\/$/, "")}/branding/splash-wordmark.webp`;

  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#F7F8FA;font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;color:#0F172B;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:16px;border:1px solid #E5E7EB;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px 16px;border-bottom:1px solid #F1F5F9;background:#FFFFFF;">
          <img src="${wordmarkUrl}" alt="SpotMe" height="28" style="display:block;height:28px;width:auto;" />
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0F172B;">${escapeHtml(title)}</h1>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#475569;">${escapeHtml(
            body ||
              (row.template === "client_invitation"
                ? `${String(row.payload.trainer_name ?? "Your trainer")} invited you to join SpotMe for personalized workouts, progress tracking, and session scheduling.`
                : "You have a new update in SpotMe.")
          )}</p>
          <a href="${ctaHref}" style="display:inline-block;background:#E7480E;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px;">${ctaLabel}</a>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 28px;background:#F8FAFC;font-size:12px;color:#64748B;">
          Sent by SpotMe Fitness Coaching. You can manage email preferences inside your SpotMe settings.
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const emailFrom = Deno.env.get("EMAIL_FROM") ?? "SpotMe <noreply@spotme.app>";
    const appUrl = Deno.env.get("APP_PUBLIC_URL") ?? "http://localhost:5173";

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: "Missing Supabase service configuration" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: pendingRows, error: fetchError } = await admin
      .from("email_outbox")
      .select("id, recipient_email, template, subject, payload, attempts")
      .in("status", ["pending", "failed"])
      .lt("attempts", 5)
      .lte("next_retry_at", new Date().toISOString())
      .order("created_at", { ascending: true })
      .limit(25);

    if (fetchError) throw fetchError;

    const results: Array<{ id: string; status: string; provider?: string }> = [];

    for (const row of (pendingRows ?? []) as OutboxRow[]) {
      const html = renderEmailHtml(row, appUrl);
      try {
        if (resendApiKey) {
          const resp = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${resendApiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: emailFrom,
              to: [row.recipient_email],
              subject: row.subject,
              html,
            }),
          });
          if (!resp.ok) {
            const errText = await resp.text();
            throw new Error(`Resend HTTP ${resp.status}: ${errText}`);
          }
        } else {
          // Local / preview development fallback when no RESEND_API_KEY is configured
          console.log(`[SpotMe Email Preview] to=${row.recipient_email} subject="${row.subject}"`);
        }

        await admin
          .from("email_outbox")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
            attempts: row.attempts + 1,
            last_error: null,
          })
          .eq("id", row.id);

        results.push({
          id: row.id,
          status: "sent",
          provider: resendApiKey ? "resend" : "dev-console",
        });
      } catch (err) {
        const nextAttempts = row.attempts + 1;
        const backoffMinutes = Math.pow(2, nextAttempts) * 2;
        const nextRetry = new Date(Date.now() + backoffMinutes * 60_000).toISOString();

        await admin
          .from("email_outbox")
          .update({
            status: "failed",
            attempts: nextAttempts,
            last_error: err instanceof Error ? err.message : String(err),
            next_retry_at: nextRetry,
          })
          .eq("id", row.id);

        results.push({ id: row.id, status: "failed" });
      }
    }

    return new Response(
      JSON.stringify({ processed: results.length, results }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
