import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Copy, ShieldAlert } from "lucide-react";

import { AuthLayout, FormError, FormNotice } from "../components/AuthLayout";
import { Modal } from "../components/Modal";
import { PasswordInput } from "../components/PasswordInput";
import { StrengthMeter } from "../components/StrengthMeter";
import { estimateStrength } from "../lib/generator";
import { errorMessage } from "../lib/format";
import { useAuth } from "../store/auth";
import { copyToClipboard } from "../store/ui";

export default function RegisterPage() {
  const register = useAuth((state) => state.register);
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);

  const strength = useMemo(() => estimateStrength(password), [password]);
  const mismatch = confirm.length > 0 && password !== confirm;
  const canSubmit =
    email.trim().length > 3 &&
    password.length >= 10 &&
    strength.score >= 2 &&
    !mismatch &&
    accepted &&
    !busy;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const result = await register(email, password);
      setRecoveryCode(result.recoveryCode);
      setVerificationToken(result.verificationToken);
    } catch (caught) {
      setError(errorMessage(caught, "Could not create the account"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Create your vault"
      subtitle="Your master password is the only key to your data. We cannot reset it, and we never see it."
      footer={
        <p>
          Already registered?{" "}
          <Link to="/login" className="font-medium text-accent hover:underline">
            Sign in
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
          <label className="label" htmlFor="password">
            Master password
          </label>
          <PasswordInput
            id="password"
            value={password}
            onChange={setPassword}
            placeholder="At least 10 characters"
            ariaLabel="Master password"
          />
          <div className="mt-2">
            <StrengthMeter password={password} />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="confirm">
            Confirm master password
          </label>
          <input
            id="confirm"
            type="password"
            className={`input ${mismatch ? "border-danger" : ""}`}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            autoComplete="new-password"
            required
          />
          {mismatch ? <p className="mt-1 text-xs text-danger">Passwords do not match</p> : null}
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-raised/50 p-3 text-xs leading-relaxed text-muted">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[rgb(var(--c-accent))]"
            checked={accepted}
            onChange={(event) => setAccepted(event.target.checked)}
          />
          <span>
            I understand that losing both my master password and my recovery code means my vault
            cannot be decrypted by anyone, including the server operator.
          </span>
        </label>

        <FormError message={error} />

        <button type="submit" className="btn-primary w-full py-2.5" disabled={!canSubmit}>
          {busy ? "Deriving keys…" : "Create account"}
        </button>
      </form>

      <Modal
        open={Boolean(recoveryCode)}
        onClose={() => navigate(`/verify-email${verificationToken ? `?token=${verificationToken}` : `?email=${encodeURIComponent(email)}`}`)}
        title="Save your recovery code"
        description="This is the only way back into your vault if you forget your master password. It is shown once and never stored anywhere."
        size="sm"
        footer={
          <button
            type="button"
            className="btn-primary"
            onClick={() =>
              navigate(
                `/verify-email${verificationToken ? `?token=${verificationToken}` : `?email=${encodeURIComponent(email)}`}`,
              )
            }
          >
            I have saved it
          </button>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-raised p-4 text-center">
            <p className="select-all break-all font-mono text-sm tracking-wider text-ink">{recoveryCode}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-secondary flex-1"
              onClick={() => recoveryCode && void copyToClipboard(recoveryCode, "Recovery code copied")}
            >
              <Copy size={15} /> Copy code
            </button>
            <button
              type="button"
              className="btn-secondary flex-1"
              onClick={() => {
                const blob = new Blob(
                  [
                    `Aegis Vault recovery code\n\nAccount: ${email}\nCode: ${recoveryCode}\n\nKeep this offline. Anyone with this code can unlock your vault.\n`,
                  ],
                  { type: "text/plain" },
                );
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement("a");
                anchor.href = url;
                anchor.download = "aegis-recovery-code.txt";
                anchor.click();
                URL.revokeObjectURL(url);
              }}
            >
              Download
            </button>
          </div>
          <FormNotice tone="warn">
            <span className="inline-flex items-start gap-2">
              <ShieldAlert size={15} className="mt-0.5 shrink-0" />
              Store it in a safe, offline place — a printed sheet or a hardware-backed note. Treat it
              like the key to a safe.
            </span>
          </FormNotice>
        </div>
      </Modal>
    </AuthLayout>
  );
}
