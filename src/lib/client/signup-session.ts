"use client";

/**
 * The signup flow spans three pages (email → code → password). The verified
 * email and the short-lived verification token travel in sessionStorage:
 * never in a URL, so they cannot leak through history, referrers or logs.
 */

const KEY = "aegis.signup";

export interface SignupSession {
  email: string;
  verificationToken?: string;
  sentAt: number;
}

export function readSignupSession(): SignupSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SignupSession;
    if (!parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeSignupSession(session: SignupSession): void {
  window.sessionStorage.setItem(KEY, JSON.stringify(session));
}

export function patchSignupSession(patch: Partial<SignupSession>): void {
  const current = readSignupSession();
  if (!current) return;
  writeSignupSession({ ...current, ...patch });
}

export function clearSignupSession(): void {
  window.sessionStorage.removeItem(KEY);
}
