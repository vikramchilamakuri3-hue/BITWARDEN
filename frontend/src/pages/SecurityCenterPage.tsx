import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CalendarClock, Globe, RefreshCw, ShieldCheck, Users } from "lucide-react";

import { ItemIcon } from "../components/ItemIcon";
import { ScoreDonut } from "../components/ScoreDonut";
import { analyseVault } from "../lib/analysis";
import { daysSince, relativeTime } from "../lib/format";
import { useUi } from "../store/ui";
import { useVault } from "../store/vault";

type Tab = "weak" | "reused" | "old" | "missing";

export default function SecurityCenterPage() {
  const items = useVault((state) => state.items);
  const openEditor = useUi((state) => state.openEditor);
  const [tab, setTab] = useState<Tab>("weak");

  const report = useMemo(() => analyseVault(items), [items]);

  const tabs: Array<{ id: Tab; label: string; count: number }> = [
    { id: "weak", label: "Weak", count: report.weak.length },
    { id: "reused", label: "Reused", count: report.reused.length },
    { id: "old", label: "Old", count: report.old.length },
    { id: "missing", label: "Missing URL", count: report.missingUrl.length },
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-ink">
          <ShieldCheck size={22} className="text-accent" /> Security centre
        </h1>
        <p className="mt-1 text-sm text-muted">
          Analysed locally from decrypted items. Nothing is uploaded or shared.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
        <section className="card flex flex-col items-center gap-4 p-6">
          <ScoreDonut score={report.score} grade={report.grade} size={150} />
          <dl className="w-full space-y-2 text-xs">
            {[
              ["Logins scanned", report.totalLogins],
              ["Weak passwords", report.weak.length],
              ["Reused groups", report.reused.length],
              ["Older than a year", report.old.length],
              ["Missing a URL", report.missingUrl.length],
            ].map(([label, value]) => (
              <div key={label as string} className="flex items-center justify-between">
                <dt className="text-muted">{label}</dt>
                <dd className="font-medium tabular-nums text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="space-y-4">
          <div className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-ink">Recommendations</h2>
            {report.recommendations.length === 0 ? (
              <p className="text-sm text-muted">Nothing to fix — your vault looks healthy.</p>
            ) : (
              <ul className="space-y-2">
                {report.recommendations.map((rec) => (
                  <li
                    key={rec.id}
                    className="flex items-start gap-3 rounded-lg border border-line bg-raised/40 px-3 py-2.5"
                  >
                    <span
                      className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                        rec.severity === "high"
                          ? "bg-danger"
                          : rec.severity === "medium"
                            ? "bg-warn"
                            : "bg-ok"
                      }`}
                    />
                    <div>
                      <p className="text-sm font-medium text-ink">{rec.title}</p>
                      <p className="text-xs leading-relaxed text-muted">{rec.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2">
              {tabs.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setTab(entry.id)}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    tab === entry.id ? "bg-accent-soft text-ink" : "text-muted hover:bg-raised"
                  }`}
                >
                  {entry.label}
                  <span className="ml-1.5 text-xs text-muted">{entry.count}</span>
                </button>
              ))}
            </div>

            <div className="divide-y divide-line">
              {tab === "weak" &&
                (report.weak.length ? (
                  report.weak.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openEditor(item)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised/60"
                    >
                      <ItemIcon type={item.itemType} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{item.name}</span>
                        <span className="block text-xs text-muted">
                          {item.password.length} characters
                        </span>
                      </span>
                      <AlertTriangle size={15} className="text-danger" />
                    </button>
                  ))
                ) : (
                  <p className="px-4 py-8 text-center text-sm text-muted">No weak passwords found.</p>
                ))}

              {tab === "reused" &&
                (report.reused.length ? (
                  report.reused.map((group) => (
                    <div key={group.fingerprint} className="px-4 py-3">
                      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted">
                        <Users size={13} /> Shared by {group.items.length} items
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {group.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => openEditor(item)}
                            className="chip hover:border-accent hover:text-ink"
                          >
                            {item.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="px-4 py-8 text-center text-sm text-muted">
                    Every password is unique. 
                  </p>
                ))}

              {tab === "old" &&
                (report.old.length ? (
                  report.old.map(({ item, days }) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openEditor(item)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised/60"
                    >
                      <ItemIcon type={item.itemType} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{item.name}</span>
                        <span className="block text-xs text-muted">
                          Last changed {days} days ago
                        </span>
                      </span>
                      <CalendarClock size={15} className="text-warn" />
                    </button>
                  ))
                ) : (
                  <p className="px-4 py-8 text-center text-sm text-muted">
                    No passwords older than a year.
                  </p>
                ))}

              {tab === "missing" &&
                (report.missingUrl.length ? (
                  report.missingUrl.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openEditor(item)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised/60"
                    >
                      <ItemIcon type={item.itemType} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{item.name}</span>
                        <span className="block text-xs text-muted">
                          Updated {relativeTime(item.updatedAt)}
                        </span>
                      </span>
                      <Globe size={15} className="text-muted" />
                    </button>
                  ))
                ) : (
                  <p className="px-4 py-8 text-center text-sm text-muted">
                    Every login has a website URL.
                  </p>
                ))}
            </div>
          </div>

          {report.duplicates.length ? (
            <div className="card p-5">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
                <RefreshCw size={14} /> Possible duplicates
              </h2>
              <ul className="space-y-1.5 text-sm text-muted">
                {report.duplicates.map((dupe) => (
                  <li key={dupe.label} className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      {dupe.label} · {dupe.items[0]?.username || "no username"}
                    </span>
                    <span className="chip shrink-0">{dupe.items.length} copies</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {report.old.length ? (
            <p className="text-xs text-muted">
              Oldest item: {Math.max(...report.old.map((entry) => daysSince(entry.item.updatedAt)))} days
              without a change.{" "}
              <Link to="/app/vault" className="text-accent hover:underline">
                Review items
              </Link>
            </p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
