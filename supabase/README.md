# Supabase setup

The API talks to Supabase as a plain PostgreSQL database — no Supabase Auth, no PostgREST, no
anon key. That keeps the zero-knowledge model intact: the database only ever holds ciphertext.

## 1. Create the project

1. <https://supabase.com/dashboard> → **New project**
2. Pick a region close to your users (e.g. `ap-south-1` / Mumbai for India).
3. Save the database password somewhere safe — it is shown once.

## 2. Create the schema

Open **SQL Editor → New query**, paste the whole of
[`migrations/0001_init.sql`](./migrations/0001_init.sql) and press **Run**.

You should see `Success. No rows returned`. Confirm RLS is on:

```sql
select tablename, rowsecurity from pg_tables where schemaname = 'public' order by 1;
```

`vault_items`, `folders` and `deleted_items` must show `rowsecurity = true`.

## 3. Copy the connection string

**Project Settings → Database → Connection string → URI**. Use the **Session mode** pooler
(port `5432`), not the transaction pooler on `6543`:

```
postgresql+psycopg2://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
```

Two notes:

* Add the `+psycopg2` dialect to the scheme — SQLAlchemy needs it.
* Session mode matters. The API publishes the caller's identity with a transaction-scoped
  `set_config`, which the transaction pooler discards between statements on the same connection.

## 4. Environment variables

```
DATABASE_URL=postgresql+psycopg2://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
DATABASE_POOL_MODE=null          # serverless; auto-enabled on Vercel
AUTO_CREATE_TABLES=false         # the migration owns the schema
```

## 5. Check it worked

Sign up in the deployed app, add one item, then:

```sql
select item_type, favorite, left(encrypted_data, 24) as ciphertext_prefix, created_at
from vault_items;
```

You should see base64 ciphertext and nothing readable. If you can read an item name, something
is wrong — stop and rotate the database password.

## Security notes

* The migration revokes every privilege from Supabase's `anon` and `authenticated` roles, so a
  leaked anon key cannot read these tables. Keep the service-role key out of the browser.
* Keep **Row Level Security** enabled in the dashboard for all tables (default).
* Point-in-time recovery is a paid add-on; for the free plan take scheduled `pg_dump` backups:
  `pg_dump "$SUPABASE_DB_URL" -Fc -f aegis-$(date +%F).dump`
