import { useState } from "react";
import { Link } from "react-router-dom";
import { KeyRound, Mail } from "lucide-react";

import { AuthLayout, FormError, FormNotice } from "../components/AuthLayout";
import { api } from "../lib/api";
import { errorMessage } from "../lib/format";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [devToken, setDevToken] = useState<string | null>(null);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await api.forgotPassword(email);
      setMessage(result.message);
      setDevToken(result.dev_token);
    } catch (caught) {
      setError(errorMessage(caught, "Could not start the recovery flow"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your master password"
      subtitle="We email a single-use link. Because the vault is zero-knowledge, you will also need your recovery code to keep your existing items readable."
      footer={
        <p>
          Remembered it?{" "}
          <Link to="/login" className="font-medium text-accent hover:underline">
            Back to sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="email">
            Email address
          </label>
          <div className="relative">
            <Mail size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              id="email"
              type="email"
              className="input pl-9"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              placeholder="you@example.com"
            />
          </div>
        </div>

        <FormError message={error} />

        <button type="submit" className="btn-primary w-full py-2.5" disabled={busy || email.length < 4}>
          {busy ? "Sending…" : "Send reset link"}
        </button>

        {message ? <FormNotice tone="success">{message}</FormNotice> : null}

        {devToken ? (
          <FormNotice tone="warn">
            Development mode:{" "}
            <Link to={`/reset-password?token=${devToken}`} className="inline-flex items-center gap-1 underline">
              <KeyRound size={13} /> open the reset link
            </Link>
            . Connect a mail provider to deliver it instead.
          </FormNotice>
        ) : null}
      </form>
    </AuthLayout>
  );
}
