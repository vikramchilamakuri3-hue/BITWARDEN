# Supabase setup

Status for this repository's project (`bitwarden__db`, ref `nrkyjvbfempijfcsvvtm`, region
`ap-northeast-2`): **already applied**. This file documents what was done and how to reproduce it
on another project.

The API talks to Supabase as a plain PostgreSQL database — no Supabase Auth, no PostgREST, no anon
key. The database only ever holds ciphertext.

## Why a separate `aegis` schema

That project already hosted another application: `public.users`, `public.vault_items`,
`public.folders`, `public.organizations`, `public.organization_members`, `public.login_history`,
`public.sends`, with real rows in them. Those tables use integer keys and different column names,
so they cannot hold this app's data.

Everything for Aegis therefore lives in its **own `aegis` schema**. Nothing in `public` is read,
altered or dropped.

## 1. Create the schema

Run [`migrations/0001_init.sql`](./migrations/0001_init.sql) once — SQL Editor, or:

```bash
psql "$SUPABASE_DB_URL" -f supabase/migrations/0001_init.sql
```

It creates the `aegis` schema, seven tables, indexes, `updated_at` triggers, row level security on
the three tenant tables, and revokes every privilege on `aegis` from Supabase's `anon` and
`authenticated` roles.

## 2. Create the application role (do this — see the warning below)

```sql
alter role aegis_app with login password '<choose-a-strong-password>';
```

The role already exists with `NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT`, plus
`CONNECT` on the database and `USAGE` on the schema, `SELECT/INSERT/UPDATE/DELETE` on every table
and `EXECUTE` on its functions. All you are adding is a password.

### The warning that matters

Supabase's default `postgres` role has **`rolbypassrls = true`**. Row level security is silently
inert for it — verified on this project: with `postgres`, a vault item belonging to one user was
visible under a different user's `app.current_user_id`. Under `aegis_app` the same query returned
zero rows.

So:

| Connecting role | RLS enforced? | Protection |
| --- | --- | --- |
| `aegis_app` (recommended) | **Yes** | Every query is scoped by `user_id` *and* filtered by the policy |
| `postgres` | No | Only the `user_id` filter in the application code stands between tenants |

Use `aegis_app`. The `postgres` connection works, but it throws away the second layer.

## 3. Connection string

**Project Settings → Database → Connection string → URI**, then:

* use **Session mode** (port `5432`), not the `6543` transaction pooler — the API publishes the
  caller's identity with a transaction-scoped `set_config`, which the transaction pooler discards;
* change the user to `aegis_app.<project-ref>`;
* add the SQLAlchemy dialect `+psycopg2`.

```
postgresql+psycopg2://aegis_app.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
```

## 4. Environment variables

```
DATABASE_URL=postgresql+psycopg2://aegis_app.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
DATABASE_SCHEMA=aegis
DATABASE_POOL_MODE=null          # serverless; auto-enabled on Vercel
AUTO_CREATE_TABLES=false
```

`DATABASE_SCHEMA` makes SQLAlchemy qualify every table (`aegis.vault_items`) and every foreign key.

## 5. Verify

```sql
-- 7 tables, rowsecurity true for vault_items / folders / deleted_items
select tablename, rowsecurity from pg_tables where schemaname = 'aegis' order by 1;

-- 3 policies
select tablename, policyname from pg_policies where schemaname = 'aegis';

-- the app role cannot bypass RLS
select rolname, rolcanlogin, rolbypassrls from pg_roles where rolname = 'aegis_app';
```

After the first signup in the deployed app:

```sql
select item_type, favorite, left(encrypted_data, 24) as ciphertext_prefix, created_at
from aegis.vault_items;
```

Base64 ciphertext, never a readable item name. If you can read one, stop and rotate the database
password.

## Security notes

* `anon` and `authenticated` have no privileges on `aegis`, so a leaked anon key cannot reach this
  data. Keep the service-role key out of the browser regardless.
* Never point the frontend at the database. Only the API holds `DATABASE_URL`.
* Free-plan backups: `pg_dump "$SUPABASE_DB_URL" -Fc -f aegis-$(date +%F).dump`
