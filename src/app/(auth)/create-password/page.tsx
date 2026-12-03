"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { AuthShell, FormAlert } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { StrengthMeter } from "@/components/auth/strength-meter";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/client/api";
import { clearSignupSession, readSignupSession } from "@/lib/client/signup-session";
import { estimateStrength } from "@/lib/crypto/generator";

const RULES = [
  { id: "length", label: "At least 12 characters", test: (value: string) => value.length >= 12 },
  { id: "lower", label: "A lowercase letter", test: (value: string) => /[a-z]/.test(value) },
  { id: "upper", label: "An uppercase letter", test: (value: string) => /[A-Z]/.test(value) },
  { id: "number", label: "A number", test: (value: string) => /[0-9]/.test(value) },
  { id: "symbol", label: "A symbol", test: (value: string) => /[^A-Za-z0-9]/.test(value) },
];

export default function CreatePasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const session = readSignupSession();
    if (!session?.verificationToken) {
      router.replace("/signup");
      return;
    }
    setEmail(session.email);
    setVerificationToken(session.verificationToken);
    setReady(true);
  }, [router]);

  const strength = useMemo(() => estimateStrength(password), [password]);
  const rulesPassed = RULES.every((rule) => rule.test(password));
  const mismatch = confirmPassword.length > 0 && password !== confirmPassword;
  const canSubmit =
    ready && rulesPassed && strength.score >= 2 && !mismatch && confirmPassword.length > 0 && !submitting;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await postJson("/api/auth/create-account", {
        email,
        password,
        confirmPassword,
        verificationToken,
      });
      clearSignupSession();
      toast.success("Account created", { description: "Sign in with your new password." });
      router.push("/login?created=1");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create your account");
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Create your account password"
      subtitle="This signs you in. It is separate from your master password, which you'll set after signing in."
      footer={
        <Link href="/signup" className="hover:text-foreground">
          Start over
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="rounded-lg border bg-muted/50 px-3 py-2 text-sm">
          <span className="text-muted-foreground">Creating an account for </span>
          <span className="font-medium text-foreground">{email || "…"}</span>
        </div>

        <div>
          <Label htmlFor="password">Password</Label>
          <div className="mt-1.5">
            <PasswordInput
              id="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              placeholder="At least 12 characters"
              aria-describedby="password-rules"
            />
          </div>
          <div className="mt-2">
            <StrengthMeter password={password} />
          </div>

          <ul id="password-rules" className="mt-3 grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
            {RULES.map((rule) => {
              const passed = rule.test(password);
              return (
                <li
                  key={rule.id}
                  className={passed ? "flex items-center gap-1.5 text-success" : "flex items-center gap-1.5 text-muted-foreground"}
                >
                  {passed ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                  {rule.label}
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <Label htmlFor="confirmPassword">Confirm password</Label>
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
              <Loader2 className="animate-spin" /> Creating account…
            </>
          ) : (
            "Create account"
          )}
        </Button>

        <p className="text-xs leading-relaxed text-muted-foreground">
          We store only a one-way hash of this password. Your vault will be protected by a separate
          master password that never leaves your browser.
        </p>
      </form>
    </AuthShell>
  );
}
