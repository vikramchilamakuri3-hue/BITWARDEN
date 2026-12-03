"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, MailCheck, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { AuthShell, FormAlert } from "@/components/auth/auth-shell";
import { OtpInput } from "@/components/auth/otp-input";
import { Button } from "@/components/ui/button";
import { ApiRequestError, friendlyAuthError, postJson } from "@/lib/client/api";
import { patchSignupSession, readSignupSession } from "@/lib/client/signup-session";

const RESEND_COOLDOWN_SECONDS = 60;

export default function VerifyEmailPage() {
  const router = useRouter();
  const params = useSearchParams();
  const emailFromQuery = params.get("email") ?? "";
  const [email, setEmail] = useState(emailFromQuery);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const [expiresIn, setExpiresIn] = useState(300);
  const autoSubmitted = useRef(false);

  useEffect(() => {
    const session = readSignupSession();
    if (session?.email) setEmail(session.email);
    else if (!emailFromQuery) router.replace("/signup");
  }, [emailFromQuery, router]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCooldown((current) => (current > 0 ? current - 1 : 0));
      setExpiresIn((current) => (current > 0 ? current - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const verify = useCallback(
    async (value: string) => {
      if (value.length !== 6 || submitting) return;
      setSubmitting(true);
      setError(null);
      setInvalid(false);
      try {
        const result = await postJson<{ verificationToken: string; email: string }>(
          "/api/auth/verify-otp",
          { email, code: value },
        );
        patchSignupSession({ verificationToken: result.verificationToken });
        toast.success("Email verified");
        router.push("/create-password");
      } catch (caught) {
        setInvalid(true);
        setCode("");
        const message =
          caught instanceof ApiRequestError
            ? caught.message
            : friendlyAuthError(caught instanceof Error ? caught.message : "Verification failed");
        setError(message);
      } finally {
        setSubmitting(false);
      }
    },
    [email, router, submitting],
  );

  const resend = async () => {
    setResending(true);
    setError(null);
    try {
      await postJson("/api/auth/send-otp", { email });
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setExpiresIn(300);
      setCode("");
      autoSubmitted.current = false;
      toast.success("A new code is on its way");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not resend the code");
    } finally {
      setResending(false);
    }
  };

  const mmss = useMemo(() => {
    const minutes = Math.floor(expiresIn / 60);
    const seconds = expiresIn % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  }, [expiresIn]);

  return (
    <AuthShell
      title="Check your email"
      subtitle={`We sent a six-digit code to ${email || "your inbox"}. It expires in five minutes.`}
      footer={
        <Link href="/signup" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> Use a different email
        </Link>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3 rounded-lg border bg-muted/50 px-3 py-2.5 text-sm">
          <MailCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="text-muted-foreground">
            Sent to <span className="font-medium text-foreground">{email}</span>
          </span>
          <span className="ml-auto text-xs tabular text-muted-foreground">
            {expiresIn > 0 ? `expires in ${mmss}` : "expired"}
          </span>
        </div>

        <OtpInput
          value={code}
          onChange={(value) => {
            setCode(value);
            if (error) setError(null);
            if (invalid) setInvalid(false);
            if (value.length === 6 && !autoSubmitted.current) {
              autoSubmitted.current = true;
              void verify(value);
            }
          }}
          onComplete={(value) => {
            if (!autoSubmitted.current) {
              autoSubmitted.current = true;
              void verify(value);
            }
          }}
          disabled={submitting}
          invalid={invalid}
        />

        {error ? <FormAlert>{error}</FormAlert> : null}

        <Button
          type="button"
          className="w-full"
          size="lg"
          disabled={code.length !== 6 || submitting}
          onClick={() => void verify(code)}
        >
          {submitting ? (
            <>
              <Loader2 className="animate-spin" /> Verifying…
            </>
          ) : (
            "Verify email"
          )}
        </Button>

        <div className="flex items-center justify-between text-sm">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void resend()}
            disabled={resending || cooldown > 0}
          >
            {resending ? "Sending…" : cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
          </Button>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5" /> Codes are single use
          </span>
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          Not seeing it? Check spam, or confirm the address is correct. Codes are rate limited to
          protect your account.
        </p>
      </div>
    </AuthShell>
  );
}
