import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { createAnonClient } from "@/lib/supabase/anon";
import { requireUser, UnauthorizedError } from "@/lib/server/auth";
import { HttpError, jsonOk, route } from "@/lib/server/http";
import { recordSecurityEvent, type SecurityEventType } from "@/lib/server/security-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Only vault-lifecycle events may be reported by the client. */
const ALLOWED: ReadonlySet<SecurityEventType> = new Set([
  "master_password_set",
  "master_password_changed",
  "vault_locked",
]);

export const POST = route(async (request: Request) => {
  let user: { id: string; email: string };
  try {
    user = await requireUser(request, createAnonClient());
  } catch (error) {
    if (error instanceof UnauthorizedError) throw new HttpError(401, "Sign in to continue", "unauthorized");
    throw error;
  }

  let type = "";
  try {
    const body = (await request.json()) as { type?: string };
    type = body.type ?? "";
  } catch {
    throw new HttpError(400, "Invalid body", "invalid_json");
  }

  if (!ALLOWED.has(type as SecurityEventType)) {
    throw new HttpError(400, "Unsupported event type", "invalid_type");
  }

  await recordSecurityEvent(createAdminClient(), {
    userId: user.id,
    type: type as SecurityEventType,
    ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
    userAgent: request.headers.get("user-agent") ?? undefined,
  });

  return jsonOk({ recorded: true });
});
