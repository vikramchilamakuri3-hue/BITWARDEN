import { checkBrevo } from "@/lib/brevo/diagnostics";
import { jsonOk } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Liveness probe. Reports whether the deployment has the configuration it
 * needs, without ever echoing a secret.
 *
 * `/api/health?deep=1` additionally calls Brevo to verify the API key and the
 * sender — the two things that make "we could not deliver the verification
 * email" happen.
 *
 * `commit` tells you which build is actually serving traffic: if it does not
 * match the latest push, the deployment is stale and every other symptom is a
 * distraction.
 */
export async function GET(request: Request) {
  const configured = {
    appUrl: Boolean(process.env.NEXT_PUBLIC_APP_URL),
    supabaseUrl: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKey: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    serviceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    brevoApiKey: Boolean(process.env.BREVO_API_KEY),
    brevoSender: Boolean(process.env.BREVO_SENDER_EMAIL),
  };

  const ready = Object.values(configured).every(Boolean);
  const deep = new URL(request.url).searchParams.get("deep") === "1";

  return jsonOk({
    ok: ready,
    service: "aegis-vault",
    version: "1.1.0",
    commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
    branch: process.env.VERCEL_GIT_COMMIT_REF ?? "local",
    emailDebug: process.env.EMAIL_DEBUG === "1",
    configured,
    ...(deep ? { brevo: await checkBrevo() } : {}),
    time: new Date().toISOString(),
  });
}
