import { sendTransactionalEmail } from "@/lib/brevo/client";
import { welcomeEmail } from "@/lib/brevo/templates";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { HttpError, jsonOk, parseJson, route } from "@/lib/server/http";
import { readVerificationToken } from "@/lib/server/otp";
import { recordSecurityEvent } from "@/lib/server/security-events";
import { createAccountRequestSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Create the Supabase Auth user once the email has been proven.
 *
 * The account is created with the service role and `email_confirm: true`:
 * the OTP step already proved ownership of the address, so Supabase must not
 * send a second confirmation email of its own.
 *
 * Ordering matters. `user_preferences` and `email_notification_preferences`
 * both carry a foreign key to `profiles(id)`, so the profile row must be
 * committed *before* either of them is written. Doing all three in parallel
 * makes the outcome a race against PostgREST's connection pool and fails with
 * a foreign-key violation whenever the preferences win.
 */
export const POST = route(async (request: Request) => {
  const { email, password, verificationToken } = await parseJson(
    request,
    createAccountRequestSchema,
  );

  const ip = clientIp(request.headers);
  if (!rateLimit(`create:ip:${ip}`, 5, 60 * 60 * 1000).allowed) {
    throw new HttpError(429, "Too many signup attempts. Try again later.", "rate_limited");
  }

  const proof = readVerificationToken(verificationToken);
  if (!proof || proof.email !== email) {
    throw new HttpError(400, "Verify your email address again to continue.", "verification_required");
  }

  const admin = createAdminClient();

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { signup: "web-otp" },
  });

  if (createError || !created.user) {
    const message = createError?.message ?? "";
    if (/already|exists|registered/i.test(message)) {
      throw new HttpError(
        409,
        "An account with this email already exists. Try signing in instead.",
        "account_exists",
      );
    }
    console.error(
      JSON.stringify({ level: "error", scope: "create-account", event: "auth_failed", message }),
    );
    throw new HttpError(
      400,
      "We could not create your account. Check your details and try again.",
      "create_failed",
      { kind: "auth_admin", message },
    );
  }

  const userId = created.user.id;

  /** Remove the half-built account so the address can be retried. */
  const rollback = async (reason: string, detail: string) => {
    console.error(
      JSON.stringify({ level: "error", scope: "create-account", event: reason, message: detail }),
    );
    await admin.auth.admin.deleteUser(userId).catch(() => undefined);
    throw new HttpError(
      500,
      "We could not finish setting up your account. Please try again.",
      "setup_failed",
      { kind: reason, message: detail },
    );
  };

  // 1. Profile first — everything else references it.
  const profileResult = await admin
    .from("profiles")
    .upsert({ id: userId, email }, { onConflict: "id" });

  if (profileResult.error) {
    await rollback("profile_failed", profileResult.error.message);
    return jsonOk({ message: "unreachable" }, 500);
  }

  // 2. The two preference rows can run together: both now have a parent.
  const [prefsResult, notifyResult] = await Promise.all([
    admin.from("user_preferences").upsert({ user_id: userId }, { onConflict: "user_id" }),
    admin
      .from("email_notification_preferences")
      .upsert({ user_id: userId }, { onConflict: "user_id" }),
  ]);

  const prefsError = prefsResult.error ?? notifyResult.error;
  if (prefsError) {
    await rollback("preferences_failed", prefsError.message);
    return jsonOk({ message: "unreachable" }, 500);
  }

  await recordSecurityEvent(admin, {
    userId,
    type: "account_created",
    ip,
    userAgent: request.headers.get("user-agent") ?? undefined,
    metadata: { method: "email-otp" },
  });

  // Welcome email is best-effort: the account already exists, so a delivery
  // failure must not fail the signup.
  try {
    await sendTransactionalEmail({ to: email, ...welcomeEmail({ email }), tags: ["welcome"] });
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        scope: "create-account",
        event: "welcome_email_failed",
        message: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  return jsonOk({ message: "Account created. Sign in to continue." }, 201);
});
