import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Lock, ShieldCheck } from "lucide-react";

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}

export function AuthLayout({ title, subtitle, children, footer, wide = false }: AuthLayoutProps) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-navy-900 p-12 text-navy-50 lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            background:
              "radial-gradient(60% 50% at 20% 10%, rgba(96,130,220,0.55) 0%, transparent 60%), radial-gradient(50% 40% at 85% 80%, rgba(43,68,136,0.9) 0%, transparent 65%)",
          }}
        />
        <div className="relative">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 backdrop-blur">
              <ShieldCheck size={20} />
            </span>
            <span className="text-lg font-semibold tracking-tight">Aegis Vault</span>
          </Link>

          <h1 className="mt-16 max-w-md text-4xl font-semibold leading-tight tracking-tight">
            Your passwords, encrypted before they ever leave this browser.
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-navy-200">
            A zero-knowledge vault built on AES-256-GCM and PBKDF2. The server stores ciphertext
            and hashes — never your master password, never your keys.
          </p>

          <ul className="mt-10 space-y-3 text-sm text-navy-100">
            {[
              "Master password never transmitted",
              "Every item sealed with a fresh nonce",
              "Security analysis runs locally, in memory",
              "Recovery code re-wraps your vault key",
            ].map((line) => (
              <li key={line} className="flex items-center gap-2.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10">
                  <Lock size={11} />
                </span>
                {line}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-navy-300">
          Inspired by the best open password managers. Not affiliated with or endorsed by Bitwarden.
        </p>
      </aside>

      {/* Form panel */}
      <main className="flex items-center justify-center px-5 py-10 sm:px-8">
        <div className={`w-full ${wide ? "max-w-lg" : "max-w-md"}`}>
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-accent-ink">
              <ShieldCheck size={18} />
            </span>
            <span className="text-base font-semibold text-ink">Aegis Vault</span>
          </div>

          <h2 className="text-2xl font-semibold tracking-tight text-ink">{title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{subtitle}</p>

          <div className="mt-7">{children}</div>

          {footer ? <div className="mt-6 text-sm text-muted">{footer}</div> : null}
        </div>
      </main>
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
      {message}
    </p>
  );
}

export function FormNotice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "success" | "warn" }) {
  const styles = {
    info: "border-line bg-raised text-muted",
    success: "border-ok/30 bg-ok/10 text-ok",
    warn: "border-warn/30 bg-warn/10 text-warn",
  } as const;
  return (
    <div className={`rounded-lg border px-3 py-2.5 text-sm leading-relaxed ${styles[tone]}`}>{children}</div>
  );
}
