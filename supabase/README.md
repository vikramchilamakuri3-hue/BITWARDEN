# Supabase

## What is applied

Project `nrkyjvbfempijfcsvvtm` (region `ap-northeast-2`), migrations recorded as
`web_0001_schema` and `web_0002_rls`:

| Object | Count |
| --- | --- |
| Tables in `webvault` | 8 |
| Tables with RLS enabled | 8 |
| Policies | 21 |
| Indexes | 17 |

### Why `webvault` and not `vault` or `public`

* `public` already holds another application's tables (`users`, `vault_items`, `folders`,
  `organizations`, …) with real data, and `vault_items` / `folders` would collide.
* `vault` is reserved: Supabase's own secrets manager owns that schema.
* `webvault` is free, and PostgREST now serves it (`pgrst.db_schemas = public, webvault`).

Nothing outside `webvault` was modified.

## Tables

| Table | Purpose |
| --- | --- |
| `profiles` | One row per `auth.users` id: email, display name, avatar |
| `vault_keys` | `kdf_params` + `wrapped_vault_key` — ciphertext the server cannot open |
| `folders` | Encrypted folder names |
| `vault_items` | `encrypted_payload`, `item_type`, `is_favorite`, soft-delete `deleted_at` |
| `user_preferences` | Theme, auto-lock timeout, misc preferences |
| `email_notification_preferences` | Login / password-change / security alert switches |
| `security_events` | Append-only audit log, written by the service role only |
| `email_verification_challenges` | OTP hashes, expiry, attempts, consumption |

## RLS verification (run on the live database)

Two auth users were created, each given one vault item and one folder, then each was queried with a
simulated JWT (`set_config('request.jwt.claims', ...)` + `set local role authenticated`):

```
user A: items_visible = 1, items_owned_by_B_visible = 0, folders_visible = 1
user A: UPDATE on B's item → 0 rows affected (B's row still is_favorite = false)
user B: items_visible = 1, can_see_A_item = 0, folders_visible = 0
```

The probe rows were deleted afterwards; all tables are back to zero rows.

To repeat the check:

```sql
begin;
select set_config('request.jwt.claims', '{"sub":"<user-uuid>","role":"authenticated"}', true);
set local role authenticated;
select count(*), string_agg(user_id::text, ',') from webvault.vault_items;
rollback;
```

## Re-applying on another project

```bash
psql "$SUPABASE_DB_URL" -f migrations/0001_schema.sql
psql "$SUPABASE_DB_URL" -f migrations/0002_rls.sql
```

Both files are idempotent (`if not exists`, `drop policy if exists`), so re-running them is safe.

Afterwards, confirm PostgREST exposes the schema:

```sql
select rolconfig from pg_roles where rolname = 'authenticator';
```

If `pgrst.db_schemas` does not include `webvault`, add it under **Project Settings → API →
Exposed schemas**.
