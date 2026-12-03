-- ===========================================================================
--  Aegis Vault — PostgreSQL schema
--  Run as a privileged role:  psql "$ADMIN_URL" -f migrations/001_init.sql
--
--  Design notes
--  ------------
--  * UUID primary keys everywhere (gen_random_uuid()).
--  * Nothing sensitive is stored in plaintext: vault_items.encrypted_data,
--    folders.name and security_settings.*_key_material are AES-256-GCM
--    ciphertext produced in the browser. The database cannot decrypt them.
--  * Row Level Security is enforced on the tenant content tables
--    (vault_items, folders, deleted_items). The API sets
--    `app.current_user_id` per transaction, so even a query that forgets a
--    WHERE clause cannot read another tenant's rows.
--  * Pre-authentication lookups (users, security_settings, auth_tokens,
--    refresh_sessions) are scoped by application-level authorisation, because
--    the server must resolve an account before it knows who the caller is.
-- ===========================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- updated_at trigger helper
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
    id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email                     VARCHAR(320) NOT NULL UNIQUE,
    -- argon2id hash of the *client-derived auth hash*; never the master password
    password_hash             TEXT         NOT NULL,
    authentication_provider_id VARCHAR(255),
    is_verified               BOOLEAN      NOT NULL DEFAULT FALSE,
    is_active                 BOOLEAN      NOT NULL DEFAULT TRUE,
    failed_login_attempts     INTEGER      NOT NULL DEFAULT 0,
    locked_until              TIMESTAMPTZ,
    last_login_at             TIMESTAMPTZ,
    created_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at                TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email_lower ON users (lower(email));
CREATE INDEX IF NOT EXISTS ix_users_created_at ON users (created_at);

CREATE OR REPLACE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- security_settings  (key material — ciphertext only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS security_settings (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                UUID NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    -- AES-GCM(wrapping key from master password, random 256-bit vault key)
    encrypted_key_material TEXT NOT NULL,
    -- AES-GCM(key from the one-time recovery code, same vault key)
    recovery_key_material  TEXT,
    -- {"algorithm":"PBKDF2-SHA256","iterations":600000,"salt":"<base64 16B>"}
    kdf_configuration      JSONB NOT NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_security_settings_user ON security_settings (user_id);

CREATE OR REPLACE TRIGGER trg_security_settings_updated_at
    BEFORE UPDATE ON security_settings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- folders  (name is client-side ciphertext)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS folders (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_folders_user_created ON folders (user_id, created_at);

CREATE OR REPLACE TRIGGER trg_folders_updated_at
    BEFORE UPDATE ON folders
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- vault_items
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vault_items (
    id             UUID PRIMARY KEY,                -- generated in the browser (AAD binding)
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

CREATE OR REPLACE TRIGGER trg_vault_items_updated_at
    BEFORE UPDATE ON vault_items
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- deleted_items  (30-day trash)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS deleted_items (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    original_item_id UUID NOT NULL,
    item_type       VARCHAR(20) NOT NULL DEFAULT 'login',
    encrypted_data  TEXT NOT NULL,
    folder_id       UUID,
    favorite        BOOLEAN NOT NULL DEFAULT FALSE,
    item_created_at TIMESTAMPTZ,
    deleted_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_deleted_items_user_deleted ON deleted_items (user_id, deleted_at DESC);
CREATE INDEX IF NOT EXISTS ix_deleted_items_original     ON deleted_items (original_item_id);

-- ---------------------------------------------------------------------------
-- auth_tokens  (email verification + password reset; SHA-256 digests only)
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
-- refresh_sessions  (rotating refresh tokens; SHA-256 digests only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS refresh_sessions (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    user_agent VARCHAR(255),
    ip_address VARCHAR(64),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    revoked_reason VARCHAR(20),   -- logout | rotated | reuse | expired | admin
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_refresh_sessions_user    ON refresh_sessions (user_id);
CREATE INDEX IF NOT EXISTS ix_refresh_sessions_expires ON refresh_sessions (expires_at);

-- ===========================================================================
--  Row Level Security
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

-- ---------------------------------------------------------------------------
-- Application role
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aegis_app') THEN
        CREATE ROLE aegis_app LOGIN PASSWORD 'change-this-password';
    END IF;
END
$$;

DO $$
BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO aegis_app', current_database());
END
$$;

GRANT USAGE ON SCHEMA public TO aegis_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO aegis_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO aegis_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO aegis_app;

-- Keep the app role from owning tables (owners bypass RLS unless FORCE is set,
-- and FORCE is set above — this is belt and braces).
