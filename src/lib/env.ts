import { z } from "zod";

/**
 * Environment handling.
 *
 * Public values are read at build time by Next.js (NEXT_PUBLIC_*).
 * Everything else is read lazily on the server so a missing secret produces a
 * clear error at the call site instead of an undefined value deep in a request.
 */

const publicSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  NEXT_PUBLIC_DB_SCHEMA: z.string().default("webvault"),
});

const rawPublic = {
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_DB_SCHEMA: process.env.NEXT_PUBLIC_DB_SCHEMA ?? "webvault",
};

function parsePublic() {
  const parsed = publicSchema.safeParse(rawPublic);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(
      `Missing or invalid public environment variables: ${missing}. See .env.example.`,
    );
  }
  return parsed.data;
}

let cachedPublic: z.infer<typeof publicSchema> | null = null;

export function publicEnv() {
  if (!cachedPublic) cachedPublic = parsePublic();
  return cachedPublic;
}

/** Absolute URL helper — every redirect and email link goes through here. */
export function appUrl(path = ""): string {
  const base = publicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  if (!path) return base;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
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
  const parsed = serverSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    BREVO_API_KEY: process.env.BREVO_API_KEY,
    BREVO_SENDER_EMAIL: process.env.BREVO_SENDER_EMAIL,
    BREVO_SENDER_NAME: process.env.BREVO_SENDER_NAME,
    BREVO_REPLY_TO: process.env.BREVO_REPLY_TO || undefined,
  });
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(
      `Missing or invalid server environment variables: ${missing}. Set them in Vercel → Project → Settings → Environment Variables.`,
    );
  }
  cachedServer = parsed.data;
  return cachedServer;
}

export const isProduction = process.env.NODE_ENV === "production";
