-- ===========================================================================
--  Aegis Vault — schema for a SHARED managed PostgreSQL / Supabase database
--
--  Everything lives in its own `aegis` schema. Nothing in `public` is read,
--  altered or dropped, so this is safe to run on a project that already hosts
--  another application.
--
--  Run once: Supabase → SQL Editor → paste → Run
--  (or: psql "$SUPABASE_DB_URL" -f supabase/migrations/0001_init.sql)
--
--  Then set DATABASE_SCHEMA=aegis on the API.
-- ===========================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE SCHEMA IF NOT EXISTS aegis;

-- Everything below is created inside `aegis`.
SET search_path TO aegis;

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aegis.users (
    id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email                      VARCHAR(320) NOT NULL UNIQUE,
    -- argon2id hash of the client-derived auth hash; never the master password
    password_hash              TEXT         NOT NULL,
    authentication_provider_id VARCHAR(255),
    is_verified                BOOLEAN      NOT NULL DEFAULT FALSE,
    is_active                  BOOLEAN      NOT NULL DEFAULT TRUE,
    failed_login_attempts      INTEGER      NOT NULL DEFAULT 0,
    locked_until               TIMESTAMPTZ,
    last_login_at              TIMESTAMPTZ,
    created_at                 TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at                 TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email_lower ON aegis.users (lower(email));
CREATE INDEX IF NOT EXISTS ix_users_created_at ON aegis.users (created_at);

DROP TRIGGER IF EXISTS trg_users_updated_at ON aegis.users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON aegis.users
    FOR EACH ROW EXECUTE FUNCTION aegis.set_updated_at();

-- ---------------------------------------------------------------------------
-- security_settings (ciphertext only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aegis.security_settings (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                UUID NOT NULL UNIQUE REFERENCES aegis.users (id) ON DELETE CASCADE,
    encrypted_key_material TEXT NOT NULL,
    recovery_key_material  TEXT,
    kdf_configuration      JSONB NOT NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_security_settings_user ON aegis.security_settings (user_id);

DROP TRIGGER IF EXISTS trg_security_settings_updated_at ON aegis.security_settings;
CREATE TRIGGER trg_security_settings_updated_at
    BEFORE UPDATE ON aegis.security_settings
    FOR EACH ROW EXECUTE FUNCTION aegis.set_updated_at();

-- ---------------------------------------------------------------------------
-- folders (name is client-side ciphertext)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aegis.folders (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES aegis.users (id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_folders_user_created ON aegis.folders (user_id, created_at);

DROP TRIGGER IF EXISTS trg_folders_updated_at ON aegis.folders;
CREATE TRIGGER trg_folders_updated_at
    BEFORE UPDATE ON aegis.folders
    FOR EACH ROW EXECUTE FUNCTION aegis.set_updated_at();

-- ---------------------------------------------------------------------------
-- vault_items
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aegis.vault_items (
    id             UUID PRIMARY KEY,
    user_id        UUID NOT NULL REFERENCES aegis.users (id) ON DELETE CASCADE,
    item_type      VARCHAR(20) NOT NULL DEFAULT 'login'
                   CHECK (item_type IN ('login', 'note', 'card', 'identity')),
    encrypted_data TEXT NOT NULL,
    folder_id      UUID REFERENCES aegis.folders (id) ON DELETE SET NULL,
    favorite       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_vault_items_user_type    ON aegis.vault_items (user_id, item_type);
CREATE INDEX IF NOT EXISTS ix_vault_items_user_updated ON aegis.vault_items (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS ix_vault_items_user_folder  ON aegis.vault_items (user_id, folder_id);
CREATE INDEX IF NOT EXISTS ix_vault_items_user_fav     ON aegis.vault_items (user_id, favorite) WHERE favorite;
CREATE INDEX IF NOT EXISTS ix_vault_items_folder       ON aegis.vault_items (folder_id);

DROP TRIGGER IF EXISTS trg_vault_items_updated_at ON aegis.vault_items;
CREATE TRIGGER trg_vault_items_updated_at
    BEFORE UPDATE ON aegis.vault_items
    FOR EACH ROW EXECUTE FUNCTION aegis.set_updated_at();

-- ---------------------------------------------------------------------------
-- deleted_items (30-day trash)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aegis.deleted_items (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES aegis.users (id) ON DELETE CASCADE,
    original_item_id UUID NOT NULL,
    item_type        VARCHAR(20) NOT NULL DEFAULT 'login',
    encrypted_data   TEXT NOT NULL,
    folder_id        UUID,
    favorite         BOOLEAN NOT NULL DEFAULT FALSE,
    item_created_at  TIMESTAMPTZ,
    deleted_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_deleted_items_user_deleted ON aegis.deleted_items (user_id, deleted_at DESC);
CREATE INDEX IF NOT EXISTS ix_deleted_items_original     ON aegis.deleted_items (original_item_id);

-- ---------------------------------------------------------------------------
-- auth_tokens (verification + reset; SHA-256 digests only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aegis.auth_tokens (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES aegis.users (id) ON DELETE CASCADE,
    purpose    VARCHAR(30) NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
    token_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_auth_tokens_hash    ON aegis.auth_tokens (token_hash);
CREATE INDEX IF NOT EXISTS ix_auth_tokens_user    ON aegis.auth_tokens (user_id, purpose);
CREATE INDEX IF NOT EXISTS ix_auth_tokens_expires ON aegis.auth_tokens (expires_at);

-- ---------------------------------------------------------------------------
-- refresh_sessions (rotating refresh tokens; SHA-256 digests only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aegis.refresh_sessions (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES aegis.users (id) ON DELETE CASCADE,
    token_hash     CHAR(64) NOT NULL UNIQUE,
    user_agent     VARCHAR(255),
    ip_address     VARCHAR(64),
    expires_at     TIMESTAMPTZ NOT NULL,
    revoked_at     TIMESTAMPTZ,
    revoked_reason VARCHAR(20),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_refresh_sessions_user    ON aegis.refresh_sessions (user_id);
CREATE INDEX IF NOT EXISTS ix_refresh_sessions_expires ON aegis.refresh_sessions (expires_at);

-- ===========================================================================
--  Row Level Security on tenant content
-- ===========================================================================
ALTER TABLE aegis.vault_items   ENABLE ROW LEVEL SECURITY;
ALTER TABLE aegis.vault_items   FORCE  ROW LEVEL SECURITY;
ALTER TABLE aegis.folders       ENABLE ROW LEVEL SECURITY;
ALTER TABLE aegis.folders       FORCE  ROW LEVEL SECURITY;
ALTER TABLE aegis.deleted_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE aegis.deleted_items FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vault_items_tenant_isolation ON aegis.vault_items;
CREATE POLICY vault_items_tenant_isolation ON aegis.vault_items
    USING  (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
    WITH CHECK (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS folders_tenant_isolation ON aegis.folders;
CREATE POLICY folders_tenant_isolation ON aegis.folders
    USING  (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
    WITH CHECK (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS deleted_items_tenant_isolation ON aegis.deleted_items;
CREATE POLICY deleted_items_tenant_isolation ON aegis.deleted_items
    USING  (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
    WITH CHECK (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);

-- ===========================================================================
--  Lock out Supabase's public API roles
--
--  The API talks to Postgres directly with its own credentials. It never uses
--  PostgREST, the anon key or Supabase Auth, so anon/authenticated must not
--  even be able to see the aegis schema.
-- ===========================================================================
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON SCHEMA aegis FROM anon';
        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA aegis FROM anon';
        EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA aegis FROM anon';
        EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA aegis FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON SCHEMA aegis FROM authenticated';
        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA aegis FROM authenticated';
        EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA aegis FROM authenticated';
        EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA aegis FROM authenticated';
    END IF;
END
$$;

RESET search_path;

-- Verify afterwards:
--   select tablename, rowsecurity from pg_tables where schemaname = 'aegis' order by 1;
--   -- expect 7 tables, rowsecurity = true for vault_items, folders, deleted_items
