import type { NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse } from "next/server";

import { publicEnv } from "@/lib/env";

/**
 * Session refresh + route protection.
 *
 * Middleware runs on every request, so it must never throw: one missing
 * environment variable used to take the whole site down with
 * 500 MIDDLEWARE_INVOCATION_FAILED, including the pages that would explain what
 * was wrong. If configuration is absent or Supabase is unreachable we degrade:
 * public pages still render, vault routes fall back to the login screen, and
 * /api/health (excluded from this matcher) reports what is missing.
 */
export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  try {
    const env = publicEnv();

    let response = NextResponse.next({ request });

    const supabase = createServerClient(
      env.NEXT_PUBLIC_SUPABASE_URL,
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
            for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
            response = NextResponse.next({ request });
            for (const { name, value, options } of cookiesToSet) {
              response.cookies.set(name, value, options);
            }
          },
        },
      },
    );

    const {
      data: { user },
    } = await supabase.auth.getUser();

    // Signed-in users should not sit on the auth screens.
    const authRoutes = ["/login", "/signup", "/verify-email", "/create-password", "/forgot-password"];
    if (user && authRoutes.includes(pathname)) {
      return NextResponse.redirect(new URL("/vault", request.url));
    }

    if (pathname.startsWith("/vault") && !user) {
      const redirectUrl = new URL("/login", request.url);
      redirectUrl.searchParams.set("next", `${pathname}${search}`);
      return NextResponse.redirect(redirectUrl);
    }

    return response;
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        scope: "middleware",
        event: "degraded",
        path: pathname,
        message: error instanceof Error ? error.message : String(error),
      }),
    );

    // Never expose vault routes when the session cannot be checked.
    if (pathname.startsWith("/vault")) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    return NextResponse.next({ request });
  }
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/health|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
