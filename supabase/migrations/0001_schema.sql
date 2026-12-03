-- ===========================================================================
--  Aegis Vault — schema
--
--  Lives in its own `webvault` schema so it can share a Supabase project with
--  other applications. Nothing outside `webvault` is touched.
--
--  Zero-knowledge rules enforced here:
--    * no column ever holds a plaintext vault password, card number or note
--    * vault_items.encrypted_payload is AES-256-GCM ciphertext from the browser
--    * folders.name is ciphertext too
--    * vault_keys.wrapped_vault_key is the vault key encrypted with a key
--      derived from the user's master password — the server cannot unwrap it
--    * email_verification_challenges stores only a SHA-256 hash of the OTP
-- ===========================================================================

create extension if not exists "pgcrypto";

create schema if not exists webvault;

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
create or replace function webvault.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table if not exists webvault.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null,
  display_name text,
  avatar_url   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint profiles_email_format check (position('@' in email) > 1)
);

create unique index if not exists ux_profiles_email_lower on webvault.profiles (lower(email));

drop trigger if exists trg_profiles_updated_at on webvault.profiles;
create trigger trg_profiles_updated_at
  before update on webvault.profiles
  for each row execute function webvault.set_updated_at();

-- ---------------------------------------------------------------------------
-- vault_keys — wrapped vault key + KDF parameters
-- ---------------------------------------------------------------------------
create table if not exists webvault.vault_keys (
  user_id            uuid primary key references webvault.profiles (id) on delete cascade,
  kdf_params         jsonb not null,
  wrapped_vault_key  text not null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint vault_keys_kdf_has_salt check (kdf_params ? 'salt')
);

drop trigger if exists trg_vault_keys_updated_at on webvault.vault_keys;
create trigger trg_vault_keys_updated_at
  before update on webvault.vault_keys
  for each row execute function webvault.set_updated_at();

-- ---------------------------------------------------------------------------
-- folders — name is ciphertext
-- ---------------------------------------------------------------------------
create table if not exists webvault.folders (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references webvault.profiles (id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint folders_name_length check (char_length(name) between 1 and 4096)
);

create index if not exists ix_folders_user on webvault.folders (user_id, created_at);

drop trigger if exists trg_folders_updated_at on webvault.folders;
create trigger trg_folders_updated_at
  before update on webvault.folders
  for each row execute function webvault.set_updated_at();

-- ---------------------------------------------------------------------------
-- vault_items
-- ---------------------------------------------------------------------------
create table if not exists webvault.vault_items (
  id                 uuid primary key,
  user_id            uuid not null references webvault.profiles (id) on delete cascade,
  folder_id          uuid references webvault.folders (id) on delete set null,
  item_type          text not null default 'login'
                     check (item_type in ('login', 'note', 'card', 'identity')),
  encrypted_payload  text not null,
  encryption_version integer not null default 1 check (encryption_version >= 1),
  is_favorite        boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  constraint vault_items_payload_present check (char_length(encrypted_payload) > 20)
);

create index if not exists ix_vault_items_user_updated on webvault.vault_items (user_id, updated_at desc);
create index if not exists ix_vault_items_user_type    on webvault.vault_items (user_id, item_type) where deleted_at is null;
create index if not exists ix_vault_items_user_active  on webvault.vault_items (user_id) where deleted_at is null;
create index if not exists ix_vault_items_user_trash   on webvault.vault_items (user_id, deleted_at) where deleted_at is not null;
create index if not exists ix_vault_items_user_fav     on webvault.vault_items (user_id) where is_favorite and deleted_at is null;
create index if not exists ix_vault_items_folder       on webvault.vault_items (folder_id);

drop trigger if exists trg_vault_items_updated_at on webvault.vault_items;
create trigger trg_vault_items_updated_at
  before update on webvault.vault_items
  for each row execute function webvault.set_updated_at();

-- ---------------------------------------------------------------------------
-- user_preferences
-- ---------------------------------------------------------------------------
create table if not exists webvault.user_preferences (
  user_id                uuid primary key references webvault.profiles (id) on delete cascade,
  theme                  text not null default 'system' check (theme in ('light', 'dark', 'system')),
  auto_lock_timeout      integer not null default 15 check (auto_lock_timeout between 1 and 240),
  notification_preferences jsonb not null default '{}'::jsonb,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

drop trigger if exists trg_user_preferences_updated_at on webvault.user_preferences;
create trigger trg_user_preferences_updated_at
  before update on webvault.user_preferences
  for each row execute function webvault.set_updated_at();

-- ---------------------------------------------------------------------------
-- email_notification_preferences
-- ---------------------------------------------------------------------------
create table if not exists webvault.email_notification_preferences (
  user_id                uuid primary key references webvault.profiles (id) on delete cascade,
  login_alerts           boolean not null default true,
  password_change_alerts boolean not null default true,
  security_alerts        boolean not null default true,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

drop trigger if exists trg_email_notification_preferences_updated_at on webvault.email_notification_preferences;
create trigger trg_email_notification_preferences_updated_at
  before update on webvault.email_notification_preferences
  for each row execute function webvault.set_updated_at();

-- ---------------------------------------------------------------------------
-- security_events — append-only audit log, written by the server only
-- ---------------------------------------------------------------------------
create table if not exists webvault.security_events (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references webvault.profiles (id) on delete cascade,
  event_type     text not null,
  event_metadata jsonb not null default '{}'::jsonb,
  ip_address     text,
  user_agent     text,
  created_at     timestamptz not null default now()
);

create index if not exists ix_security_events_user on webvault.security_events (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- email_verification_challenges — OTP codes, hash only, server-side only
-- ---------------------------------------------------------------------------
create table if not exists webvault.email_verification_challenges (
  id           uuid primary key default gen_random_uuid(),
  email        text not null,
  code_hash    text not null,
  expires_at   timestamptz not null,
  attempts     integer not null default 0 check (attempts >= 0),
  consumed_at  timestamptz,
  ip_address   text,
  user_agent   text,
  created_at   timestamptz not null default now()
);

create index if not exists ix_otp_email_created on webvault.email_verification_challenges (email, created_at desc);
create index if not exists ix_otp_expires on webvault.email_verification_challenges (expires_at);

-- Only one live challenge per email address.
create unique index if not exists ux_otp_active_email
  on webvault.email_verification_challenges (email)
  where consumed_at is null;
