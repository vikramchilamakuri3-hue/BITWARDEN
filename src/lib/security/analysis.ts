/**
 * Local-only vault analysis. Runs on decrypted items in the browser; nothing is
 * uploaded, and no decrypted field is ever logged.
 */

import { estimateStrength } from "@/lib/crypto/generator";
import type { VaultItem } from "@/types";

const STALE_DAYS = 365;

export interface ReuseGroup {
  fingerprint: string;
  items: VaultItem[];
}

export interface Recommendation {
  id: string;
  title: string;
  detail: string;
  severity: "high" | "medium" | "low";
}

export interface SecurityReport {
  score: number;
  grade: "Critical" | "At risk" | "Fair" | "Good" | "Excellent";
  totalLogins: number;
  weak: VaultItem[];
  reused: ReuseGroup[];
  old: Array<{ item: VaultItem; days: number }>;
  missingUrl: VaultItem[];
  recommendations: Recommendation[];
}

function fingerprint(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function analyseVault(items: VaultItem[], now = Date.now()): SecurityReport {
  const logins = items.filter(
    (item) => item.item_type === "login" && !item.deleted_at && item.payload.password,
  );

  const weak: VaultItem[] = [];
  const byPassword = new Map<string, VaultItem[]>();
  const old: Array<{ item: VaultItem; days: number }> = [];
  const missingUrl: VaultItem[] = [];

  for (const item of logins) {
    const strength = estimateStrength(item.payload.password);
    if (strength.score <= 1 || item.payload.password.length < 10) weak.push(item);

    const key = fingerprint(item.payload.password);
    byPassword.set(key, [...(byPassword.get(key) ?? []), item]);

    const updated = Date.parse(item.updated_at);
    if (Number.isFinite(updated)) {
      const days = Math.floor((now - updated) / 86_400_000);
      if (days >= STALE_DAYS) old.push({ item, days });
    }

    if (!item.payload.url.trim()) missingUrl.push(item);
  }

  const reused: ReuseGroup[] = [...byPassword.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([key, group]) => ({ fingerprint: key, items: group }));

  const recommendations: Recommendation[] = [];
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
      detail: "Ageing credentials on sensitive accounts deserve a refresh, especially after breach news.",
      severity: "medium",
    });
  }
  if (missingUrl.length) {
    recommendations.push({
      id: "url",
      title: `Add website URLs to ${missingUrl.length} item${missingUrl.length === 1 ? "" : "s"}`,
      detail: "URLs make it easier to spot phishing and keep your vault organised.",
      severity: "low",
    });
  }
  if (logins.length === 0) {
    recommendations.push({
      id: "empty",
      title: "Add your first login",
      detail: "Security scoring starts once the vault holds at least one credential.",
      severity: "low",
    });
  }

  const penalty = weak.length * 9 + reused.length * 7 + old.length * 4 + missingUrl.length * 2;
  const score = Math.max(0, Math.min(100, 100 - penalty));

  const grade: SecurityReport["grade"] =
    score >= 90 ? "Excellent" : score >= 75 ? "Good" : score >= 55 ? "Fair" : score >= 30 ? "At risk" : "Critical";

  return { score, grade, totalLogins: logins.length, weak, reused, old, missingUrl, recommendations };
}
