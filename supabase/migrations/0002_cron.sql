-- Every minute: if a reminder is due, ask the send-due function to deliver it.
-- Needs Vault secrets 'send_due_url' and 'cron_token' (set when the project is created).
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'life-os-send-due',
  '* * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'send_due_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_token')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  )
  where exists (
    select 1 from public.scheduled_notifications
     where sent_at is null and fire_at <= now() and fire_at > now() - interval '15 minutes'
  );
  $job$
);
