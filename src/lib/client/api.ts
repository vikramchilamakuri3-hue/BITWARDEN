"use client";

/** Small fetch helper for our own route handlers. */

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    /** Operator detail, only present when the server runs with EMAIL_DEBUG=1. */
    readonly debug?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export async function postJson<T>(
  path: string,
  body: unknown,
  options: { accessToken?: string; signal?: AbortSignal } = {},
): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(options.accessToken ? { authorization: `Bearer ${options.accessToken}` } : {}),
    },
    body: JSON.stringify(body ?? {}),
    signal: options.signal,
  });

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const record = (payload ?? {}) as {
      error?: string;
      code?: string;
      debug?: Record<string, unknown>;
    };
    throw new ApiRequestError(
      record.error ?? "Something went wrong. Please try again.",
      response.status,
      record.code,
      record.debug,
    );
  }

  return payload as T;
}

/** Map Supabase auth errors to plain language. */
export function friendlyAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) return "Incorrect email or password.";
  if (lower.includes("email not confirmed")) return "Verify your email address before signing in.";
  if (lower.includes("rate limit") || lower.includes("too many"))
    return "Too many attempts. Please wait a moment and try again.";
  if (lower.includes("password should be")) return "That password is not strong enough.";
  if (lower.includes("user not found")) return "Incorrect email or password.";
  if (lower.includes("network")) return "Network problem. Check your connection and try again.";
  return message;
}
