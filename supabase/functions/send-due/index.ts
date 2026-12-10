// نظام حياتي — sends due reminders as Web Push notifications.
// Called every minute by pg_cron (only when something is due), with the cron token.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

interface Due { key: string; body: string; path: string | null; endpoint: string; p256dh: string; auth: string }

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: cfg, error: cfgError } = await sb.rpc("push_config");
  if (cfgError || !cfg?.vapid_private) return new Response("push is not configured", { status: 500 });
  if (req.headers.get("x-cron-token") !== cfg.cron_token) return new Response("forbidden", { status: 403 });

  webpush.setVapidDetails(cfg.vapid_subject, cfg.vapid_public, cfg.vapid_private);
  const { data, error } = await sb.rpc("claim_due_notifications");
  if (error) return new Response(error.message, { status: 500 });

  const due = (data ?? []) as Due[];
  const gone = new Set<string>();
  let sent = 0;
  await Promise.all(
    due.map(async (d) => {
      try {
        await webpush.sendNotification(
          { endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
          JSON.stringify({ title: "نظام حياتي", body: d.body, path: d.path ?? "/", tag: d.key }),
          { TTL: 900, urgency: "high" },
        );
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.add(d.endpoint);
        else console.error("push failed", status, (e as Error).message);
      }
    }),
  );
  if (gone.size) await sb.from("push_subscriptions").delete().in("endpoint", [...gone]);
  // keep the table small: forget reminders older than two days
  await sb.from("scheduled_notifications").delete().lt("fire_at", new Date(Date.now() - 2 * 86_400_000).toISOString());
  return Response.json({ due: due.length, sent, removedDevices: gone.size });
});
