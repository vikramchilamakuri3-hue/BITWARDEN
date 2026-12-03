import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Clock,
  CreditCard,
  FileText,
  KeyRound,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  User,
  Wand2,
} from "lucide-react";

import { ItemIcon } from "../components/ItemIcon";
import { ScoreDonut } from "../components/ScoreDonut";
import { analyseVault } from "../lib/analysis";
import { relativeTime } from "../lib/format";
import { useAuth } from "../store/auth";
import { useUi } from "../store/ui";
import { useVault } from "../store/vault";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default function DashboardPage() {
  const user = useAuth((state) => state.user);
  const items = useVault((state) => state.items);
  const folders = useVault((state) => state.folders);
  const openEditor = useUi((state) => state.openEditor);

  const report = useMemo(() => analyseVault(items), [items]);

  const counts = {
    total: items.length,
    logins: items.filter((item) => item.itemType === "login").length,
    favorites: items.filter((item) => item.favorite).length,
    notes: items.filter((item) => item.itemType === "note").length,
    cards: items.filter((item) => item.itemType === "card").length,
    identities: items.filter((item) => item.itemType === "identity").length,
  };

  const recent = [...items].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 5);

  const stats = [
    { label: "Total items", value: counts.total, icon: KeyRound, tone: "text-accent", href: "/app/vault" },
    { label: "Logins", value: counts.logins, icon: KeyRound, tone: "text-ok", href: "/app/vault/logins" },
    { label: "Favorites", value: counts.favorites, icon: Star, tone: "text-warn", href: "/app/vault/favorites" },
    { label: "Weak passwords", value: report.weak.length, icon: ShieldCheck, tone: "text-danger", href: "/app/security" },
    { label: "Reused passwords", value: report.reused.length, icon: ShieldCheck, tone: "text-danger", href: "/app/security" },
  ];

  const categories = [
    { label: "Logins", value: counts.logins, icon: KeyRound, href: "/app/vault/logins" },
    { label: "Secure notes", value: counts.notes, icon: FileText, href: "/app/vault/notes" },
    { label: "Cards", value: counts.cards, icon: CreditCard, href: "/app/vault/cards" },
    { label: "Identities", value: counts.identities, icon: User, href: "/app/vault/identities" },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            {greeting()}, {user?.email.split("@")[0]}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {items.length
              ? `${items.length} encrypted item${items.length === 1 ? "" : "s"} across ${folders.length} folder${folders.length === 1 ? "" : "s"}.`
              : "Your vault is empty — add your first item to get started."}
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => openEditor(null)}>
          <Plus size={15} /> New item
        </button>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Vault summary">
        {stats.map((stat) => (
          <Link
            key={stat.label}
            to={stat.href}
            className="card group p-4 transition-transform hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wide text-muted">{stat.label}</span>
              <stat.icon size={15} className={stat.tone} />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">{stat.value}</p>
          </Link>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card flex flex-col items-center justify-center gap-3 p-6 lg:col-span-1">
          <ScoreDonut score={report.score} grade={report.grade} />
          <p className="text-center text-xs text-muted">
            Security score based on password strength, reuse, age and completeness.
          </p>
          <Link to="/app/security" className="btn-secondary w-full justify-center text-xs">
            Open security centre <ArrowRight size={13} />
          </Link>
        </section>

        <section className="card p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Top recommendation</h2>
            <span className="chip">{report.recommendations.length} open</span>
          </div>

          {report.recommendations.length ? (
            <div className="space-y-3">
              {report.recommendations.slice(0, 3).map((rec) => (
                <div key={rec.id} className="rounded-lg border border-line bg-raised/50 p-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        rec.severity === "high"
                          ? "bg-danger"
                          : rec.severity === "medium"
                            ? "bg-warn"
                            : "bg-ok"
                      }`}
                    />
                    <p className="text-sm font-medium text-ink">{rec.title}</p>
                  </div>
                  <p className="mt-1 pl-3.5 text-xs leading-relaxed text-muted">{rec.detail}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex h-[9.5rem] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line text-center">
              <ShieldCheck size={22} className="text-ok" />
              <p className="text-sm font-medium text-ink">Nothing to fix</p>
              <p className="max-w-xs text-xs text-muted">
                No weak, reused or stale passwords detected. Keep adding items with unique
                passwords.
              </p>
            </div>
          )}

          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <Link to="/app/generator" className="btn-secondary justify-start text-xs">
              <Wand2 size={14} /> Generate
            </Link>
            <Link to="/app/vault/favorites" className="btn-secondary justify-start text-xs">
              <Star size={14} /> Favourites
            </Link>
            <Link to="/app/trash" className="btn-secondary justify-start text-xs">
              <Trash2 size={14} /> Trash
            </Link>
          </div>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-sm font-semibold text-ink">Recently updated</h2>
            <Link to="/app/vault" className="text-xs text-accent hover:underline">
              View all
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted">No items yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {recent.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openEditor(item)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-raised/60"
                  >
                    <ItemIcon type={item.itemType} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">
                        {item.name || "Untitled"}
                      </span>
                      <span className="block truncate text-xs text-muted">
                        {item.username || item.url || "No details"}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted">
                      <Clock size={11} /> {relativeTime(item.updatedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-3 text-sm font-semibold text-ink">By category</h2>
          <div className="space-y-3">
            {categories.map((category) => {
              const share = counts.total ? Math.round((category.value / counts.total) * 100) : 0;
              return (
                <Link key={category.label} to={category.href} className="block">
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-muted">
                      <category.icon size={13} /> {category.label}
                    </span>
                    <span className="tabular-nums text-ink">{category.value}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-500"
                      style={{ width: `${share}%` }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>

          <div className="mt-5 rounded-lg border border-line bg-raised/50 p-3 text-xs leading-relaxed text-muted">
            <span className="mb-1 flex items-center gap-1.5 font-medium text-ink">
              <ShieldCheck size={13} /> Zero-knowledge by design
            </span>
            Items are decrypted with your vault key in this tab. Analysis happens here, never on a
            server.
          </div>
        </section>
      </div>
    </div>
  );
}
