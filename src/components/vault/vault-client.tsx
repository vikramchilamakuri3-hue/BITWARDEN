"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { Brand } from "@/components/brand";
import { BuildStamp } from "@/components/build-stamp";
import { PasswordInput } from "@/components/auth/password-input";
import { StrengthMeter } from "@/components/auth/strength-meter";
import { FormAlert } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { estimateStrength } from "@/lib/crypto/generator";
import { VaultProvider, useVault } from "@/components/vault/vault-provider";
import { ItemEditorProvider } from "@/components/vault/item-editor-context";
import { VaultShell } from "@/components/vault/vault-shell";

/** Full-screen gate shown before the vault is usable. */
function VaultGate() {
  const { status, setupMasterPassword, unlock, user } = useVault();
  const router = useRouter();
  const [mode, setMode] = React.useState<"unlock" | "setup">(
    status === "needs-setup" ? "setup" : "unlock",
  );
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [wasmBlocked, setWasmBlocked] = React.useState(false);

  React.useEffect(() => {
    setMode(status === "needs-setup" ? "setup" : "unlock");
  }, [status]);

  // Argon2id is WebAssembly. Compiling the smallest possible module proves the
  // browser will allow it, long before the user types a master password.
  React.useEffect(() => {
    try {
      new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    } catch {
      setWasmBlocked(true);
    }
  }, []);

  if (status === "loading") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background">
        <Brand size="lg" />
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Preparing your vault…
        </p>
      </div>
    );
  }

  const strength = estimateStrength(password);
  const isSetup = mode === "setup";
  const canSubmit = isSetup
    ? password.length >= 12 && strength.score >= 2 && password === confirm && !busy
    : password.length > 0 && !busy;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      if (isSetup) {
        await setupMasterPassword(password);
        toast.success("Vault created", { description: "Your master password now protects every item." });
      } else {
        await unlock(password);
      }
      setPassword("");
      setConfirm("");
      router.refresh();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "";
      if (/webassembly|content.security/i.test(message)) {
        setWasmBlocked(true);
        setError("This browser blocked WebAssembly, which Argon2id needs to derive your key.");
      } else {
        setError(message || (isSetup ? "Could not create your vault" : "Could not unlock your vault"));
      }
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <Brand size="lg" />
        </div>

        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Lock className="h-5 w-5" />
          </span>

          <h1 className="mt-4 text-xl font-semibold tracking-tight">
            {isSetup ? "Create your master password" : "Unlock your vault"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {isSetup
              ? "This password encrypts everything in your vault. It never leaves this browser and we cannot reset it — store it somewhere safe."
              : `Signed in as ${user?.email ?? "your account"}. Enter your master password to decrypt your vault.`}
          </p>

          {wasmBlocked ? (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs leading-relaxed text-destructive"
            >
              <p className="font-semibold">WebAssembly is blocked in this browser</p>
              <p className="mt-1">
                Argon2id — the key derivation this vault depends on — runs as a WebAssembly
                module. Either the browser is too old (Safari before 16.4 does not support the
                <code className="mx-1 rounded bg-destructive/10 px-1">wasm-unsafe-eval</code>
                policy directive) or an extension is rewriting the security policy. Try a current
                Chrome, Edge, Firefox or Safari, or a private window with extensions disabled.
              </p>
            </div>
          ) : null}

          <form onSubmit={onSubmit} className="mt-5 space-y-4" noValidate>
            <div>
              <Label htmlFor="master-password">Master password</Label>
              <div className="mt-1.5">
                <PasswordInput
                  id="master-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError(null);
                  }}
                  autoComplete={isSetup ? "new-password" : "current-password"}
                  autoFocus
                  placeholder={isSetup ? "At least 12 characters" : "Your master password"}
                />
              </div>
              {isSetup ? (
                <div className="mt-2">
                  <StrengthMeter password={password} />
                </div>
              ) : null}
            </div>

            {isSetup ? (
              <div>
                <Label htmlFor="confirm-master">Confirm master password</Label>
                <div className="mt-1.5">
                  <PasswordInput
                    id="confirm-master"
                    value={confirm}
                    onChange={(event) => {
                      setConfirm(event.target.value);
                      if (error) setError(null);
                    }}
                    autoComplete="new-password"
                  />
                </div>
                {confirm && confirm !== password ? (
                  <p className="mt-1.5 text-xs text-destructive">Passwords do not match</p>
                ) : null}
              </div>
            ) : null}

            {error ? <FormAlert>{error}</FormAlert> : null}

            <Button type="submit" className="w-full" size="lg" disabled={!canSubmit}>
              {busy ? (
                <>
                  <Loader2 className="animate-spin" /> {isSetup ? "Creating vault…" : "Unlocking…"}
                </>
              ) : isSetup ? (
                "Create vault"
              ) : (
                "Unlock vault"
              )}
            </Button>

            {isSetup ? (
              <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-xs leading-relaxed text-warning">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                If you lose this password, the vault cannot be decrypted. Not by us, not by anyone.
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Unlocking happens entirely in this tab: Argon2id stretches your password, then
                AES-256-GCM unwraps the vault key. Nothing is sent to the server.
              </p>
            )}
          </form>
        </div>

        <BuildStamp className="mt-3" />

        <p className="mt-4 text-center text-xs text-muted-foreground">
          Wrong account?{" "}
          <button
            type="button"
            className="font-medium text-primary hover:underline"
            onClick={async () => {
              const { createClient } = await import("@/lib/supabase/client");
              await createClient().auth.signOut();
              router.replace("/login");
            }}
          >
            Sign out
          </button>
        </p>
      </div>
    </div>
  );
}

export function VaultClient({ children }: { children: React.ReactNode }) {
  return (
    <VaultProvider>
      <VaultInner>{children}</VaultInner>
    </VaultProvider>
  );
}

function VaultInner({ children }: { children: React.ReactNode }) {
  const { status } = useVault();

  if (status !== "unlocked") return <VaultGate />;

  return (
    <ItemEditorProvider>
      <VaultShell>{children}</VaultShell>
    </ItemEditorProvider>
  );
}
