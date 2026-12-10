-- نظام حياتي — cloud sync and server push notifications.
-- Every row a user can reach is theirs only (RLS). Secrets live in Vault.

---------------------------------------------------------------- sync
-- One row per local database row: (table, id) → JSON, newest write wins.
create table if not exists public.records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tbl text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, tbl, id)
);
create index if not exists records_user_cursor on public.records (user_id, server_updated_at);
alter table public.records enable row level security;
create policy "records: own rows" on public.records
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Upsert a batch; a row is replaced only by a newer version (last writer wins).
create or replace function public.push_records(rows jsonb)
returns integer
language sql
security invoker
set search_path = ''
as $$
  with input as (
    select distinct on (r->>'tbl', r->>'id')
      r->>'tbl' as tbl, r->>'id' as id, r->'data' as data,
      (r->>'updated_at')::timestamptz as updated_at,
      coalesce((r->>'deleted')::boolean, false) as deleted
    from jsonb_array_elements(rows) as r
    order by r->>'tbl', r->>'id', (r->>'updated_at')::timestamptz desc
  ), up as (
    insert into public.records as rec (user_id, tbl, id, data, updated_at, deleted)
    select auth.uid(), tbl, id, data, updated_at, deleted from input
    on conflict (user_id, tbl, id) do update
      set data = excluded.data, updated_at = excluded.updated_at,
          deleted = excluded.deleted, server_updated_at = now()
      where rec.updated_at < excluded.updated_at
    returning 1
  )
  select count(*)::int from up;
$$;
revoke execute on function public.push_records(jsonb) from public, anon;
grant execute on function public.push_records(jsonb) to authenticated;

alter publication supabase_realtime add table public.records;

---------------------------------------------------------------- push
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy "push_subscriptions: own rows" on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- What the server will send, computed on the user's device from their reminders.
create table if not exists public.scheduled_notifications (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null,
  fire_at timestamptz not null,
  body text not null check (char_length(body) <= 300),
  path text,
  sent_at timestamptz,
  primary key (user_id, key)
);
create index if not exists scheduled_due on public.scheduled_notifications (fire_at) where sent_at is null;
alter table public.scheduled_notifications enable row level security;
create policy "scheduled_notifications: own rows" on public.scheduled_notifications
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Replace the user's upcoming (unsent) reminders with a fresh list.
create or replace function public.replace_schedule(items jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare n integer;
begin
  delete from public.scheduled_notifications
   where user_id = auth.uid() and sent_at is null and fire_at > now();
  insert into public.scheduled_notifications as s (user_id, key, fire_at, body, path)
  select distinct on (i->>'key') auth.uid(), i->>'key', (i->>'fire_at')::timestamptz, left(i->>'body', 300), i->>'path'
    from jsonb_array_elements(items) as i
   where (i->>'fire_at')::timestamptz > now()
  on conflict (user_id, key) do update
    set fire_at = excluded.fire_at, body = excluded.body, path = excluded.path
    where s.sent_at is null;
  get diagnostics n = row_count;
  return n;
end
$$;
revoke execute on function public.replace_schedule(jsonb) from public, anon;
grant execute on function public.replace_schedule(jsonb) to authenticated;

-- A test reminder, sent within a minute.
create or replace function public.queue_test_push(body text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.scheduled_notifications (user_id, key, fire_at, body, path)
  values (auth.uid(), 'test:' || extract(epoch from clock_timestamp())::text, now(), left(body, 300), '/settings')
$$;
revoke execute on function public.queue_test_push(text) from public, anon;
grant execute on function public.queue_test_push(text) to authenticated;

---------------------------------------------------------------- server side (service role only)
-- Marks due reminders as sent and returns them with the user's devices.
create or replace function public.claim_due_notifications()
returns table (key text, body text, path text, endpoint text, p256dh text, auth text)
language sql
security definer
set search_path = ''
as $$
  with due as (
    update public.scheduled_notifications s
       set sent_at = now()
     where s.sent_at is null and s.fire_at <= now() and s.fire_at > now() - interval '15 minutes'
    returning s.user_id, s.key, s.body, s.path
  )
  select d.key, d.body, d.path, p.endpoint, p.p256dh, p.auth
    from due d join public.push_subscriptions p on p.user_id = d.user_id
$$;
revoke execute on function public.claim_due_notifications() from public, anon, authenticated;
grant execute on function public.claim_due_notifications() to service_role;

-- VAPID keys and the cron token, read from Vault.
create or replace function public.push_config()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb)
    from vault.decrypted_secrets
   where name in ('vapid_public', 'vapid_private', 'vapid_subject', 'cron_token')
$$;
revoke execute on function public.push_config() from public, anon, authenticated;
grant execute on function public.push_config() to service_role;
