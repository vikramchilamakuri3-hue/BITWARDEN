"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

import { AuthShell, FormAlert } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { StrengthMeter } from "@/components/auth/strength-meter";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { friendlyAuthError } from "@/lib/client/api";
import { estimateStrength } from "@/lib/crypto/generator";
import { createClient } from "@/lib/supabase/client";

type State = "checking" | "ready" | "expired";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [state, setState] = useState<State>("checking");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth
      .getUser()
      .then(({ data, error: userError }) => {
        setState(!userError && data.user ? "ready" : "expired");
      })
      .catch(() => setState("expired"));
  }, []);

  const strength = useMemo(() => estimateStrength(password), [password]);
  const mismatch = confirmPassword.length > 0 && password !== confirmPassword;
  const canSubmit = password.length >= 12 && strength.score >= 2 && !mismatch && !submitting;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);

    const supabase = createClient();
    const { data, error: updateError } = await supabase.auth.updateUser({ password });

    if (updateError) {
      setError(friendlyAuthError(updateError.message));
      setSubmitting(false);
      return;
    }

    // Notify the owner, then end every session so the new password is required.
    if (data.user) {
      const { data: session } = await supabase.auth.getSession();
      void fetch("/api/auth/notify-password-changed", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(session.session ? { authorization: `Bearer ${session.session.access_token}` } : {}),
        },
        body: JSON.stringify({ kind: "reset" }),
      }).catch(() => undefined);
    }

    await supabase.auth.signOut({ scope: "global" }).catch(() => undefined);
    toast.success("Password updated", { description: "Sign in with your new password." });
    router.replace("/login?reset=1");
  };

  if (state === "checking") {
    return (
      <AuthShell title="Checking your link" subtitle="One moment while we validate the reset link.">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Validating…
        </div>
      </AuthShell>
    );
  }

  if (state === "expired") {
    return (
      <AuthShell
        title="This link has expired"
        subtitle="Reset links can only be used once, and they expire after 60 minutes."
      >
        <div className="space-y-4">
          <FormAlert>
            <span className="inline-flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              Request a fresh link to continue.
            </span>
          </FormAlert>
          <Button asChild className="w-full" size="lg">
            <Link href="/forgot-password">Request a new link</Link>
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Set a new password"
      subtitle="Choose a strong account password. Your vault's master password is not affected."
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <Label htmlFor="password">New password</Label>
          <div className="mt-1.5">
            <PasswordInput
              id="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              placeholder="At least 12 characters"
            />
          </div>
          <div className="mt-2">
            <StrengthMeter password={password} />
          </div>
        </div>

        <div>
          <Label htmlFor="confirmPassword">Confirm new password</Label>
          <div className="mt-1.5">
            <PasswordInput
              id="confirmPassword"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              aria-invalid={mismatch || undefined}
            />
          </div>
          {mismatch ? <p className="mt-1.5 text-xs text-destructive">Passwords do not match</p> : null}
        </div>

        {error ? <FormAlert>{error}</FormAlert> : null}

        <Button type="submit" className="w-full" size="lg" disabled={!canSubmit}>
          {submitting ? (
            <>
              <Loader2 className="animate-spin" /> Updating…
            </>
          ) : (
            "Update password"
          )}
        </Button>

        <p className="text-xs leading-relaxed text-muted-foreground">
          All other sessions are signed out when your password changes, and we email you a
          confirmation.
        </p>
      </form>
    </AuthShell>
  );
}
