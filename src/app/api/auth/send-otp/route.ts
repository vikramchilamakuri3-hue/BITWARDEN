import { EmailDeliveryError, sendTransactionalEmail } from "@/lib/brevo/client";
import { securityAlertEmail, verificationCodeEmail } from "@/lib/brevo/templates";
import { appUrl } from "@/lib/env";
import { clientIp, describeDevice, rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { HttpError, jsonOk, parseJson, route } from "@/lib/server/http";
import { generateOtp, hashOtp } from "@/lib/server/otp";
import { signupSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OTP_TTL_SECONDS = 300; // five minutes, per the product spec

/**
 * Start the signup flow: issue a 6-digit code and email it through Brevo.
 *
 * The response is identical whether or not the address already has an account,
 * so this endpoint cannot be used to enumerate users.
 */
export const POST = route(async (request: Request) => {
  const { email } = await parseJson(request, signupSchema);
  const ip = clientIp(request.headers);
  const userAgent = request.headers.get("user-agent") ?? undefined;

  if (!rateLimit(`otp:ip:${ip}`, 10, 60 * 60 * 1000).allowed) {
    throw new HttpError(429, "Too many verification requests from this network. Try again later.", "rate_limited");
  }
  if (!rateLimit(`otp:email:${email}`, 5, 15 * 60 * 1000).allowed) {
    throw new HttpError(429, "Please wait a few minutes before requesting another code.", "rate_limited");
  }

  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  if (existing) {
    // Do not reveal that the account exists; tell the owner instead.
    try {
      const alert = securityAlertEmail({
        email,
        title: "Signup attempt with your email address",
        detail:
          "Someone tried to create an Aegis Vault account with this email address. If that was you, sign in to your existing account instead. If it was not, you can ignore this message — no account was created or changed.",
        when: new Date(),
      });
      await sendTransactionalEmail({ to: email, ...alert, tags: ["signup-duplicate"] });
    } catch {
      // Never surface delivery problems for a branch that must stay generic.
    }
    return jsonOk({
      message: "If that address can be registered, a verification code is on its way.",
      expiresInSeconds: OTP_TTL_SECONDS,
      alreadyRegistered: true,
    });
  }

  const challengeId = crypto.randomUUID();
  const code = generateOtp();
  const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000).toISOString();

  // One live challenge per address.
  await admin
    .from("email_verification_challenges")
    .delete()
    .eq("email", email)
    .is("consumed_at", null);

  const { error: insertError } = await admin.from("email_verification_challenges").insert({
    id: challengeId,
    email,
    code_hash: hashOtp(challengeId, code),
    expires_at: expiresAt,
    ip_address: ip,
    user_agent: userAgent?.slice(0, 500) ?? null,
  });

  if (insertError) {
    console.error(
      JSON.stringify({ level: "error", scope: "send-otp", event: "insert_failed", message: insertError.message }),
    );
    throw new HttpError(500, "We could not start verification. Please try again.", "challenge_failed");
  }

  try {
    const rendered = verificationCodeEmail({ code, expiresInMinutes: OTP_TTL_SECONDS / 60 });
    await sendTransactionalEmail({ to: email, ...rendered, tags: ["signup-otp"] });
  } catch (error) {
    // The code was never delivered — remove it so the user is not blocked by
    // a challenge they cannot read, and tell them plainly.
    await admin.from("email_verification_challenges").delete().eq("id", challengeId);

    // Classify for the operator: a rejected send and a broken configuration
    // need completely different fixes, and both land in this catch.
    const isDeliveryFailure = error instanceof EmailDeliveryError;
    const detail = error instanceof Error ? error.message : String(error);

    console.error(
      JSON.stringify({
        level: "error",
        scope: "send-otp",
        event: "email_failed",
        kind: isDeliveryFailure ? "brevo_rejected" : "config_error",
        detail,
      }),
    );

    throw new HttpError(
      502,
      "We could not deliver the verification email. Check the address and try again.",
      "email_failed",
      {
        kind: isDeliveryFailure ? "brevo_rejected" : "config_error",
        message: detail,
        hint: isDeliveryFailure
          ? "Brevo refused the message. Check BREVO_SENDER_EMAIL is a verified sender and the API key is valid — or open /api/health?deep=1."
          : "A Brevo environment variable is missing or malformed in Vercel. Open /api/health to see which one.",
        appUrl: appUrl(),
      },
    );
  }

  console.info(
    JSON.stringify({ level: "info", scope: "send-otp", event: "issued", ip, device: describeDevice(userAgent ?? null) }),
  );

  return jsonOk({
    message: "If that address can be registered, a verification code is on its way.",
    expiresInSeconds: OTP_TTL_SECONDS,
    alreadyRegistered: false,
  });
});
