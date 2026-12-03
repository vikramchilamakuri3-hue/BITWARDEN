# Aegis Vault

A zero-knowledge password manager: **React + TypeScript** front end, **FastAPI** back end,
**PostgreSQL** storage. Inspired by the best ideas in open-source password managers —
independent implementation, own branding, no proprietary assets.

> Not affiliated with, endorsed by, or derived from Bitwarden's code or brand.

```
Browser                                   Server (never sees plaintext)
┌──────────────────────────────┐          ┌──────────────────────────────┐
│ master password              │          │ users            (argon2id)  │
│   │ PBKDF2-SHA256 600k       │          │ security_settings (wrapped   │
│   ▼                          │          │                    vault key)│
│ master key ─┬─ auth hash ────┼─ HTTPS ─▶│ auth_tokens      (SHA-256)   │
│             │                │          │ refresh_sessions (SHA-256)   │
│             └─ wrapping key  │          │ vault_items      (AES-GCM)   │
│                  │           │          │ folders          (AES-GCM)   │
│                  ▼           │          │ deleted_items    (AES-GCM)   │
│              vault key       │          │ + Postgres RLS               │
│                  │ AES-256-GCM          └──────────────────────────────┘
│                  ▼           │
│        encrypted vault items │
└──────────────────────────────┘
```

---

## 1. What you get

| Area | Detail |
| --- | --- |
| Auth | Register, email verification, login, lock/unlock, forgot password, master-password rotation, logout, session list, account deletion |
| Vault | Create / read / update / delete, favourites, folders, custom fields, notes, URLs, TOTP secret storage, search, copy, reveal, 30-day trash with restore & purge |
| Item types | Logins, secure notes, cards, identities |
| Generator | Random passwords (length, character sets, ambiguous-character filter) and passphrases, strength meter, copy |
| Security centre | Weak, reused, duplicate, aged and incomplete credentials, score, recommendations — all computed locally |
| Dashboard | Totals, security score, category breakdown, recent items, quick actions |
| UX | Dark & light themes, responsive desktop/tablet/mobile, accessible forms, keyboard-friendly modals |

---

## 2. Security model

**Zero-knowledge-inspired.** The server stores ciphertext and hashes. It cannot decrypt a vault,
and it never receives the master password.

### Key derivation (in the browser)

```
master key material = PBKDF2-SHA256(master password, per-user 16-byte salt, 600 000 iterations)
auth hash           = HKDF-SHA256(master key, info="aegis:auth:v1")      -> sent to the server
wrapping key        = HKDF-SHA256(master key, info="aegis:wrap:v1")      -> never leaves the browser
vault key           = 256 random bits, wrapped by the wrapping key (AES-256-GCM)
```

* The server stores `argon2id(auth hash)`. Compromising the database does **not** yield the auth
  hash, and the auth hash cannot be turned back into the master password.
* Vault items are encrypted with the **vault key**, so rotating the master password only re-wraps
  that key — items are never re-encrypted.
* A one-time **recovery code** (160 bits, Crockford base32, shown once) wraps the same vault key
  under a separate key, so a forgotten master password does not mean a lost vault.

### Encryption

* AES-256-GCM, 128-bit tag, a **fresh random 96-bit nonce for every encryption**.
* Additional authenticated data binds ciphertext to its context: `aegis:item:<uuid>`,
  `aegis:folder:<uuid>`, `aegis:vault-key:v1`. Swapping or splicing ciphertext between rows fails
  authentication.
* Keys live only in memory (`Uint8Array` in a Zustand store, zeroed on lock). Nothing sensitive is
  written to `localStorage` — only the theme preference.

### Sessions

* 15-minute JWT access token, held **in memory** (never `localStorage`).
* 7-day refresh token in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie, scoped to `/api/auth`.
* Refresh tokens are opaque, stored as SHA-256 digests, and **rotated on every use**. Replaying a
  rotated token outside a 15-second grace window is treated as theft and revokes every session for
  that account. (The grace window exists because a tab that unloads mid-refresh would otherwise log
  the user out.)
* Changing or resetting the master password revokes all sessions.

### Server hardening

* argon2id for the stored auth hash; constant-time-ish dummy hash to avoid user enumeration.
* Per-IP sliding-window rate limits: strict on credential endpoints, looser elsewhere.
* Account lockout after repeated failures.
* Strict CORS allow-list with credentials; security headers (CSP, `nosniff`, `frame-ancestors none`,
  HSTS in production, `Cache-Control: no-store`).
* Every vault query is scoped by `user_id` **and** filtered by Postgres row level security, so a
  forgotten `WHERE` clause still cannot read another tenant's rows.
* No vault material is ever logged. Error handlers return a generic 500.

### What the server can and cannot do

| Server can | Server cannot |
| --- | --- |
| See your email, item count, folder count, timestamps | Read any item name, URL, username, password, note or folder name |
| See when you sign in and from which IP | Derive your master password or vault key |
| Delete your data (denial of service) | Decrypt a stolen database dump |

---

## 3. Quick start

### Option A — Docker Compose (recommended)

```bash
cp backend/.env.example backend/.env      # then edit JWT_SECRET
docker compose up --build
```

* Web app: <http://localhost:5173>
* API docs: <http://localhost:8000/api/docs>

Compose starts PostgreSQL, applies `backend/migrations/001_init.sql` on first boot, runs the API
and serves the built front end through nginx (which proxies `/api`).

### Option B — Run locally

**Prerequisites:** Python 3.11+, Node 20+, PostgreSQL 14+.

```bash
# 1. database
createdb aegis_vault
psql -d aegis_vault -f backend/migrations/001_init.sql

# 2. backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # set DATABASE_URL + JWT_SECRET
uvicorn app.main:app --reload --port 8000

# 3. frontend (new terminal)
cd frontend
npm install
cp .env.example .env
npm run dev                     # http://localhost:5173
```

`DEV_MODE=true` returns verification and reset tokens in API responses so you can finish the flows
without an SMTP server. **Turn it off in production** and wire a mail provider into
`backend/app/routers/auth.py` (`register`, `resend_verification`, `forgot_password`).

### No PostgreSQL yet?

Set `DATABASE_URL=sqlite:///./aegis.db` and `AUTO_CREATE_TABLES=true` for a quick local trial.
SQLite ignores the RLS policies, so use PostgreSQL for anything real.

---

## 4. Deploying (Supabase + Vercel)

Three pieces: **Supabase** for PostgreSQL, an **API host**, **Vercel** for the front end.

> **Keep the API same-origin with the app.** The refresh token is an `HttpOnly`,
> `SameSite=Strict` cookie. A `vercel.app` front end calling an `onrender.com` API directly is
> cross-site, and browsers drop that cookie — users would be logged out on every reload. Both
> layouts below proxy `/api/*` through the Vercel domain instead, which keeps everything
> same-origin.

### 4.1 Database — Supabase

1. <https://supabase.com/dashboard> → **New project** (Mumbai / `ap-south-1` is closest for India).
2. **SQL Editor → New query** → paste all of
   [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) → **Run**. It creates
   everything inside a dedicated `aegis` schema, so it is safe on a database that already hosts
   another application.
3. Give the application role a password:
   ```sql
   alter role aegis_app with login password '<choose-a-strong-password>';
   ```
   Use `aegis_app`, **not** `postgres`: the default `postgres` role has `BYPASSRLS`, which silently
   switches row level security off.
4. **Project Settings → Database → Connection string → URI**, then use **Session mode** (port
   `5432`, not the `6543` transaction pooler), switch the user to `aegis_app.<ref>` and add the
   SQLAlchemy dialect:
   ```
   postgresql+psycopg2://aegis_app.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
   ```

Full walkthrough with verification queries: [`supabase/README.md`](supabase/README.md).

### 4.2 API — Render (recommended)

`render.yaml` is a ready blueprint.

1. Render → **New → Blueprint** → pick this repository.
2. Fill the prompts:
   * `DATABASE_URL` — the Supabase URI above (keep `?sslmode=require`)
   * `CORS_ORIGINS` — `https://<your-app>.vercel.app`
   * `JWT_SECRET` is generated for you (`generateValue: true`)
3. Health check: `https://<service>.onrender.com/api/health` → `{"status":"ok","database":"up"}`.

The free plan sleeps after 15 minutes; the first request afterwards takes ~40 s. Use Starter for
anything real.

### 4.3 Frontend — Vercel

1. Vercel → **Add New → Project** → import the repository.
2. **Root Directory:** `frontend` (framework auto-detects as Vite).
3. Environment variable: `VITE_API_URL` = `/api`.
4. Open `frontend/vercel.json` and replace the rewrite destination with your API host:
   ```json
   { "source": "/api/(.*)", "destination": "https://aegis-vault-api.onrender.com/api/$1" }
   ```
5. Deploy, then add the deployment URL to the API's `CORS_ORIGINS` and redeploy the API.

Vercel proxies `/api/*` to the API from the same origin, so the refresh cookie works and
`SameSite=Strict` stays meaningful.

### 4.4 Everything in one Vercel project (alternative)

`vercel.json` at the repository root uses Vercel's multi-service layout: `frontend/` as a static
service and `backend/` as a FastAPI service, with path-preserving rewrites.

1. Vercel → import the repo with the **root directory left at the repository root**.
2. Add the same environment variables as 4.2 (plus `COOKIE_SECURE=true`).
3. Deploy.

Trade-offs: serverless functions recycle, so the in-process rate limiter becomes per-instance
(swap it for Redis for real traffic), and `DATABASE_POOL_MODE=null` is applied automatically on
Vercel so you do not exhaust Supabase connections. Multi-service routing is newer than the
standard static deploy — if the build does not pick it up, use 4.3.

### 4.5 Environment matrix

| Variable | Where | Value |
| --- | --- | --- |
| `DATABASE_URL` | API | Supabase session-mode URI, user `aegis_app.<ref>`, `+psycopg2`, `?sslmode=require` |
| `DATABASE_SCHEMA` | API | `aegis` (keeps this app out of `public`) |
| `DATABASE_POOL_MODE` | API | `null` on serverless, `default` on Render |
| `JWT_SECRET` | API | 48+ random chars |
| `COOKIE_SECURE` | API | `true` (HTTPS) |
| `ENVIRONMENT` | API | `production` |
| `DEV_MODE` | API | `false` |
| `CORS_ORIGINS` | API | `https://<your-app>.vercel.app` |
| `AUTO_CREATE_TABLES` | API | `false` — the migration owns the schema |
| `VITE_API_URL` | Vercel | `/api` |

### 4.6 Post-deploy smoke test

1. Register → the recovery-code dialog appears (save it).
2. Verify the email — with `DEV_MODE=false` you need SMTP; until then the link is in the API log.
3. Sign in → add an item → reload the page → the app asks you to unlock, and the item is still there.
4. In Supabase: `select left(encrypted_data, 24) from vault_items;` shows base64, never plaintext.


## 5. Configuration

`backend/.env`

| Variable | Default | Notes |
| --- | --- | --- |
| `ENVIRONMENT` | `development` | `production` hides docs and enforces a strong `JWT_SECRET` |
| `DATABASE_URL` | postgres DSN | `postgresql+psycopg2://user:pass@host:5432/db` |
| `JWT_SECRET` | placeholder | ≥ 32 random chars; generate with `python -c "import secrets;print(secrets.token_urlsafe(48))"` |
| `ACCESS_TOKEN_MINUTES` | `15` | access-token lifetime |
| `REFRESH_TOKEN_DAYS` | `7` | refresh-session lifetime |
| `REFRESH_GRACE_SECONDS` | `15` | benign rotation-race window |
| `COOKIE_SECURE` | `true` | set `false` only for plain-HTTP localhost |
| `DEV_MODE` | `true` | returns verification/reset tokens instead of emailing |
| `MAX_FAILED_LOGINS` | `5` | lockout threshold |
| `LOCKOUT_MINUTES` | `15` | lockout duration |
| `AUTH_RATE_LIMIT` | `30` | requests/minute/IP on credential endpoints |
| `GLOBAL_RATE_LIMIT` | `300` | requests/minute/IP elsewhere |
| `CORS_ORIGINS` | `http://localhost:5173` | comma-separated exact origins |
| `AUTO_CREATE_TABLES` | `false` | `true` uses SQLAlchemy metadata instead of migrations |

`frontend/.env`

| Variable | Default | Notes |
| --- | --- | --- |
| `VITE_API_URL` | `/api` | base URL of the API; keep `/api` when using the dev proxy or nginx |

---

## 6. API

Base path `/api`. Full OpenAPI at `/api/docs` in non-production environments.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/auth/register` | Create account with wrapped key material |
| `POST` | `/auth/verify-email` | Consume a verification token |
| `POST` | `/auth/resend-verification` | Send a fresh verification link |
| `POST` | `/auth/kdf-params` | Public salt + iteration count (decoy for unknown emails) |
| `POST` | `/auth/login` | Exchange auth hash for tokens |
| `POST` | `/auth/refresh` | Rotate the refresh session |
| `POST` | `/auth/logout` | Revoke the current session |
| `GET` | `/auth/me` | Current user |
| `GET` | `/auth/security-settings` | Wrapped vault key + KDF config |
| `POST` | `/auth/change-master-password` | Re-wrap the vault key |
| `POST` | `/auth/forgot-password` | Issue a reset token |
| `POST` | `/auth/reset-password/prepare` | Validate a reset token, return re-wrap material |
| `POST` | `/auth/reset-password` | Set a new master password |
| `GET/POST` | `/vault/items` | List / create items |
| `GET/PATCH/DELETE` | `/vault/items/{id}` | Read / update / soft-delete |
| `POST` | `/vault/items/{id}/favorite` | Toggle favourite |
| `GET` | `/vault/trash` | List deleted items |
| `POST` | `/vault/trash/{id}/restore` | Restore |
| `DELETE` | `/vault/trash/{id}` | Purge one |
| `DELETE` | `/vault/trash` | Empty trash |
| `GET/POST` | `/folders` | List / create folders |
| `PATCH/DELETE` | `/folders/{id}` | Rename / delete (items are detached) |
| `GET/DELETE` | `/account/sessions` | List / revoke sessions |
| `DELETE` | `/account` | Delete the account and all data |

---

## 7. Project layout

```
aegis-vault/
├── backend/
│   ├── app/
│   │   ├── main.py           app factory, middleware, rate limiting, headers
│   │   ├── config.py         typed settings
│   │   ├── database.py       engine, session, RLS context
│   │   ├── models.py         SQLAlchemy models
│   │   ├── schemas.py        Pydantic contracts
│   │   ├── security.py       argon2, JWT, opaque tokens, rate limiter
│   │   ├── deps.py           auth dependencies
│   │   └── routers/          auth.py, vault.py, folders.py, account.py
│   ├── migrations/001_init.sql   schema + indexes + RLS policies + app role
│   ├── tests/                pytest suite (26 tests)
│   └── requirements*.txt
├── frontend/
│   └── src/
│       ├── lib/crypto.ts     PBKDF2/HKDF/AES-GCM, recovery codes
│       ├── lib/api.ts        typed fetch client with refresh handling
│       ├── lib/generator.ts  CSPRNG generator + strength model
│       ├── lib/analysis.ts   local security analysis
│       ├── store/            auth, vault, ui (zustand)
│       ├── components/       shell, editor, modals, generator, meters
│       └── pages/            auth pages, dashboard, vault, security, settings, trash
├── supabase/
│   ├── migrations/0001_init.sql   schema + RLS for managed Postgres
│   └── README.md                  Supabase walkthrough
├── vercel.json                  multi-service Vercel deploy
├── render.yaml                  API blueprint for Render
├── docker-compose.yml
└── README.md
```

---

## 8. Testing

```bash
cd backend && python -m pytest -q          # 26 API tests
cd frontend && npm run typecheck           # strict TypeScript
cd frontend && npm run build               # production bundle
```

The API suite covers registration, verification, lockout, session rotation and reuse detection,
vault CRUD, trash/restore/purge, folder detachment, cross-tenant isolation and the reset flow.

---

## 9. Production checklist

- [ ] `ENVIRONMENT=production`, `DEV_MODE=false`, strong `JWT_SECRET`.
- [ ] HTTPS only, `COOKIE_SECURE=true`, HSTS on the proxy.
- [ ] Run the app as the `aegis_app` role (not the table owner) so `FORCE ROW LEVEL SECURITY` bites.
- [ ] Wire a transactional email provider for verification and reset links.
- [ ] Move the rate limiter to Redis for multi-instance deployments
      (`app/security.py` — one class to replace).
- [ ] Encrypted, tested database backups; restore drill once a quarter.
- [ ] Log aggregation with vault payloads excluded (they never reach the server anyway).
- [ ] Consider WebAuthn/2FA for the *account* layer (it cannot replace the master password).

---

## 10. Known limitations

* **Forgotten master password without the recovery code = unrecoverable vault.** That is the
  point of zero-knowledge; the reset flow tells the user so explicitly.
* Unlocking is per page load: a hard refresh requires the master password again (the vault key is
  never persisted). In-app navigation stays unlocked.
* RLS is enforced on `vault_items`, `folders` and `deleted_items`. Pre-authentication tables
  (`users`, `security_settings`, `auth_tokens`, `refresh_sessions`) are protected by application
  authorisation because the server must resolve an account before it knows who is calling.
* No browser extension, autofill, TOTP code generation, import/export or sharing yet.
* `DEV_MODE` prints tokens in API responses — development only.

---

## 11. Licence

MIT. Use it, audit it, self-host it.
