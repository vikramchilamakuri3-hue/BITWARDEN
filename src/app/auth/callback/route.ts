import { NextResponse } from "next/server";

import { createServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * OAuth/PKCE callback for Supabase Auth.
 *
 * Supabase redirects here after an email link (password recovery) is verified.
 * The code is exchanged for a session cookie, then the user is forwarded to the
 * requested page. `next` is constrained to an internal path to avoid open
 * redirects.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const nextParam = url.searchParams.get("next") ?? "/vault";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/vault";

  const supabase = createServerSupabase();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as "recovery" | "email" | "signup" | "invite" | "email_change",
    });
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }

  const failure = new URL("/login", url.origin);
  failure.searchParams.set("error", "link_expired");
  return NextResponse.redirect(failure);
}
