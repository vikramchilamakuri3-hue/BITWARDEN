"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";

let client: SupabaseClient | null = null;

/**
 * Browser Supabase client. Uses the publishable (anon) key only — every row is
 * protected by Row Level Security, never by client-side filtering.
 */
export function createClient(): SupabaseClient {
  if (client) return client;
  const env = publicEnv();
  client = createBrowserClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    db: { schema: env.NEXT_PUBLIC_DB_SCHEMA },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce",
    },
  });
  return client;
}
