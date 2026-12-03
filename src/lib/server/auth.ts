import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/** Read the caller's JWT and resolve it to a Supabase user. Never trust a body user id. */
export async function requireUser(
  request: Request,
  supabase: SupabaseClient,
): Promise<{ id: string; email: string }> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new UnauthorizedError();

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user?.email) throw new UnauthorizedError();

  return { id: data.user.id, email: data.user.email };
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Sign in to continue");
    this.name = "UnauthorizedError";
  }
}
