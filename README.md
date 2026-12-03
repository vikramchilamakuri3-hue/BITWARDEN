# Aegis Vault

A zero-knowledge password manager built with **Next.js (App Router)**, **Supabase** and **Brevo**.
Original implementation, inspired by Bitwarden's product experience — not affiliated with Bitwarden.

The browser encrypts every vault item with **AES-256-GCM** before it is sent anywhere. Supabase
stores ciphertext and a wrapped vault key it cannot unwrap. Account sign-in (Supabase Auth) and
vault unlocking (master password) are two independent locks.

---

## 1. What is implemented

| Area | Status |
| --- | --- |
| Email → 6-digit OTP → account password signup | Working, Brevo transactional email |
| OTP hashing, single use, 5-minute expiry, attempt + IP limits | Working |
| Login, logout, session refresh, remember-me | Working (Supabase Auth, PKCE, httpOnly cookies) |
| Login notification, password-change notification, welcome, reset, security alert emails | Working (Brevo API) |
| Forgot password / reset link | Working (Supabase recovery link delivered by Brevo) |
| Master password setup, unlock, lock, auto-lock, rotation | Working (Argon2id + AES-GCM, client-side) |
| Vault CRUD for logins, notes, cards, identities | Working |
| Folders, favorites, search, trash (restore + purge) | Working |
| Password generator (passwords + passphrases, CSPRNG) | Working |
| Settings: account, vault, security, appearance, privacy, export, delete account | Working |
| Security centre: weak/reused/old/missing, activity log | Working |
| Row Level Security on all 8 tables | Applied and tested on the live database |
| Responsive UI, light/dark/system themes, toasts, dialogs, skeletons, empty states | Working |

Not implemented (see §8): MFA, recovery codes, import from other managers, browser extension,
sharing/collections, TOTP code generation.

---

## 2. Architecture

```
Browser (Next.js on Vercel)                    Supabase
┌────────────────────────────────┐            ┌──────────────────────────────────┐
│ master password                │            │ auth.users        (Supabase Auth)│
│   │ Argon2id 64 MiB, t=3       │            │ webvault.profiles                │
│   ▼                            │            │ webvault.vault_keys  ← wrapped   │
│ encryption key (AES-256-GCM)   │  HTTPS     │            vault key only        │
│   │ unwraps                    │ ─────────▶ │ webvault.vault_items ← AES-GCM   │
│   ▼                            │  PostgREST │ webvault.folders     ciphertext  │
│ vault key ── AES-256-GCM ──────┼──────────▶ │ webvault.user_preferences        │
│   per item, fresh nonce + AAD  │            │ webvault.security_events         │
└────────────────────────────────┘            │ RLS: auth.uid() on every row     │
        │                                      └──────────────────────────────────┘
        │ server routes (service role, never shipped to the client)
        ▼
  /api/auth/send-otp · verify-otp · create-account · forgot-password
  /api/auth/notify-login · notify-password-changed · security-event
  /api/account/delete   →  Brevo transactional API
```

**What the server can see:** email, item counts, timestamps, folder counts, audit events.
**What it cannot see:** item names, usernames, passwords, notes, card numbers, folder names,
the master password, the vault key, or any decrypted content.

---

## 3. Project structure

```
src/
  app/
    (auth)/            login, signup, verify-email, create-password, forgot/reset password
    (protected)/vault/ dashboard, login, secure-notes, cards, identities, favorites,
                       folders, generator, trash, settings, security
    api/auth/          OTP, account creation, notifications, security events
    api/account/       account deletion
    auth/callback/     Supabase PKCE callback
  components/
    ui/                shadcn-style primitives (Radix + Tailwind)
    auth/              auth shell, password input, OTP input, strength meter
    vault/             provider, shell, item dialog/list, generator, settings, security
  lib/
    crypto/            vault.ts (Argon2id + AES-256-GCM), generator.ts, wordlist.ts
    supabase/          browser, server, admin (service role), anon clients
    brevo/             client.ts (retries), templates.ts (HTML emails)
    server/            OTP + verification tokens, HTTP helpers, security events
    validation/        zod schemas shared by forms and route handlers
  types/               domain types
supabase/migrations/   0001_schema.sql, 0002_rls.sql
tests/                 crypto, generator, validation (34 tests)
```

---

## 4. Routes

Public: `/`, `/login`, `/signup`, `/verify-email`, `/create-password`, `/forgot-password`,
`/reset-password`.

Protected (session required, then vault unlock): `/vault`, `/vault/login`, `/vault/secure-notes`,
`/vault/cards`, `/vault/identities`, `/vault/favorites`, `/vault/folders`, `/vault/generator`,
`/vault/trash`, `/vault/settings`, `/vault/security`.

Middleware refreshes the Supabase session on every request and redirects unauthenticated visitors
away from `/vault/*`.

---

## 5. Environment variables

Copy `.env.example`. **Public** values are inlined at build time; everything else is server-only.

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | public | Deployed origin — used for every redirect and email link |
| `NEXT_PUBLIC_SUPABASE_URL` | public | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | Publishable key (RLS protects the data) |
| `NEXT_PUBLIC_DB_SCHEMA` | public | `webvault` |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | Account creation, OTP records, audit log |
| `BREVO_API_KEY` | **server only** | Transactional email |
| `BREVO_SENDER_EMAIL` | **server only** | Verified sender address |
| `BREVO_SENDER_NAME` | **server only** | Sender display name |
| `BREVO_REPLY_TO` | server only | Optional reply-to |

The service-role key is only imported by files marked `import "server-only"`, which Next.js fails
the build over if a Client Component ever imports them.

---

## 6. Local development

```bash
npm install
cp .env.example .env.local     # fill in your Supabase + Brevo values
npm run dev
```

Useful scripts:

```bash
npm run typecheck   # strict TypeScript, zero errors
npm run build       # production build
npm test            # 34 unit tests (crypto, generator, validation)
```

The deployed configuration never references localhost: every URL is derived from
`NEXT_PUBLIC_APP_URL`, and `.env.example` ships with a production placeholder.

---

## 7. Documentation

* [`DEPLOYMENT.md`](./DEPLOYMENT.md) — Supabase, Brevo and Vercel setup, with a verification checklist
* [`SECURITY.md`](./SECURITY.md) — threat model, key derivation, RLS matrix, honest limitations
* [`supabase/README.md`](./supabase/README.md) — migrations, what was applied, RLS test results

---

## 8. Known limitations

* **No MFA on the account.** Supabase supports it; it is not wired up here.
* **No recovery code for the vault.** Losing the master password means the items cannot be
  decrypted. This is the honest consequence of zero-knowledge — the UI says so before setup.
* **Storing card numbers** makes the deployment a cardholder-data environment. See the PCI note in
  `SECURITY.md`; for production, prefer not to store CVVs at all.
* **Rate limiting is per instance.** Vercel functions scale horizontally; OTP attempts are also
  bounded in the database (authoritative), but generic endpoint limits would need Redis/Upstash at
  scale.
* **No import/export from other managers** beyond the plaintext JSON export in Settings.
* Collections/sharing are represented in the navigation but there is no organisation model behind
  them.
