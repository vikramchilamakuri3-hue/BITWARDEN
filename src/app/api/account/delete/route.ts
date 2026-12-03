import "server-only";

import { z } from "zod";

import { sendTransactionalEmail } from "@/lib/brevo/client";
import { accountDeletionEmail } from "@/lib/brevo/templates";
import { clientIp } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAnonClient } from "@/lib/supabase/anon";
import { requireUser, UnauthorizedError } from "@/lib/server/auth";
import { HttpError, jsonOk, parseJson, route } from "@/lib/server/http";
import { recordSecurityEvent } from "@/lib/server/security-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  confirmation: z.literal("DELETE MY ACCOUNT", {
    errorMap: () => ({ message: 'Type "DELETE MY ACCOUNT" to confirm' }),
  }),
});

/**
 * Irreversible account deletion.
 *
 * Deleting the auth user cascades through profiles → vault_keys, vault_items,
 * folders, preferences, security events. Because the vault is encrypted with a
 * key we never hold, the ciphertext is unreadable even before deletion — this
 * removes it entirely.
 */
export const POST = route(async (request: Request) => {
  let user: { id: string; email: string };
  try {
    user = await requireUser(request, createAnonClient());
  } catch (error) {
    if (error instanceof UnauthorizedError) throw new HttpError(401, "Sign in to continue", "unauthorized");
    throw error;
  }

  await parseJson(request, bodySchema);

  const admin = createAdminClient();

  await recordSecurityEvent(admin, {
    userId: user.id,
    type: "account_deletion_requested",
    ip: clientIp(request.headers),
    userAgent: request.headers.get("user-agent") ?? undefined,
  });

  // Notify before the address is released, while we still know it.
  try {
    await sendTransactionalEmail({
      to: user.email,
      ...accountDeletionEmail({ email: user.email, when: new Date() }),
      tags: ["account-deletion"],
    });
  } catch {
    // Deletion proceeds regardless.
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error(
      JSON.stringify({ level: "error", scope: "account-delete", event: "failed", message: error.message }),
    );
    throw new HttpError(500, "We could not delete the account. Please contact support.", "delete_failed");
  }

  return jsonOk({ message: "Account deleted" });
});
