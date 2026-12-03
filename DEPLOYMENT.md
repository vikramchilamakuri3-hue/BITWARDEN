# Deployment

Three services: **Supabase** (database + auth), **Brevo** (transactional email), **Vercel**
(hosting). Nothing in the deployed configuration refers to localhost.

---

## 1. Supabase

### 1.1 Database

The migrations are already applied to project `nrkyjvbfempijfcsvvtm` as `web_0001_schema` and
`web_0002_rls`. To reproduce on another project:

```bash
psql "$SUPABASE_DB_URL" -f supabase/migrations/0001_schema.sql
psql "$SUPABASE_DB_URL" -f supabase/migrations/0002_rls.sql
```

They create the `webvault` schema (the name `vault` belongs to Supabase's own secrets manager),
eight tables, indexes, triggers, RLS policies, and add `webvault` to PostgREST's exposed schemas.

Verify:

```sql
select count(*) from pg_tables where schemaname = 'webvault';          -- 8
select count(*) from pg_policies where schemaname = 'webvault';       -- 21
select rolconfig from pg_roles where rolname = 'authenticator';       -- includes webvault
```

If PostgREST does not pick up the schema, add it in **Project Settings → API → Exposed schemas**.

### 1.2 Auth settings

**Authentication → URL Configuration**

* Site URL: `https://<your-app>.vercel.app`
* Redirect URLs: `https://<your-app>.vercel.app/auth/callback`

**Authentication → Providers → Email**

* **Turn OFF "Allow new users to sign up".** Accounts are created by the server after OTP
  verification; leaving public signup on would let anyone with the anon key create an account and
  skip the code.
* "Confirm email" can stay off: the server creates users with `email_confirm: true` only after the
  OTP step.

**Optional — Supabase SMTP (Brevo).** Not required: every email in this app is sent through the
Brevo API. Configure it only if you later want Supabase to send its own auth emails:

| Field | Value |
| --- | --- |
| Host | `smtp-relay.brevo.com` |
| Port | `587` |
| Username | your Brevo SMTP login |
| Password | your Brevo SMTP key |
| Sender email | your verified sender |

### 1.3 Keys

**Project Settings → API**: copy the project URL and the **publishable/anon** key into Vercel.
The **service_role** key goes into Vercel as a server-only variable — never into client code.

---

## 2. Brevo

1. Create a Brevo account and add a **sender** under *Senders & IP → Senders*.
2. Verify a **domain** (recommended over a single address) and add the DNS records Brevo shows:
   * **SPF** — a `TXT` record on your domain
   * **DKIM** — the two `CNAME` records Brevo provides
   * **DMARC** — `_dmarc` `TXT`, e.g. `v=DMARC1; p=quarantine; rua=mailto:dmarc@your-domain.com`
3. Create an **API key** under *SMTP & API → API Keys* (v3). This becomes `BREVO_API_KEY`.
4. Send a test through the app (sign up with a real address) and confirm the message appears in
   *Transactional → Logs* with status **delivered**.

The app only uses the transactional endpoint (`POST /v3/smtp/email`). No marketing lists, no
campaigns.

---

## 3. Vercel

1. **Add New → Project**, import the repository. Framework preset: **Next.js**. No build overrides
   needed (`npm run build`).
2. Add the environment variables below for **Production** (and Preview, if you use it).

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | `https://<your-app>.vercel.app` (or your custom domain) |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://nrkyjvbfempijfcsvvtm.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | publishable/anon key |
| `NEXT_PUBLIC_DB_SCHEMA` | `webvault` |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key — **server only** |
| `BREVO_API_KEY` | Brevo v3 API key |
| `BREVO_SENDER_EMAIL` | verified sender address |
| `BREVO_SENDER_NAME` | `Aegis Vault` |
| `BREVO_REPLY_TO` | optional reply-to address |

3. Deploy, then copy the production domain back into `NEXT_PUBLIC_APP_URL` and into the Supabase
   redirect URLs if they differ. Redeploy after changing a `NEXT_PUBLIC_*` value — they are inlined
   at build time.
4. Custom domain: add it in Vercel → Domains, then update `NEXT_PUBLIC_APP_URL`, Supabase's Site URL
   and redirect URLs, and the Brevo sender domain if it changed.

---

## 4. Post-deploy verification

Run these in order; each one exercises a different part of the stack.

| # | Check | Expected |
| --- | --- | --- |
| 1 | `GET /api/health` | `{"ok":true, ...}` — every `configured` flag true |
| 2 | Sign up with a real address | OTP email arrives within seconds, 6 digits |
| 3 | Enter a wrong code | "That code is not correct", attempts increase |
| 4 | Enter the right code, set a password | Redirect to `/login?created=1` |
| 5 | Sign in | Lands on `/vault`, asks to create a master password |
| 6 | Create master password, add a login item | Item appears in All items |
| 7 | Reload the page | Vault asks to unlock, item is still there after unlocking |
| 8 | Check the login notification email | Arrives once — reloading does not send another |
| 9 | Forgot password → reset link | Email arrives, link opens `/reset-password`, new password works |
| 10 | In Supabase: `select left(encrypted_payload, 24) from webvault.vault_items;` | Base64 ciphertext, never plaintext |
| 11 | Sign in as a second user | Cannot see the first user's items (RLS) |

If step 1 reports `configured: false`, a variable is missing in Vercel. If step 2 fails with
"could not deliver", check the Brevo API key and that the sender is verified.

---

## 5. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `permission denied for schema webvault` | PostgREST not exposing the schema | Project Settings → API → Exposed schemas, add `webvault` |
| Rows return `[]` for a signed-in user | RLS with no matching policy, or `auth.uid()` null | Confirm the session cookie is present; check the policy list |
| Email never arrives | Sender unverified or API key wrong | Brevo → Transactional → Logs |
| `NEXT_PUBLIC_*` change has no effect | Inlined at build time | Redeploy |
| Reset link goes to localhost | Supabase Site URL still the default | Authentication → URL Configuration |
