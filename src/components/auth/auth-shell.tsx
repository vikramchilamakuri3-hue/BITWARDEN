import Link from "next/link";
import { Lock } from "lucide-react";

import { Brand } from "@/components/brand";
import { BuildStamp } from "@/components/build-stamp";

const HIGHLIGHTS = [
  "Master password never leaves your browser",
  "Argon2id key derivation, AES-256-GCM encryption",
  "Row Level Security on every record",
  "Email alerts for sign-ins and password changes",
];

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  wide = false,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#0f1b3d] p-12 text-slate-100 lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background:
              "radial-gradient(60% 50% at 18% 8%, rgba(96,130,220,0.5) 0%, transparent 60%), radial-gradient(50% 45% at 88% 82%, rgba(43,68,136,0.9) 0%, transparent 65%)",
          }}
        />
        <div className="relative">
          <Link href="/" className="inline-flex">
            <Brand size="lg" tone="inverse" />
          </Link>

          <h1 className="mt-16 max-w-md text-[2.15rem] font-semibold leading-[1.15] tracking-tight">
            Your passwords, encrypted before they ever leave this browser.
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-slate-300">
            A zero-knowledge vault. The server stores ciphertext and hashes — never your master
            password, never your keys.
          </p>

          <ul className="mt-10 space-y-3 text-sm text-slate-200">
            {HIGHLIGHTS.map((line) => (
              <li key={line} className="flex items-center gap-2.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10">
                  <Lock size={11} aria-hidden />
                </span>
                {line}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-slate-400">
          Inspired by the best open password managers. Not affiliated with or endorsed by Bitwarden.
        </p>
      </aside>

      <main className="flex items-center justify-center px-5 py-10 sm:px-8">
        <div className={`w-full ${wide ? "max-w-xl" : "max-w-md"}`}>
          <div className="mb-8 lg:hidden">
            <Brand />
          </div>

          <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>

          <div className="mt-7">{children}</div>

          {footer ? <div className="mt-6 text-sm text-muted-foreground">{footer}</div> : null}

          <BuildStamp className="mt-8" />
        </div>
      </main>
    </div>
  );
}

export function FormAlert({
  tone = "error",
  children,
}: {
  tone?: "error" | "success" | "info";
  children: React.ReactNode;
}) {
  const styles = {
    error: "border-destructive/30 bg-destructive/10 text-destructive",
    success: "border-success/30 bg-success/10 text-success",
    info: "border-border bg-muted text-muted-foreground",
  } as const;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-lg border px-3 py-2.5 text-sm leading-relaxed ${styles[tone]}`}
    >
      {children}
    </div>
  );
}
