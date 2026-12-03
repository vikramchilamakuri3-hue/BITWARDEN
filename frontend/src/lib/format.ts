import { ApiError } from "./api";

export function errorMessage(error: unknown, fallback = "Something went wrong"): string {
  if (error instanceof ApiError) return error.detail;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

const DATE = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const DATE_TIME = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(iso: string): string {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? DATE.format(parsed) : "—";
}

export function formatDateTime(iso: string): string {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? DATE_TIME.format(parsed) : "—";
}

export function relativeTime(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return "—";
  const seconds = Math.round((Date.now() - parsed) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
  return formatDate(iso);
}

export function daysSince(iso: string): number {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return 0;
  return Math.floor((Date.now() - parsed) / 86_400_000);
}

export function hostnameOf(url: string): string {
  if (!url) return "";
  try {
    const candidate = url.includes("://") ? url : `https://${url}`;
    return new URL(candidate).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function initialsOf(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "?";
  return trimmed.slice(0, 2).toUpperCase();
}
