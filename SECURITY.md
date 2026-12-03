# Security architecture

This document describes what the implementation actually does. Where something is not done, it
says so.

## 1. Threat model

| Adversary | Protected? | How |
| --- | --- | --- |
| Someone with a stolen database dump | Yes | Vault items are AES-256-GCM ciphertext; the vault key is wrapped by a key derived from the master password, which is never stored |
| Someone who guesses an account password | Partially | They get a session, but the vault stays locked — the master password is a second, independent secret |
| A malicious user of the public API | Yes | RLS scopes every row to `auth.uid()`; `anon` has no privileges on the schema |
| Network attacker | Yes | HTTPS only, HSTS, `Secure` + `SameSite=Lax` cookies, PKCE |
| XSS in our own frontend | Partially | Strict CSP, no `dangerouslySetInnerHTML`, React escaping. A successful XSS could read the vault key from memory while unlocked — unavoidable for any web vault |
| Our own server operator | Yes for vault contents | The server never receives the master password or the vault key |
| Insider reading logs | Yes | No decrypted content is ever logged; emails contain no secrets |

## 2. Key derivation and encryption

```
master password
   │  Argon2id — 64 MiB memory, 3 iterations, parallelism 1, 16-byte random salt
   ▼
master key (32 bytes, memory only)
   │  HKDF-SHA256, info = "aegis-vault:enc:v1"
   ▼
encryption key (AES-256-GCM)
   │  unwraps
   ▼
vault key (32 random bytes, generated once at setup)
   │  AES-256-GCM, fresh 96-bit nonce per operation
   ▼
encrypted_payload per item
```

* **AAD binding.** Every item is encrypted with `aegis:item:<uuid>` as additional authenticated
  data, folders with `aegis:folder:<uuid>`, the vault key with `aegis:vault-key:v1`. Moving
  ciphertext between rows fails authentication.
* **Nonces.** 96-bit random per encryption, never reused with the same key. `crypto.getRandomValues`
  is the only source of randomness in the app.
* **Libraries.** `hash-wasm` (Argon2id, WASM) and the Web Crypto API (HKDF, AES-GCM). No custom
  cryptography.
* **Rotation.** Changing the master password re-wraps the same vault key — items are never
  re-encrypted, and the new wrapping happens entirely in the browser.
* **Memory.** The vault key lives in a `useRef<Uint8Array>` and is zero-filled on lock, on unmount,
  and on auto-lock. Nothing sensitive is written to `localStorage` or `sessionStorage`.

The stored `vault_keys` row contains only `kdf_params` (salt + cost) and `wrapped_vault_key`.

## 3. Account authentication

* Supabase Auth, email + password, PKCE flow, httpOnly cookies managed by `@supabase/ssr`.
* Signup is a three-step flow: email → 6-digit OTP → account password. The account is created with
  the service role and `email_confirm: true`, because the OTP already proved ownership of the
  address. Supabase's own signup endpoint should be disabled (see DEPLOYMENT.md) so nobody can
  bypass the OTP step with the public anon key.
* Passwords require 12+ characters with mixed case, a number and a symbol (zod, enforced on the
  client and re-validated server-side).
* "Remember me" off = the session ends when the browser closes; the marker is a `sessionStorage`
  flag checked at vault boot.

## 4. OTP design

| Property | Implementation |
| --- | --- |
| Generation | `crypto.randomInt(0, 1_000_000)` — CSPRNG, zero-padded |
| Storage | HMAC-SHA256(`challenge_id` + code) with the service-role key as pepper — never the code |
| Expiry | 5 minutes (`expires_at`) |
| Single use | `consumed_at` set before the verification token is issued |
| Brute force | `attempts` column, max 5, plus per-IP and per-email rate limits |
| Enumeration | `send-otp` returns an identical response whether or not the account exists; the owner gets a "signup attempt" email instead |
| Hand-off | A signed, stateless 15-minute token proves the OTP step to `create-account` |

Challenge rows have **no RLS policies at all**, so even a signed-in user cannot read them through
the public API — only the service role can.

## 5. Row Level Security

Enabled on all 8 tables in the `webvault` schema.

| Table | SELECT | INSERT | UPDATE | DELETE |
| --- | --- | --- | --- | --- |
| profiles | own | own | own | — (cascade from `auth.users`) |
| vault_keys | own | own | own | — |
| folders | own | own | own | own |
| vault_items | own | own | own (`WITH CHECK` blocks reassigning `user_id`) | own |
| user_preferences | own | own | own | — |
| email_notification_preferences | own | own | own | — |
| security_events | own | **no policy** | **no policy** | **no policy** |
| email_verification_challenges | **no policy** | **no policy** | **no policy** | **no policy** |

`anon` has no USAGE on the schema and no table privileges.

**Verified on the live database** (two users, real JWTs simulated via `request.jwt.claims`):

```
user A → items visible: 1 (own) · B's items visible: 0 · folders visible: 1 (own)
user A → UPDATE on B's item: 0 rows affected
user B → items visible: 1 (own) · A's item visible: 0 · A's folders visible: 0
```

## 6. Email

* Brevo transactional API only, never marketing campaigns.
* The API key is server-side only; no client bundle contains it.
* Retries on network errors, 429 and 5xx with exponential backoff; 4xx fails fast.
* Logs contain the Brevo message ID, masked recipient and template tag — never the body.
* Login notifications are deduplicated with a 10-minute window on `security_events`, so token
  refreshes and page reloads do not send email.
* Users can turn off login and password-change alerts in Settings → Security.

## 7. Application hardening

* Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`), zero errors.
* Zod validation on every route handler and form; unknown fields are stripped.
* Service-role code is isolated behind `import "server-only"`.
* No client-supplied user IDs are trusted: `requireUser` resolves the bearer token through
  `auth.getUser(token)`.
* CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy, restrictive permissions
  policy (see `next.config.mjs`).
* Errors return a generic message; details go to structured server logs.
* Deletion and other destructive actions require explicit confirmation; account deletion is
  irreversible and audited.

## 8. Honest gaps

1. **No MFA.** Supabase TOTP enrolment is not wired up.
2. **No vault recovery code.** A forgotten master password means permanent loss of vault contents.
   The setup screen states this before the vault is created.
3. **Card data.** Storing PANs (even encrypted) puts the deployment in PCI DSS scope. The card
   fields include a CVV field for parity with Bitwarden; **for a real deployment, do not store CVVs**
   — PCI DSS forbids retaining them after authorisation. Consider omitting that field entirely.
4. **Rate limits are per instance.** OTP guessing is bounded in the database, which is
   authoritative; generic limits would need a shared store.
5. **XSS while unlocked** would expose the in-memory vault key. This is inherent to browser-based
   password managers.
6. **No dependency-scanning CI.** Run `npm audit` before shipping; a `pnpm audit`/Dependabot setup
   is recommended.
