-- ===========================================================================
--  Aegis Vault — Row Level Security
--
--  Every table in the `webvault` schema is protected. The browser talks to
--  PostgREST with the anon key; RLS is the only thing that decides which rows
--  a request may touch, so a bug in the UI cannot leak another user's data.
--
--  auth.uid() comes from the Supabase Auth JWT and cannot be forged by a
--  client — the JWT is signed by Supabase.
-- ===========================================================================

alter table webvault.profiles                     enable row level security;
alter table webvault.vault_keys                   enable row level security;
alter table webvault.folders                      enable row level security;
alter table webvault.vault_items                  enable row level security;
alter table webvault.user_preferences             enable row level security;
alter table webvault.email_notification_preferences enable row level security;
alter table webvault.security_events              enable row level security;
alter table webvault.email_verification_challenges enable row level security;

-- Force policies for the table owner too (defence in depth).
alter table webvault.vault_items  force row level security;
alter table webvault.folders      force row level security;
alter table webvault.security_events force row level security;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
drop policy if exists profiles_select_own on webvault.profiles;
create policy profiles_select_own on webvault.profiles
  for select using (id = auth.uid());

drop policy if exists profiles_insert_own on webvault.profiles;
create policy profiles_insert_own on webvault.profiles
  for insert with check (id = auth.uid());

drop policy if exists profiles_update_own on webvault.profiles;
create policy profiles_update_own on webvault.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- vault_keys (wrapped key material — the server cannot unwrap it)
-- ---------------------------------------------------------------------------
drop policy if exists vault_keys_select_own on webvault.vault_keys;
create policy vault_keys_select_own on webvault.vault_keys
  for select using (user_id = auth.uid());

drop policy if exists vault_keys_insert_own on webvault.vault_keys;
create policy vault_keys_insert_own on webvault.vault_keys
  for insert with check (user_id = auth.uid());

drop policy if exists vault_keys_update_own on webvault.vault_keys;
create policy vault_keys_update_own on webvault.vault_keys
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- folders
-- ---------------------------------------------------------------------------
drop policy if exists folders_select_own on webvault.folders;
create policy folders_select_own on webvault.folders
  for select using (user_id = auth.uid());

drop policy if exists folders_insert_own on webvault.folders;
create policy folders_insert_own on webvault.folders
  for insert with check (user_id = auth.uid());

drop policy if exists folders_update_own on webvault.folders;
create policy folders_update_own on webvault.folders
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists folders_delete_own on webvault.folders;
create policy folders_delete_own on webvault.folders
  for delete using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- vault_items
-- ---------------------------------------------------------------------------
drop policy if exists vault_items_select_own on webvault.vault_items;
create policy vault_items_select_own on webvault.vault_items
  for select using (user_id = auth.uid());

drop policy if exists vault_items_insert_own on webvault.vault_items;
create policy vault_items_insert_own on webvault.vault_items
  for insert with check (user_id = auth.uid());

-- WITH CHECK stops a user from handing a row to somebody else by rewriting user_id.
drop policy if exists vault_items_update_own on webvault.vault_items;
create policy vault_items_update_own on webvault.vault_items
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists vault_items_delete_own on webvault.vault_items;
create policy vault_items_delete_own on webvault.vault_items
  for delete using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- user_preferences
-- ---------------------------------------------------------------------------
drop policy if exists user_preferences_select_own on webvault.user_preferences;
create policy user_preferences_select_own on webvault.user_preferences
  for select using (user_id = auth.uid());

drop policy if exists user_preferences_insert_own on webvault.user_preferences;
create policy user_preferences_insert_own on webvault.user_preferences
  for insert with check (user_id = auth.uid());

drop policy if exists user_preferences_update_own on webvault.user_preferences;
create policy user_preferences_update_own on webvault.user_preferences
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- email_notification_preferences
-- ---------------------------------------------------------------------------
drop policy if exists email_notification_preferences_select_own on webvault.email_notification_preferences;
create policy email_notification_preferences_select_own on webvault.email_notification_preferences
  for select using (user_id = auth.uid());

drop policy if exists email_notification_preferences_insert_own on webvault.email_notification_preferences;
create policy email_notification_preferences_insert_own on webvault.email_notification_preferences
  for insert with check (user_id = auth.uid());

drop policy if exists email_notification_preferences_update_own on webvault.email_notification_preferences;
create policy email_notification_preferences_update_own on webvault.email_notification_preferences
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- security_events — read-only for the user, written by the service role only.
-- No INSERT/UPDATE/DELETE policy means clients cannot forge audit entries.
-- ---------------------------------------------------------------------------
drop policy if exists security_events_select_own on webvault.security_events;
create policy security_events_select_own on webvault.security_events
  for select using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- email_verification_challenges — no policies at all.
-- Only the service role (which bypasses RLS) can touch OTP records, so codes
-- are never readable through the public API even with a valid session.
-- ---------------------------------------------------------------------------
drop policy if exists email_verification_challenges_none on webvault.email_verification_challenges;

-- ===========================================================================
--  Privileges
-- ===========================================================================
grant usage on schema webvault to authenticated;
grant select, insert, update, delete on all tables in schema webvault to authenticated;

-- The anon role gets nothing: every table requires an authenticated session.
revoke all on schema webvault from anon;
revoke all on all tables in schema webvault from anon;

grant usage on schema webvault to service_role;
grant all privileges on all tables in schema webvault to service_role;
grant usage, select on all sequences in schema webvault to service_role;

-- New tables created later inherit the same grants.
alter default privileges in schema webvault
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema webvault
  grant all on tables to service_role;

-- ===========================================================================
--  Expose the schema to PostgREST
--
--  Supabase only serves `public` by default. This adds `webvault` to the API
--  without removing anything. The dashboard (Project Settings → API →
--  Exposed schemas) shows the same setting if you prefer to manage it there.
-- ===========================================================================
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    execute 'alter role authenticator set pgrst.db_schemas = ''public, webvault''';
    raise notice 'pgrst.db_schemas updated to public, webvault';
  end if;
exception
  when insufficient_privilege then
    raise notice 'Could not alter authenticator role: add `webvault` under Project Settings -> API -> Exposed schemas';
end
$$;

notify pgrst, 'reload config';
