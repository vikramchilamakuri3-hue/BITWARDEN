import "server-only";

import type { AdminClient } from "@/lib/supabase/admin";

export type SecurityEventType =
  | "account_created"
  | "login_success"
  | "login_failed"
  | "password_changed"
  | "password_reset_requested"
  | "password_reset_completed"
  | "master_password_set"
  | "master_password_changed"
  | "vault_locked"
  | "otp_sent"
  | "otp_failed"
  | "account_deletion_requested"
  | "email_changed";

/**
 * Append-only audit log. Written with the service role only — clients have a
 * SELECT policy and no INSERT policy, so entries cannot be forged.
 */
export async function recordSecurityEvent(
  admin: AdminClient,
  input: {
    userId: string;
    type: SecurityEventType;
    metadata?: Record<string, unknown>;
    ip?: string;
    userAgent?: string;
  },
): Promise<void> {
  try {
    const { error } = await admin.from("security_events").insert({
      user_id: input.userId,
      event_type: input.type,
      event_metadata: input.metadata ?? {},
      ip_address: input.ip ?? null,
      user_agent: input.userAgent?.slice(0, 500) ?? null,
    });
    if (error) throw error;
  } catch (error) {
    // Auditing must never break the user-facing operation.
    console.error(
      JSON.stringify({
        level: "error",
        scope: "security-events",
        event: "insert_failed",
        type: input.type,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
  }
}

export interface NotificationPrefs {
  login_alerts: boolean;
  password_change_alerts: boolean;
  security_alerts: boolean;
}

const DEFAULT_PREFS: NotificationPrefs = {
  login_alerts: true,
  password_change_alerts: true,
  security_alerts: true,
};

export async function getNotificationPrefs(
  admin: AdminClient,
  userId: string,
): Promise<NotificationPrefs> {
  const { data, error } = await admin
    .from("email_notification_preferences")
    .select("login_alerts, password_change_alerts, security_alerts")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) return DEFAULT_PREFS;
  return data as NotificationPrefs;
}
