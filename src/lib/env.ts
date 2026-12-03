import { z } from "zod";

/**
 * Environment handling.
 *
 * Public values are read at build time by Next.js (NEXT_PUBLIC_*).
 *
 * Two rules learned the hard way:
 *   1. Nothing here may throw during `next build`. A missing variable is a
 *      runtime configuration problem, not a compile error — the build must
 *      still produce a deployable artefact so /api/health can explain what is
 *      wrong.
 *   2. There is no localhost fallback in a production build. If the URL is not
 *      configured we fall back to Vercel's own deployment hostname.
 */

const supabaseSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  NEXT_PUBLIC_DB_SCHEMA: z.string().default("webvault"),
});

/**
 * Resolve the public origin, in priority order:
 *   1. NEXT_PUBLIC_APP_URL (the intended production domain)
 *   2. Vercel's production hostname, injected at build time
 *   3. Vercel's per-deployment hostname (preview builds)
 *   4. Empty string — only ever in a non-production build
 */
function resolveAppUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");

  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim();
  if (vercelHost) return `https://${vercelHost.replace(/\/+$/, "")}`;

  if (process.env.NODE_ENV !== "production") return "http://localhost:3000";

  return "";
}

let cachedAppUrl: string | null = null;

/** The deployed origin, without a trailing slash. May be "" if unconfigured. */
export function appBaseUrl(): string {
  if (cachedAppUrl === null) {
    cachedAppUrl = resolveAppUrl();
    if (!cachedAppUrl && process.env.NODE_ENV === "production") {
      console.warn(
        "[env] NEXT_PUBLIC_APP_URL is not set and Vercel did not provide a hostname. " +
          "Absolute links (email, redirects) will be relative until it is configured.",
      );
    }
  }
  return cachedAppUrl;
}

/** Absolute URL helper — every redirect and email link goes through here. */
export function appUrl(path = ""): string {
  const base = appBaseUrl();
  const suffix = path ? (path.startsWith("/") ? path : `/${path}`) : "";
  return `${base}${suffix}`;
}

export interface PublicEnv {
  NEXT_PUBLIC_SUPABASE_URL: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY: string;
  NEXT_PUBLIC_DB_SCHEMA: string;
}

/**
 * Supabase connection settings. Throws only when actually used, so an
 * unconfigured deployment still builds and can report its state via /api/health.
 */
export function publicEnv(): PublicEnv {
  const parsed = supabaseSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_DB_SCHEMA: process.env.NEXT_PUBLIC_DB_SCHEMA ?? "webvault",
  });

  if (!parsed.success) {
    const missing = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(
      `Missing or invalid Supabase configuration: ${missing}. ` +
        "Set them in Vercel → Project → Settings → Environment Variables, then redeploy.",
    );
  }

  return parsed.data;
}

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  BREVO_API_KEY: z.string().min(10),
  BREVO_SENDER_EMAIL: z.string().email(),
  BREVO_SENDER_NAME: z.string().min(1),
  BREVO_REPLY_TO: z.string().email().optional(),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cachedServer: ServerEnv | null = null;

export function serverEnv(): ServerEnv {
  if (cachedServer) return cachedServer;
  // BREVO_REPLY_TO is optional: an invalid value must not disable every other
  // email setting, so it is validated on its own and dropped if unusable.
  const rawReplyTo = process.env.BREVO_REPLY_TO?.trim();
  const replyTo = z.string().email().safeParse(rawReplyTo);
  if (rawReplyTo && !replyTo.success) {
    console.warn(
      `[env] BREVO_REPLY_TO is not a valid email address ("${rawReplyTo}"); ignoring it. ` +
        "Replies will go to the sender address instead.",
    );
  }

  const parsed = serverSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    BREVO_API_KEY: process.env.BREVO_API_KEY,
    BREVO_SENDER_EMAIL: process.env.BREVO_SENDER_EMAIL,
    BREVO_SENDER_NAME: process.env.BREVO_SENDER_NAME,
    BREVO_REPLY_TO: replyTo.success ? replyTo.data : undefined,
  });
  if (!parsed.success) {
    const missing = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(
      `Missing or invalid server environment variables: ${missing}. ` +
        "Set them in Vercel → Project → Settings → Environment Variables.",
    );
  }
  cachedServer = parsed.data;
  return cachedServer;
}

export const isProduction = process.env.NODE_ENV === "production";
