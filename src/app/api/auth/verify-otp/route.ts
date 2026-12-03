import "server-only";

import { clientIp, rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { HttpError, jsonOk, parseJson, route } from "@/lib/server/http";
import { issueVerificationToken, verifyOtpHash } from "@/lib/server/otp";
import { verifyOtpSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ATTEMPTS = 5;

/**
 * Verify the emailed code. Attempt counting is persisted on the challenge row,
 * so brute force is bounded even across serverless instances.
 */
export const POST = route(async (request: Request) => {
  const { email, code } = await parseJson(request, verifyOtpSchema);
  const ip = clientIp(request.headers);

  if (!rateLimit(`verify:ip:${ip}`, 20, 15 * 60 * 1000).allowed) {
    throw new HttpError(429, "Too many attempts from this network. Try again later.", "rate_limited");
  }
  if (!rateLimit(`verify:email:${email}`, 10, 15 * 60 * 1000).allowed) {
    throw new HttpError(429, "Too many attempts for this address. Request a new code later.", "rate_limited");
  }

  const admin = createAdminClient();

  const { data: challenge, error } = await admin
    .from("email_verification_challenges")
    .select("id, email, code_hash, expires_at, attempts, consumed_at")
    .eq("email", email)
    .is("consumed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error(JSON.stringify({ level: "error", scope: "verify-otp", event: "select_failed", message: error.message }));
    throw new HttpError(500, "We could not verify that code. Please try again.", "internal");
  }

  if (!challenge) {
    throw new HttpError(400, "That code has expired or was already used. Request a new one.", "otp_missing");
  }

  if (new Date(challenge.expires_at as string).getTime() < Date.now()) {
    throw new HttpError(400, "That code has expired. Request a new one.", "otp_expired");
  }

  if ((challenge.attempts as number) >= MAX_ATTEMPTS) {
    throw new HttpError(
      429,
      "Too many incorrect attempts for this code. Request a new one.",
      "otp_locked",
    );
  }

  const matches = verifyOtpHash(challenge.id as string, code, challenge.code_hash as string);

  if (!matches) {
    await admin
      .from("email_verification_challenges")
      .update({ attempts: (challenge.attempts as number) + 1 })
      .eq("id", challenge.id as string);
    throw new HttpError(400, "That code is not correct. Check the email and try again.", "otp_invalid");
  }

  // Single use: consume it before returning the token.
  const { error: consumeError } = await admin
    .from("email_verification_challenges")
    .update({ consumed_at: new Date().toISOString() })
    .eq("id", challenge.id as string)
    .is("consumed_at", null);

  if (consumeError) {
    throw new HttpError(500, "We could not complete verification. Please try again.", "internal");
  }

  return jsonOk({
    email,
    verificationToken: issueVerificationToken(email),
    message: "Email verified. Choose your account password.",
  });
});
