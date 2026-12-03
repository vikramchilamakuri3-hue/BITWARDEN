import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";

let anon: SupabaseClient | null = null;

/**
 * Plain anon client without cookie handling. Used server-side to verify a
 * bearer token (`auth.getUser(token)`) — the publishable key cannot read data
 * on its own because RLS requires a user JWT.
 */
export function createAnonClient(): SupabaseClient {
  if (anon) return anon;
  const env = publicEnv();
  anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  return anon;
}
