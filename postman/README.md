# Postman collection

`Aegis-Vault-API.postman_collection.json` — 20 requests, 6 folders, **no environment file required**.

## Import and run

1. Postman → **Import** → drop the JSON in.
2. Open the collection → **Run** (Collection Runner) → **Run Aegis Vault API**.

Nothing else. Every value is a collection variable with a working default, and any request whose
prerequisite is missing **skips itself with a console note** instead of failing the run.

## What runs with zero setup

* `GET /api/health` — configuration report, never exposes a secret
* `GET /api/health?deep=1` — asks Brevo whether the key and sender are valid
* `POST /api/auth/security-event` without a token → asserts `401`

## What needs two variables

Set `testEmail` (a real inbox you control) and optionally `testPassword`:

| Step | What happens |
| --- | --- |
| `Send verification code` | Brevo emails a 6-digit code |
| — | **Paste that code into `otpCode`** — email cannot be automated from Postman |
| `Verify OTP` | Captures `verificationToken` automatically |
| `Create account` | Creates the Supabase user; `409` is treated as "already exists" |
| `Login (Supabase)` | Captures `accessToken`, `refreshToken`, `userId` for every later request |

## What sends real email

`Send verification code`, `Notify login`, `Notify password changed`, `Forgot password`.
Brevo's free plan allows 300/day. Login alerts are deduplicated server-side for 10 minutes, so a
second run reports `notified=false` — that is the feature working, not a failure.

## What is destructive

`Delete account` runs **only** when you set `confirmDestructive` to `yes`. Everything else is
reversible; the RLS folder creates one dummy item and deletes it at the end.

## Row Level Security checks

Folder 5 talks to Supabase PostgREST directly as the signed-in user (`Accept-Profile: webvault`),
which is the only way to test the policies from outside the browser. The decisive assertion is
`RLS: cannot see another user's rows` — filtering for rows that are not yours must return `[]`.

## Using it as a deployment check

`Health` logs `version` and `commit`. If `commit` is missing, the deployment predates `e80714b`
and none of the fixes after that point are live.
