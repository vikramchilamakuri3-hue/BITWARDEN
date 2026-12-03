/**
 * Local-only security analysis. Runs after decryption, in the browser.
 * Nothing here ever leaves the device — no telemetry, no analytics.
 */

import type { DecryptedItem } from "../types";
import { estimateStrength } from "./generator";

const STALE_DAYS = 365;

export interface ReuseGroup {
  fingerprint: string;
  items: DecryptedItem[];
}

export interface OldPasswordEntry {
  item: DecryptedItem;
  days: number;
}

export interface SecurityReport {
  score: number;
  grade: "Critical" | "At risk" | "Fair" | "Good" | "Excellent";
  totalLogins: number;
  healthy: number;
  weak: DecryptedItem[];
  reused: ReuseGroup[];
  reusedItemCount: number;
  duplicates: Array<{ label: string; items: DecryptedItem[] }>;
  old: OldPasswordEntry[];
  missingUrl: DecryptedItem[];
  recommendations: Array<{ id: string; title: string; detail: string; severity: "high" | "medium" | "low" }>;
}

function fingerprint(password: string): string {
  // Non-reversible digest for grouping only; the plaintext never leaves memory.
  let hash = 2166136261;
  for (let i = 0; i < password.length; i += 1) {
    hash ^= password.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function analyseVault(items: DecryptedItem[], now = Date.now()): SecurityReport {
  const logins = items.filter((item) => item.itemType === "login" && item.password);

  const weak: DecryptedItem[] = [];
  const byPassword = new Map<string, DecryptedItem[]>();
  const byNameAndUser = new Map<string, DecryptedItem[]>();
  const old: OldPasswordEntry[] = [];
  const missingUrl: DecryptedItem[] = [];

  for (const item of logins) {
    const strength = estimateStrength(item.password);
    if (strength.score <= 1 || item.password.length < 10) weak.push(item);

    const key = fingerprint(item.password);
    byPassword.set(key, [...(byPassword.get(key) ?? []), item]);

    const dupeKey = `${item.name.trim().toLowerCase()}|${item.username.trim().toLowerCase()}`;
    byNameAndUser.set(dupeKey, [...(byNameAndUser.get(dupeKey) ?? []), item]);

    const updated = Date.parse(item.updatedAt);
    if (Number.isFinite(updated)) {
      const days = Math.floor((now - updated) / 86_400_000);
      if (days >= STALE_DAYS) old.push({ item, days });
    }

    if (!item.url.trim()) missingUrl.push(item);
  }

  const reused: ReuseGroup[] = [...byPassword.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([key, group]) => ({ fingerprint: key, items: group }));

  const reusedItemCount = reused.reduce((total, group) => total + group.items.length, 0);

  const duplicates = [...byNameAndUser.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([, group]) => ({ label: group[0].name || "Untitled", items: group }));

  const recommendations: SecurityReport["recommendations"] = [];
  if (weak.length) {
    recommendations.push({
      id: "weak",
      title: `Replace ${weak.length} weak password${weak.length === 1 ? "" : "s"}`,
      detail: "Short or predictable passwords fall quickly to offline cracking. Aim for 16+ characters.",
      severity: "high",
    });
  }
  if (reused.length) {
    recommendations.push({
      id: "reused",
      title: `Stop reusing ${reused.length} password${reused.length === 1 ? "" : "s"}`,
      detail: "One breach would expose every account sharing that password. Generate a unique one per site.",
      severity: "high",
    });
  }
  if (old.length) {
    recommendations.push({
      id: "old",
      title: `Rotate ${old.length} password${old.length === 1 ? "" : "s"} older than a year`,
      detail: "Ageing credentials on sensitive accounts deserve a refresh, especially after any breach news.",
      severity: "medium",
    });
  }
  if (missingUrl.length) {
    recommendations.push({
      id: "url",
      title: `Add website URLs to ${missingUrl.length} item${missingUrl.length === 1 ? "" : "s"}`,
      detail: "URLs let autofill match the right site and make phishing easier to spot.",
      severity: "low",
    });
  }
  if (!logins.length) {
    recommendations.push({
      id: "empty",
      title: "Add your first login",
      detail: "Security scoring starts once the vault holds at least one credential.",
      severity: "low",
    });
  }

  const penalty =
    weak.length * 9 + reused.length * 7 + old.length * 4 + missingUrl.length * 2;
  const score = Math.max(0, Math.min(100, 100 - penalty));

  const grade: SecurityReport["grade"] =
    score >= 90 ? "Excellent" : score >= 75 ? "Good" : score >= 55 ? "Fair" : score >= 30 ? "At risk" : "Critical";

  return {
    score,
    grade,
    totalLogins: logins.length,
    healthy: Math.max(0, logins.length - new Set([...weak, ...reused.flatMap((g) => g.items)]).size),
    weak,
    reused,
    reusedItemCount,
    duplicates,
    old,
    missingUrl,
    recommendations,
  };
}
