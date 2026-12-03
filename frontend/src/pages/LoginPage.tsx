import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff } from "lucide-react";

import { AuthLayout, FormError, FormNotice } from "../components/AuthLayout";
import { errorMessage } from "../lib/format";
import { useAuth } from "../store/auth";

export default function LoginPage() {
  const login = useAuth((state) => state.login);
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setUnverified(false);
    try {
      await login(email, password);
      navigate("/app", { replace: true });
    } catch (caught) {
      const message = errorMessage(caught, "Could not sign in");
      setError(message);
      if (/verif/i.test(message)) setUnverified(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in with your master password. It is used locally to derive your keys and is never sent to the server."
      footer={
        <p>
          New here?{" "}
          <Link to="/register" className="font-medium text-accent hover:underline">
            Create an account
          </Link>
        </p>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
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
            autoComplete="username"
            required
            placeholder="you@example.com"
          />
        </div>

        <div>
          <label className="label" htmlFor="master-password">
            Master password
          </label>
          <div className="relative">
            <input
              id="master-password"
              type={visible ? "text" : "password"}
              className="input pr-10"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              placeholder="Your master password"
            />
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink"
              onClick={() => setVisible((current) => !current)}
              aria-label={visible ? "Hide password" : "Show password"}
            >
              {visible ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <FormError message={error} />

        {unverified ? (
          <FormNotice tone="warn">
            Your email is not verified yet.{" "}
            <Link to={`/verify-email?email=${encodeURIComponent(email)}`} className="underline">
              Verify it now
            </Link>
            .
          </FormNotice>
        ) : null}

        <button type="submit" className="btn-primary w-full py-2.5" disabled={busy}>
          {busy ? "Deriving keys…" : "Unlock vault"}
          {!busy ? <ArrowRight size={16} /> : null}
        </button>

        <div className="flex items-center justify-between text-sm">
          <Link to="/forgot-password" className="text-muted hover:text-ink">
            Forgot master password?
          </Link>
          <Link to="/register" className="text-muted hover:text-ink">
            Create account
          </Link>
        </div>
      </form>

      <div className="mt-6">
        <FormNotice>
          Key derivation uses PBKDF2-SHA256 with 600,000 iterations, then HKDF separates your
          authentication hash from your vault wrapping key.
        </FormNotice>
      </div>
    </AuthLayout>
  );
}
