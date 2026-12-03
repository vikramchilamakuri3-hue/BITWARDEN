import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { publicEnv, serverEnv } from "@/lib/env";

/**
 * Service-role client. Server only — this key bypasses Row Level Security, so
 * it must never be imported into a Client Component or sent to the browser.
 *
 * Used for: creating the auth user after OTP verification, OTP challenge
 * records, security events and notification bookkeeping.
 *
 * The type is deliberately loose (`Database = any`): these helpers operate on
 * several tables and the schema lives in `webvault`, not the default `public`.
 */
export type AdminClient = SupabaseClient<any, "public", any>;

let admin: AdminClient | null = null;

export function createAdminClient(): AdminClient {
  if (admin) return admin;
  const env = publicEnv();
  const secret = serverEnv();
  admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, secret.SUPABASE_SERVICE_ROLE_KEY, {
    db: { schema: env.NEXT_PUBLIC_DB_SCHEMA },
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  }) as unknown as AdminClient;
  return admin;
}
