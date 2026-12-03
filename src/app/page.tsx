import Link from "next/link";
import {
  ArrowRight,
  Fingerprint,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";

const FEATURES = [
  {
    icon: Lock,
    title: "Zero-knowledge by design",
    body: "Your master password never leaves the browser. Argon2id derives the keys, AES-256-GCM seals every item, and the server only ever stores ciphertext.",
  },
  {
    icon: Fingerprint,
    title: "Two separate locks",
    body: "Account sign-in and vault unlocking are independent. A stolen session alone cannot decrypt a single password.",
  },
  {
    icon: Mail,
    title: "Verified sign-ups",
    body: "Every account starts with a six-digit code delivered by Brevo, and every sign-in or password change triggers an alert email.",
  },
  {
    icon: ShieldCheck,
    title: "Row Level Security",
    body: "Postgres policies scope every row to its owner. A bug in the interface cannot expose another person's vault.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Brand />
          <nav className="flex items-center gap-2" aria-label="Main">
            <Button asChild variant="ghost" size="sm">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/signup">
                Create account <ArrowRight className="ml-1" />
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_-10%,hsl(var(--primary)/0.14),transparent_70%)]"
          />
          <div className="mx-auto max-w-6xl px-5 pb-16 pt-16 text-center sm:pt-24">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
              Argon2id · AES-256-GCM · Row Level Security
            </span>

            <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
              Every password you own, sealed in a vault only you can open.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground">
              Aegis Vault is a password manager built the way a security product should be: the
              encryption keys never leave your device, and the database only ever holds ciphertext.
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link href="/signup">
                  Create your vault <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/login">
                  <KeyRound /> I already have an account
                </Link>
              </Button>
            </div>

            <p className="mt-4 text-xs text-muted-foreground">
              No credit card. Email verification takes about a minute.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-20">
          <div className="grid gap-4 sm:grid-cols-2">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="rounded-xl border bg-card p-6 shadow-sm">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <feature.icon className="h-5 w-5" aria-hidden />
                </span>
                <h2 className="mt-4 text-base font-semibold">{feature.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{feature.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t bg-muted/40">
          <div className="mx-auto max-w-6xl px-5 py-14">
            <h2 className="text-center text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              How the encryption works
            </h2>
            <ol className="mx-auto mt-8 grid max-w-4xl gap-6 sm:grid-cols-3">
              {[
                ["1", "Derive", "Argon2id (64 MiB, 3 passes) turns your master password into a key — in your browser."],
                ["2", "Wrap", "That key unwraps a random 256-bit vault key, itself sealed with AES-256-GCM."],
                ["3", "Seal", "Each item is encrypted with a fresh nonce and bound to its own ID as authenticated data."],
              ].map(([step, title, body]) => (
                <li key={step} className="text-center">
                  <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                    {step}
                  </span>
                  <h3 className="mt-3 text-sm font-semibold">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-8 text-sm text-muted-foreground sm:flex-row">
          <Brand size="sm" />
          <p>An original implementation, inspired by Bitwarden. Not affiliated with Bitwarden.</p>
        </div>
      </footer>
    </div>
  );
}
