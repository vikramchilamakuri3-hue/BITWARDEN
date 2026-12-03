import "server-only";

import { serverEnv } from "@/lib/env";

/**
 * Brevo transactional email client.
 *
 * Docs: https://developers.brevo.com/reference/sendtransacemail
 * Only the transactional endpoint is used — never marketing campaigns.
 */

const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const MAX_ATTEMPTS = 3;

export interface EmailAttachment {
  name: string;
  content: string; // base64
}

export interface SendEmailInput {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
  tags?: string[];
  replyTo?: string;
}

export class EmailDeliveryError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  const head = local.slice(0, 2);
  return `${head}${"*".repeat(Math.max(local.length - 2, 1))}@${domain}`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Send one transactional email. Retries transient failures (network, 429, 5xx)
 * with exponential backoff; never retries 4xx other than 429.
 */
export async function sendTransactionalEmail(input: SendEmailInput): Promise<{ messageId: string }> {
  const env = serverEnv();

  const body = {
    sender: { email: env.BREVO_SENDER_EMAIL, name: env.BREVO_SENDER_NAME },
    to: [{ email: input.to, ...(input.toName ? { name: input.toName } : {}) }],
    subject: input.subject,
    htmlContent: input.html,
    textContent: input.text,
    ...(input.replyTo || env.BREVO_REPLY_TO
      ? { replyTo: { email: input.replyTo ?? env.BREVO_REPLY_TO } }
      : {}),
    ...(input.tags?.length ? { tags: input.tags } : {}),
  };

  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(BREVO_ENDPOINT, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "api-key": env.BREVO_API_KEY,
        },
        body: JSON.stringify(body),
        // Never let a slow provider hang a request handler.
        signal: AbortSignal.timeout(10_000),
      });

      if (response.ok) {
        const data = (await response.json()) as { messageId?: string };
        const messageId = data.messageId ?? "unknown";
        // Log delivery metadata only — never the message body or the recipient.
        console.info(
          JSON.stringify({
            level: "info",
            scope: "brevo",
            event: "sent",
            messageId,
            to: maskEmail(input.to),
            tags: input.tags ?? [],
          }),
        );
        return { messageId };
      }

      const retryable = response.status === 429 || response.status >= 500;
      const detail = await response.text().catch(() => "");

      // Surface Brevo's own reason in the server log: "sender not valid" and
      // "key not found" need different fixes, and the user-facing message is
      // deliberately generic.
      let providerMessage = detail.slice(0, 300);
      try {
        const parsed = JSON.parse(detail) as { message?: string; code?: string };
        providerMessage = parsed.message ?? parsed.code ?? providerMessage;
      } catch {
        // Not JSON — keep the raw text.
      }

      console.error(
        JSON.stringify({
          level: "error",
          scope: "brevo",
          event: "rejected",
          status: response.status,
          providerMessage,
          sender: env.BREVO_SENDER_EMAIL,
          retryable,
        }),
      );

      lastError = new EmailDeliveryError(
        `Brevo responded ${response.status}: ${providerMessage}`,
        response.status,
        detail.slice(0, 300),
      );

      if (!retryable) break;
    } catch (error) {
      lastError = error;
    }

    if (attempt < MAX_ATTEMPTS) await sleep(250 * 2 ** (attempt - 1));
  }

  console.error(
    JSON.stringify({
      level: "error",
      scope: "brevo",
      event: "failed",
      to: maskEmail(input.to),
      tags: input.tags ?? [],
      error: lastError instanceof Error ? lastError.message : String(lastError),
    }),
  );

  throw lastError instanceof EmailDeliveryError
    ? lastError
    : new EmailDeliveryError("Email delivery failed", undefined, lastError);
}
