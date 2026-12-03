import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, MailCheck, XCircle } from "lucide-react";

import { AuthLayout, FormNotice } from "../components/AuthLayout";
import { api } from "../lib/api";
import { errorMessage } from "../lib/format";

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const emailParam = params.get("email") ?? "";

  const [state, setState] = useState<"idle" | "verifying" | "verified" | "failed">(
    token ? "verifying" : "idle",
  );
  const [message, setMessage] = useState<string | null>(null);
  const [email, setEmail] = useState(emailParam);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendResult, setResendResult] = useState<string | null>(null);
  const [devToken, setDevToken] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    (async () => {
      try {
        await api.verifyEmail(token);
        setState("verified");
      } catch (caught) {
        setState("failed");
        setMessage(errorMessage(caught, "This verification link is not valid"));
      }
    })();
  }, [token]);

  const resend = async () => {
    setResendBusy(true);
    setResendResult(null);
    try {
      const result = await api.resendVerification(email);
      setResendResult(result.message);
      setDevToken(result.dev_token);
    } catch (caught) {
      setResendResult(errorMessage(caught, "Could not resend the link"));
    } finally {
      setResendBusy(false);
    }
  };

  return (
    <AuthLayout
      title={state === "verified" ? "Email verified" : "Verify your email"}
      subtitle={
        state === "verified"
          ? "Your account is ready. Sign in to unlock your vault."
          : "We send a single-use link to confirm the address on your account."
      }
      footer={
        <p>
          <Link to="/login" className="font-medium text-accent hover:underline">
            Back to sign in
          </Link>
        </p>
      }
    >
      <div className="space-y-5">
        {state === "verifying" ? (
          <FormNotice>Checking your verification link…</FormNotice>
        ) : null}

        {state === "verified" ? (
          <div className="flex items-start gap-3 rounded-lg border border-ok/30 bg-ok/10 px-3 py-3 text-sm text-ok">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
            <span>Your email address is verified. You can sign in now.</span>
          </div>
        ) : null}

        {state === "failed" ? (
          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-3 text-sm text-danger">
              <XCircle size={18} className="mt-0.5 shrink-0" />
              <span>{message}</span>
            </div>
            <p className="text-sm text-muted">Request a fresh link below.</p>
          </div>
        ) : null}

        {state !== "verified" ? (
          <div className="space-y-3">
            <div>
              <label className="label" htmlFor="email">
                Email address
              </label>
              <input
                id="email"
                type="email"
                className="input"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <button
              type="button"
              className="btn-secondary w-full"
              onClick={() => void resend()}
              disabled={resendBusy || email.trim().length < 4}
            >
              <MailCheck size={15} />
              {resendBusy ? "Sending…" : "Resend verification link"}
            </button>
            {resendResult ? <FormNotice>{resendResult}</FormNotice> : null}
            {devToken ? (
              <FormNotice tone="warn">
                Development mode:{" "}
                <Link to={`/verify-email?token=${devToken}`} className="underline">
                  open the verification link
                </Link>
                . Configure SMTP to deliver this by email.
              </FormNotice>
            ) : null}
          </div>
        ) : (
          <Link to="/login" className="btn-primary w-full py-2.5">
            Continue to sign in
          </Link>
        )}
      </div>
    </AuthLayout>
  );
}
