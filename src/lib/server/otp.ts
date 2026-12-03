import "server-only";

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import { serverEnv } from "@/lib/env";

/**
 * OTP generation/hashing and short-lived verification tokens.
 *
 * - Codes are 6 digits from a CSPRNG (`randomInt` is rejection-sampled).
 * - Only an HMAC of the code is stored; the plaintext code exists in memory
 *   long enough to render the email.
 * - The HMAC key is the service-role key, which never leaves the server. It
 *   acts as a pepper, so a leaked challenge row cannot be brute-forced offline
 *   without also leaking the service key.
 */

const TOKEN_TTL_MS = 15 * 60 * 1000;

function pepper(): string {
  return serverEnv().SUPABASE_SERVICE_ROLE_KEY;
}

export function generateOtp(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashOtp(challengeId: string, code: string): string {
  return createHmac("sha256", pepper()).update(`${challengeId}:${code}`).digest("hex");
}

export function verifyOtpHash(challengeId: string, code: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashOtp(challengeId, code), "hex");
  let expected: Buffer;
  try {
    expected = Buffer.from(expectedHex, "hex");
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

// --------------------------------------------------------------------------- //
// Verification token: proof that this browser passed the OTP step.
// Stateless (signed, not stored) so it survives a serverless cold start.
// --------------------------------------------------------------------------- //
export interface VerificationPayload {
  email: string;
  exp: number;
}

function sign(data: string): string {
  return createHmac("sha256", pepper()).update(data).digest("base64url");
}

export function issueVerificationToken(email: string): string {
  const payload: VerificationPayload = { email, exp: Date.now() + TOKEN_TTL_MS };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readVerificationToken(token: string): VerificationPayload | null {
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;

  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as VerificationPayload;
    if (typeof payload.email !== "string" || typeof payload.exp !== "number") return null;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}
