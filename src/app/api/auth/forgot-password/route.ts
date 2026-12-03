import "server-only";

import { sendTransactionalEmail } from "@/lib/brevo/client";
import { passwordResetEmail } from "@/lib/brevo/templates";
import { appUrl } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { jsonOk, parseJson, route } from "@/lib/server/http";
import { recordSecurityEvent } from "@/lib/server/security-events";
import { forgotPasswordSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GENERIC_MESSAGE =
  "If an account exists for that address, a password reset link is on its way.";

/**
 * Password reset.
 *
 * Supabase generates a signed recovery link (never sent by Supabase itself),
 * and Brevo delivers it inside our own branded template. The link lands on
 * /auth/callback, which exchanges the code for a session and forwards to
 * /reset-password.
 */
export const POST = route(async (request: Request) => {
  const { email } = await parseJson(request, forgotPasswordSchema);
  const ip = clientIp(request.headers);

  if (!rateLimit(`forgot:ip:${ip}`, 8, 15 * 60 * 1000).allowed) {
    return jsonOk({ message: GENERIC_MESSAGE });
  }
  if (!rateLimit(`forgot:email:${email}`, 3, 15 * 60 * 1000).allowed) {
    return jsonOk({ message: GENERIC_MESSAGE });
  }

  const admin = createAdminClient();

  const { data: profile } = await admin
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  if (profile) {
    const { data: link, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: appUrl("/auth/callback?next=/reset-password") },
    });

    const actionLink = link?.properties?.action_link;

    if (error || !actionLink) {
      console.error(
        JSON.stringify({
          level: "error",
          scope: "forgot-password",
          event: "link_failed",
          message: error?.message ?? "no action link",
        }),
      );
    } else {
      try {
        const rendered = passwordResetEmail({ email, resetUrl: actionLink });
        await sendTransactionalEmail({ to: email, ...rendered, tags: ["password-reset"] });
      } catch (mailError) {
        console.error(
          JSON.stringify({
            level: "error",
            scope: "forgot-password",
            event: "email_failed",
            message: mailError instanceof Error ? mailError.message : String(mailError),
          }),
        );
      }
    }

    await recordSecurityEvent(admin, {
      userId: profile.id as string,
      type: "password_reset_requested",
      ip,
      userAgent: request.headers.get("user-agent") ?? undefined,
    });
  }

  // Always the same answer — this endpoint must not reveal which emails exist.
  return jsonOk({ message: GENERIC_MESSAGE });
});
