-- ===========================================================================
--  Aegis Vault — Supabase / managed PostgreSQL schema
--
--  Paste this whole file into the Supabase SQL Editor and run it once, or:
--      psql "$SUPABASE_DB_URL" -f supabase/migrations/0001_init.sql
--
--  Differences from backend/migrations/001_init.sql (self-hosted):
--    * no CREATE ROLE — Supabase already provides roles; the API connects as
--      `postgres`, which is the table owner. FORCE ROW LEVEL SECURITY is still
--      applied, so even the owner is subject to the policies.
--    * anon / authenticated privileges are revoked. The app never uses
--      PostgREST or the Supabase anon key, so those roles must not be able to
--      touch these tables at all.
--
--  Safe to run more than once (IF NOT EXISTS / DROP POLICY IF EXISTS).
-- ===========================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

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
CREATE TABLE IF NOT EXISTS users (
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

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email_lower ON users (lower(email));
CREATE INDEX IF NOT EXISTS ix_users_created_at ON users (created_at);

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- security_settings (ciphertext only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS security_settings (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                UUID NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    encrypted_key_material TEXT NOT NULL,
    recovery_key_material  TEXT,
    kdf_configuration      JSONB NOT NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_security_settings_user ON security_settings (user_id);

DROP TRIGGER IF EXISTS trg_security_settings_updated_at ON security_settings;
CREATE TRIGGER trg_security_settings_updated_at
    BEFORE UPDATE ON security_settings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- folders (name is client-side ciphertext)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS folders (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_folders_user_created ON folders (user_id, created_at);

DROP TRIGGER IF EXISTS trg_folders_updated_at ON folders;
CREATE TRIGGER trg_folders_updated_at
    BEFORE UPDATE ON folders
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- vault_items
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vault_items (
    id             UUID PRIMARY KEY,
    user_id        UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    item_type      VARCHAR(20) NOT NULL DEFAULT 'login'
                   CHECK (item_type IN ('login', 'note', 'card', 'identity')),
    encrypted_data TEXT NOT NULL,
    folder_id      UUID REFERENCES folders (id) ON DELETE SET NULL,
    favorite       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_vault_items_user_type    ON vault_items (user_id, item_type);
CREATE INDEX IF NOT EXISTS ix_vault_items_user_updated ON vault_items (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS ix_vault_items_user_folder  ON vault_items (user_id, folder_id);
CREATE INDEX IF NOT EXISTS ix_vault_items_user_fav     ON vault_items (user_id, favorite) WHERE favorite;
CREATE INDEX IF NOT EXISTS ix_vault_items_folder       ON vault_items (folder_id);

DROP TRIGGER IF EXISTS trg_vault_items_updated_at ON vault_items;
CREATE TRIGGER trg_vault_items_updated_at
    BEFORE UPDATE ON vault_items
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- deleted_items (30-day trash)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS deleted_items (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    original_item_id UUID NOT NULL,
    item_type        VARCHAR(20) NOT NULL DEFAULT 'login',
    encrypted_data   TEXT NOT NULL,
    folder_id        UUID,
    favorite         BOOLEAN NOT NULL DEFAULT FALSE,
    item_created_at  TIMESTAMPTZ,
    deleted_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_deleted_items_user_deleted ON deleted_items (user_id, deleted_at DESC);
CREATE INDEX IF NOT EXISTS ix_deleted_items_original     ON deleted_items (original_item_id);

-- ---------------------------------------------------------------------------
-- auth_tokens (verification + reset; SHA-256 digests only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_tokens (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    purpose    VARCHAR(30) NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
    token_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_auth_tokens_hash    ON auth_tokens (token_hash);
CREATE INDEX IF NOT EXISTS ix_auth_tokens_user    ON auth_tokens (user_id, purpose);
CREATE INDEX IF NOT EXISTS ix_auth_tokens_expires ON auth_tokens (expires_at);

-- ---------------------------------------------------------------------------
-- refresh_sessions (rotating refresh tokens; SHA-256 digests only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS refresh_sessions (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash     CHAR(64) NOT NULL UNIQUE,
    user_agent     VARCHAR(255),
    ip_address     VARCHAR(64),
    expires_at     TIMESTAMPTZ NOT NULL,
    revoked_at     TIMESTAMPTZ,
    revoked_reason VARCHAR(20),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_refresh_sessions_user    ON refresh_sessions (user_id);
CREATE INDEX IF NOT EXISTS ix_refresh_sessions_expires ON refresh_sessions (expires_at);

-- ===========================================================================
--  Row Level Security on tenant content
-- ===========================================================================
ALTER TABLE vault_items   ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_items   FORCE  ROW LEVEL SECURITY;
ALTER TABLE folders       ENABLE ROW LEVEL SECURITY;
ALTER TABLE folders       FORCE  ROW LEVEL SECURITY;
ALTER TABLE deleted_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE deleted_items FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vault_items_tenant_isolation ON vault_items;
CREATE POLICY vault_items_tenant_isolation ON vault_items
    USING  (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
    WITH CHECK (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS folders_tenant_isolation ON folders;
CREATE POLICY folders_tenant_isolation ON folders
    USING  (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
    WITH CHECK (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS deleted_items_tenant_isolation ON deleted_items;
CREATE POLICY deleted_items_tenant_isolation ON deleted_items
    USING  (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
    WITH CHECK (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);

-- ===========================================================================
--  Lock out Supabase's public API roles
--
--  The API talks to Postgres directly with its own credentials. It never uses
--  PostgREST, the anon key or Supabase Auth, so anon/authenticated must not be
--  able to read or write these tables even if a key leaks.
-- ===========================================================================
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon';
        EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon';
        EXECUTE 'REVOKE ALL ON SCHEMA public FROM anon';
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated';
        EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated';
        EXECUTE 'REVOKE ALL ON SCHEMA public FROM authenticated';
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated';
    END IF;
END
$$;

-- Verify after running:
--   SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';
-- Every tenant table should show rowsecurity = true.
