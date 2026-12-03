import "server-only";

import { sendTransactionalEmail } from "@/lib/brevo/client";
import { passwordChangedEmail } from "@/lib/brevo/templates";
import { clientIp } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAnonClient } from "@/lib/supabase/anon";
import { requireUser, UnauthorizedError } from "@/lib/server/auth";
import { HttpError, jsonOk, route } from "@/lib/server/http";
import { getNotificationPrefs, recordSecurityEvent } from "@/lib/server/security-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Security notification after an account password change or reset. */
export const POST = route(async (request: Request) => {
  const ip = clientIp(request.headers);
  const userAgent = request.headers.get("user-agent") ?? undefined;

  let user: { id: string; email: string };
  try {
    user = await requireUser(request, createAnonClient());
  } catch (error) {
    if (error instanceof UnauthorizedError) throw new HttpError(401, "Sign in to continue", "unauthorized");
    throw error;
  }

  let kind: "changed" | "reset" = "changed";
  try {
    const body = (await request.json()) as { kind?: string };
    if (body.kind === "reset") kind = "reset";
  } catch {
    // Body is optional.
  }

  const admin = createAdminClient();

  await recordSecurityEvent(admin, {
    userId: user.id,
    type: kind === "reset" ? "password_reset_completed" : "password_changed",
    ip,
    userAgent,
  });

  const prefs = await getNotificationPrefs(admin, user.id);
  if (!prefs.password_change_alerts) {
    return jsonOk({ notified: false, reason: "disabled_by_user" });
  }

  try {
    const rendered = passwordChangedEmail({ email: user.email, when: new Date() });
    await sendTransactionalEmail({ to: user.email, ...rendered, tags: ["password-changed"] });
    return jsonOk({ notified: true });
  } catch {
    return jsonOk({ notified: false, reason: "delivery_failed" });
  }
});
