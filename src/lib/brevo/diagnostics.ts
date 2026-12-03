import "server-only";

import { serverEnv } from "@/lib/env";

/**
 * Live diagnostics for the Brevo configuration.
 *
 * Exists because "we could not deliver the email" is deliberately vague to the
 * end user, while the operator needs to know whether the API key is valid and
 * whether the configured sender is actually verified.
 *
 * Never returns the API key — only status codes and Brevo's own message.
 */

const BREVO_BASE = "https://api.brevo.com/v3";

export interface BrevoDiagnostics {
  keyValid: boolean;
  configuredSender: string | null;
  senderVerified: boolean;
  availableSenders: string[];
  accountEmail: string | null;
  status?: number;
  message?: string;
  hint?: string;
}

function brevoMessage(body: string): string {
  try {
    const parsed = JSON.parse(body) as { message?: string; code?: string; error?: string };
    return parsed.message ?? parsed.error ?? parsed.code ?? body.slice(0, 200);
  } catch {
    return body.slice(0, 200) || "no response body";
  }
}

function hintFor(status: number, message: string): string {
  const lower = message.toLowerCase();
  if (status === 401 || lower.includes("key not found") || lower.includes("unauthorized")) {
    return "BREVO_API_KEY is wrong, revoked, or restricted to specific IPs. Create a new v3 key in Brevo → SMTP & API → API Keys (leave IP restriction empty).";
  }
  if (lower.includes("not valid") || lower.includes("not verified") || lower.includes("sender")) {
    return "BREVO_SENDER_EMAIL must match a verified sender exactly (Brevo → Senders & IP). Verify the domain or the address, then redeploy.";
  }
  if (status === 403) {
    return "The Brevo account may not be activated yet, or the key lacks the transactional permission.";
  }
  if (status === 429) {
    return "Brevo rate or daily quota reached (free plan: 300 emails/day).";
  }
  return "Check Brevo → Transactional → Logs for the rejection reason.";
}

export async function checkBrevo(): Promise<BrevoDiagnostics> {
  let env;
  try {
    env = serverEnv();
  } catch (error) {
    return {
      keyValid: false,
      configuredSender: null,
      senderVerified: false,
      availableSenders: [],
      accountEmail: null,
      message: error instanceof Error ? error.message : "Server environment is incomplete",
      hint: "One or more Brevo variables are missing or malformed in Vercel → Settings → Environment Variables. Redeploy after adding them.",
    };
  }

  const headers = { accept: "application/json", "api-key": env.BREVO_API_KEY };

  try {
    const accountRes = await fetch(`${BREVO_BASE}/account`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });

    if (!accountRes.ok) {
      const body = await accountRes.text().catch(() => "");
      const message = brevoMessage(body);
      return {
        keyValid: false,
        configuredSender: env.BREVO_SENDER_EMAIL,
        senderVerified: false,
        availableSenders: [],
        accountEmail: null,
        status: accountRes.status,
        message,
        hint: hintFor(accountRes.status, message),
      };
    }

    const account = (await accountRes.json()) as { email?: string };

    const sendersRes = await fetch(`${BREVO_BASE}/senders`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });

    const senders = sendersRes.ok
      ? ((await sendersRes.json()) as { senders?: Array<{ email?: string; active?: boolean }> }).senders ?? []
      : [];

    const wanted = env.BREVO_SENDER_EMAIL.toLowerCase();
    const match = senders.find((sender) => (sender.email ?? "").toLowerCase() === wanted);
    const available = senders.map((sender) => sender.email ?? "").filter(Boolean);

    return {
      keyValid: true,
      configuredSender: env.BREVO_SENDER_EMAIL,
      senderVerified: Boolean(match?.active),
      availableSenders: available,
      accountEmail: account.email ?? null,
      ...(match?.active
        ? {}
        : {
            status: 400,
            message: match
              ? `${env.BREVO_SENDER_EMAIL} exists in Brevo but is not active/verified`
              : `${env.BREVO_SENDER_EMAIL} is not one of your Brevo senders`,
            hint:
              available.length > 0
                ? `Use one of your verified senders instead: ${available.join(", ")}`
                : "Add and verify a sender in Brevo → Senders & IP.",
          }),
    };
  } catch (error) {
    return {
      keyValid: false,
      configuredSender: env.BREVO_SENDER_EMAIL,
      senderVerified: false,
      availableSenders: [],
      accountEmail: null,
      message: error instanceof Error ? error.message : "Brevo request failed",
      hint: "Could not reach api.brevo.com from this deployment.",
    };
  }
}
