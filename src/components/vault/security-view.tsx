"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Clock, ShieldAlert, ShieldCheck, Star, Users } from "lucide-react";

import { ScoreRing } from "@/components/vault/score-ring";
import { useItemEditor } from "@/components/vault/item-editor-context";
import { useVault } from "@/components/vault/vault-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { analyseVault } from "@/lib/security/analysis";
import { createClient } from "@/lib/supabase/client";
import { formatDateTime, relativeTime } from "@/lib/utils";
import type { SecurityEvent } from "@/types";

const EVENT_LABELS: Record<string, string> = {
  account_created: "Account created",
  login_success: "Sign-in",
  login_failed: "Failed sign-in",
  password_changed: "Account password changed",
  password_reset_requested: "Password reset requested",
  password_reset_completed: "Password reset completed",
  master_password_set: "Master password created",
  master_password_changed: "Master password changed",
  vault_locked: "Vault locked",
  account_deletion_requested: "Account deletion requested",
};

type Tab = "weak" | "reused" | "old" | "missing";

export function SecurityView() {
  const { items } = useVault();
  const { openEdit } = useItemEditor();
  const [events, setEvents] = useState<SecurityEvent[] | null>(null);
  const [tab, setTab] = useState<Tab>("weak");

  const active = useMemo(() => items.filter((item) => !item.deleted_at), [items]);
  const report = useMemo(() => analyseVault(active), [active]);

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("security_events")
      .select("id, user_id, event_type, event_metadata, ip_address, user_agent, created_at")
      .order("created_at", { ascending: false })
      .limit(25)
      .then(({ data }) => setEvents((data ?? []) as SecurityEvent[]));
  }, []);

  const tabs: Array<{ id: Tab; label: string; count: number }> = [
    { id: "weak", label: "Weak", count: report.weak.length },
    { id: "reused", label: "Reused", count: report.reused.length },
    { id: "old", label: "Old", count: report.old.length },
    { id: "missing", label: "Missing URL", count: report.missingUrl.length },
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <ShieldCheck className="h-6 w-6 text-primary" /> Security centre
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Vault analysis runs locally on decrypted items. Activity history comes from the server.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
        <Card>
          <CardContent className="flex flex-col items-center gap-4 p-6">
            <ScoreRing score={report.score} grade={report.grade} size={150} />
            <dl className="w-full space-y-2 text-xs">
              {[
                ["Logins scanned", report.totalLogins],
                ["Weak passwords", report.weak.length],
                ["Reused groups", report.reused.length],
                ["Older than a year", report.old.length],
                ["Missing a URL", report.missingUrl.length],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex items-center justify-between">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium tabular">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Recommendations</CardTitle>
            </CardHeader>
            <CardContent>
              {report.recommendations.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing to fix — your vault looks healthy.</p>
              ) : (
                <ul className="space-y-2">
                  {report.recommendations.map((recommendation) => (
                    <li key={recommendation.id} className="flex items-start gap-3 rounded-lg border bg-muted/40 px-3 py-2.5">
                      <span
                        className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                          recommendation.severity === "high"
                            ? "bg-destructive"
                            : recommendation.severity === "medium"
                              ? "bg-warning"
                              : "bg-success"
                        }`}
                      />
                      <div>
                        <p className="text-sm font-medium">{recommendation.title}</p>
                        <p className="text-xs leading-relaxed text-muted-foreground">{recommendation.detail}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex gap-1 overflow-x-auto border-b px-3 py-2">
              {tabs.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setTab(entry.id)}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    tab === entry.id ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent"
                  }`}
                  aria-pressed={tab === entry.id}
                >
                  {entry.label}
                  <span className="ml-1.5 text-xs text-muted-foreground">{entry.count}</span>
                </button>
              ))}
            </div>

            <div className="divide-y">
              {tab === "weak" &&
                (report.weak.length ? (
                  report.weak.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openEdit(item)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-accent/40"
                    >
                      <AlertTriangle className="h-4 w-4 text-destructive" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{item.payload.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {item.payload.password.length} characters
                        </span>
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">No weak passwords found.</p>
                ))}

              {tab === "reused" &&
                (report.reused.length ? (
                  report.reused.map((group) => (
                    <div key={group.fingerprint} className="px-4 py-3">
                      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <Users className="h-3.5 w-3.5" /> Shared by {group.items.length} items
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {group.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => openEdit(item)}
                            className="rounded-full border px-2.5 py-0.5 text-xs hover:border-primary hover:text-primary"
                          >
                            {item.payload.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                    Every password is unique.
                  </p>
                ))}

              {tab === "old" &&
                (report.old.length ? (
                  report.old.map(({ item, days }) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openEdit(item)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-accent/40"
                    >
                      <Clock className="h-4 w-4 text-warning" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{item.payload.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          Last changed {days} days ago
                        </span>
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No passwords older than a year.
                  </p>
                ))}

              {tab === "missing" &&
                (report.missingUrl.length ? (
                  report.missingUrl.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openEdit(item)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-accent/40"
                    >
                      <Star className="h-4 w-4 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{item.payload.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          Updated {relativeTime(item.updated_at)}
                        </span>
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                    Every login has a website URL.
                  </p>
                ))}
            </div>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-sm">
            <ShieldAlert className="h-4 w-4" /> Account activity
          </CardTitle>
          <span className="text-xs text-muted-foreground">Latest 25 events</span>
        </CardHeader>
        <CardContent>
          {events === null ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-10 w-full" />
              ))}
            </div>
          ) : events.length === 0 ? (
            <p className="text-sm text-muted-foreground">No activity recorded yet.</p>
          ) : (
            <ul className="divide-y">
              {events.map((event) => (
                <li key={event.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {EVENT_LABELS[event.event_type] ?? event.event_type.replace(/_/g, " ")}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {event.ip_address ?? "unknown IP"}
                      {event.user_agent ? ` · ${event.user_agent.slice(0, 48)}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatDateTime(event.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Audit entries are written by the server only. Clients can read their own history but
            cannot create or alter events.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
