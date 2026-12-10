-- نظام حياتي — the assistant's Claude API key, kept in the user's account (ADR-0006).
-- One Vault secret per user, named ai_key:<user id>. Only the `ai` Edge Function
-- (service role) reads or writes it; the app never gets the key back, only its
-- last four characters.

create or replace function public.ai_key_get(uid uuid)
returns text
language sql
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'ai_key:' || uid::text limit 1
$$;
revoke execute on function public.ai_key_get(uuid) from public, anon, authenticated;
grant execute on function public.ai_key_get(uuid) to service_role;

-- key null or empty → remove
create or replace function public.ai_key_set(uid uuid, key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
  secret_name text := 'ai_key:' || uid::text;
begin
  select id into sid from vault.secrets where name = secret_name;
  if coalesce(key, '') = '' then
    if sid is not null then delete from vault.secrets where id = sid; end if;
  elsif sid is null then
    perform vault.create_secret(key, secret_name, 'Claude API key for the Life OS assistant');
  else
    perform vault.update_secret(sid, key);
  end if;
end
$$;
revoke execute on function public.ai_key_set(uuid, text) from public, anon, authenticated;
grant execute on function public.ai_key_set(uuid, text) to service_role;
