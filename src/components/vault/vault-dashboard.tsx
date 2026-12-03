"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CreditCard,
  KeyRound,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
  User,
} from "lucide-react";

import { ScoreRing } from "@/components/vault/score-ring";
import { useItemEditor } from "@/components/vault/item-editor-context";
import { useVault } from "@/components/vault/vault-provider";
import { Button } from "@/components/ui/button";
import { analyseVault } from "@/lib/security/analysis";
import { relativeTime } from "@/lib/utils";
import { ITEM_TYPE_LABEL, type ItemType } from "@/types";

const ICONS: Record<ItemType, React.ComponentType<{ className?: string }>> = {
  login: KeyRound,
  note: StickyNote,
  card: CreditCard,
  identity: User,
};

export function VaultDashboard() {
  const { items, folders, user, autoLockMinutes } = useVault();
  const { openNew, openEdit } = useItemEditor();

  const active = useMemo(() => items.filter((item) => !item.deleted_at), [items]);
  const report = useMemo(() => analyseVault(active), [active]);

  const counts = {
    total: active.length,
    logins: active.filter((item) => item.item_type === "login").length,
    favorites: active.filter((item) => item.is_favorite).length,
    trash: items.filter((item) => item.deleted_at).length,
  };

  const recent = useMemo(
    () => [...active].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)).slice(0, 5),
    [active],
  );

  const stats = [
    { label: "Total items", value: counts.total, href: "/vault", icon: KeyRound },
    { label: "Logins", value: counts.logins, href: "/vault/login", icon: KeyRound },
    { label: "Favorites", value: counts.favorites, href: "/vault/favorites", icon: Star },
    { label: "Weak passwords", value: report.weak.length, href: "/vault/security", icon: ShieldAlert },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Welcome back, {user?.email?.split("@")[0] ?? "there"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {counts.total > 0
              ? `${counts.total} encrypted item${counts.total === 1 ? "" : "s"} across ${folders.length} folder${folders.length === 1 ? "" : "s"} · auto-locks after ${autoLockMinutes} min`
              : "Your vault is empty — add your first item to get started."}
          </p>
        </div>
        <Button onClick={() => openNew("login")}>
          <Plus /> New item
        </Button>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Vault summary">
        {stats.map((stat) => (
          <Link
            key={stat.label}
            href={stat.href}
            className="rounded-xl border bg-card p-4 shadow-sm transition-transform hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {stat.label}
              </span>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular">{stat.value}</p>
          </Link>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="flex flex-col items-center justify-center gap-3 rounded-xl border bg-card p-6 shadow-sm">
          <ScoreRing score={report.score} grade={report.grade} />
          <p className="text-center text-xs text-muted-foreground">
            Security score from password strength, reuse and completeness.
          </p>
          <Button asChild variant="outline" size="sm" className="w-full">
            <Link href="/vault/security">
              Open security centre <ArrowRight />
            </Link>
          </Button>
        </section>

        <section className="rounded-xl border bg-card p-5 shadow-sm lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recommendations</h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {report.recommendations.length} open
            </span>
          </div>

          {report.recommendations.length === 0 ? (
            <div className="flex h-36 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center">
              <ShieldCheck className="h-6 w-6 text-success" />
              <p className="text-sm font-medium">Nothing to fix</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                No weak, reused or stale passwords detected.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {report.recommendations.slice(0, 3).map((recommendation) => (
                <li key={recommendation.id} className="rounded-lg border bg-muted/40 p-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        recommendation.severity === "high"
                          ? "bg-destructive"
                          : recommendation.severity === "medium"
                            ? "bg-warning"
                            : "bg-success"
                      }`}
                    />
                    <p className="text-sm font-medium">{recommendation.title}</p>
                  </div>
                  <p className="mt-1 pl-3.5 text-xs leading-relaxed text-muted-foreground">
                    {recommendation.detail}
                  </p>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <Button asChild variant="outline" size="sm" className="justify-start">
              <Link href="/vault/generator">
                <Sparkles /> Generate
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="justify-start">
              <Link href="/vault/favorites">
                <Star /> Favorites
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="justify-start">
              <Link href="/vault/trash">
                <Trash2 /> Trash {counts.trash > 0 ? `(${counts.trash})` : ""}
              </Link>
            </Button>
          </div>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="overflow-hidden rounded-xl border bg-card shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Recently updated</h2>
            <Link href="/vault" className="text-xs text-primary hover:underline">
              View all
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">
              Nothing here yet. Add your first item.
            </p>
          ) : (
            <ul className="divide-y">
              {recent.map((item) => {
                const Icon = ICONS[item.item_type];
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/40"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {item.payload.name || "Untitled"}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {ITEM_TYPE_LABEL[item.item_type].singular} ·{" "}
                          {item.payload.username || item.payload.url || "no details"}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {relativeTime(item.updated_at)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold">By category</h2>
          <div className="space-y-3">
            {(["login", "note", "card", "identity"] as ItemType[]).map((type) => {
              const count = active.filter((item) => item.item_type === type).length;
              const share = counts.total ? Math.round((count / counts.total) * 100) : 0;
              const href =
                type === "login"
                  ? "/vault/login"
                  : type === "note"
                    ? "/vault/secure-notes"
                    : type === "card"
                      ? "/vault/cards"
                      : "/vault/identities";
              return (
                <Link key={type} href={href} className="block">
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">{ITEM_TYPE_LABEL[type].plural}</span>
                    <span className="tabular">{count}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${share}%` }} />
                  </div>
                </Link>
              );
            })}
          </div>

          <div className="mt-5 rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
            <span className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
              <ShieldCheck className="h-3.5 w-3.5" /> Zero-knowledge
            </span>
            Items are decrypted with your vault key in this tab. Analysis never leaves the browser.
          </div>
        </section>
      </div>
    </div>
  );
}
