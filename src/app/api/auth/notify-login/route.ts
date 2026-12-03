import "server-only";

import { sendTransactionalEmail } from "@/lib/brevo/client";
import { loginNotificationEmail } from "@/lib/brevo/templates";
import { clientIp, describeDevice, rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAnonClient } from "@/lib/supabase/anon";
import { requireUser, UnauthorizedError } from "@/lib/server/auth";
import { HttpError, jsonOk, route } from "@/lib/server/http";
import { getNotificationPrefs, recordSecurityEvent } from "@/lib/server/security-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEDUPE_WINDOW_MS = 10 * 60 * 1000;

/**
 * Called by the client immediately after a successful password sign-in.
 *
 * Duplicate protection: Supabase refreshes tokens silently, and a page reload
 * triggers another session read. A login event inside the last ten minutes
 * means this is the same sign-in, so nothing is sent.
 */
export const POST = route(async (request: Request) => {
  const ip = clientIp(request.headers);
  const userAgent = request.headers.get("user-agent") ?? null;

  let user: { id: string; email: string };
  try {
    user = await requireUser(request, createAnonClient());
  } catch (error) {
    if (error instanceof UnauthorizedError) throw new HttpError(401, "Sign in to continue", "unauthorized");
    throw error;
  }

  if (!rateLimit(`login-notify:${user.id}`, 3, 15 * 60 * 1000).allowed) {
    return jsonOk({ notified: false, reason: "rate_limited" });
  }

  const admin = createAdminClient();

  const { data: recent } = await admin
    .from("security_events")
    .select("id, created_at")
    .eq("user_id", user.id)
    .eq("event_type", "login_success")
    .gte("created_at", new Date(Date.now() - DEDUPE_WINDOW_MS).toISOString())
    .limit(1);

  if (recent && recent.length > 0) {
    return jsonOk({ notified: false, reason: "duplicate" });
  }

  await recordSecurityEvent(admin, {
    userId: user.id,
    type: "login_success",
    ip,
    userAgent: userAgent ?? undefined,
    metadata: { device: describeDevice(userAgent) },
  });

  const prefs = await getNotificationPrefs(admin, user.id);
  if (!prefs.login_alerts) {
    return jsonOk({ notified: false, reason: "disabled_by_user" });
  }

  try {
    const rendered = loginNotificationEmail({
      email: user.email,
      when: new Date(),
      device: describeDevice(userAgent),
      ip,
    });
    await sendTransactionalEmail({ to: user.email, ...rendered, tags: ["login-alert"] });
    return jsonOk({ notified: true });
  } catch {
    // The sign-in itself already succeeded; never fail it because of email.
    return jsonOk({ notified: false, reason: "delivery_failed" });
  }
});
