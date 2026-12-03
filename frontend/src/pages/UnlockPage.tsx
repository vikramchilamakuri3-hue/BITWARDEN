import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Lock, LogOut, ShieldCheck } from "lucide-react";

import { AuthLayout, FormError, FormNotice } from "../components/AuthLayout";
import { PasswordInput } from "../components/PasswordInput";
import { errorMessage } from "../lib/format";
import { useAuth } from "../store/auth";

export default function UnlockPage() {
  const user = useAuth((state) => state.user);
  const unlock = useAuth((state) => state.unlock);
  const logout = useAuth((state) => state.logout);
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unlock(password);
      navigate("/app", { replace: true });
    } catch (caught) {
      setError(errorMessage(caught, "Could not unlock the vault"));
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Vault locked"
      subtitle="Your session is still valid, but the vault key was cleared from memory. Enter your master password to decrypt it again."
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="flex items-center gap-3 rounded-lg border border-line bg-raised/60 px-3 py-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-panel text-xs font-semibold uppercase text-ink">
            {user?.email.slice(0, 2) ?? "?"}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink">{user?.email}</p>
            <p className="text-xs text-muted">Signed in</p>
          </div>
          <Lock size={16} className="ml-auto text-muted" />
        </div>

        <div>
          <label className="label" htmlFor="master-password">
            Master password
          </label>
          <PasswordInput
            id="master-password"
            value={password}
            onChange={setPassword}
            placeholder="Your master password"
            autoComplete="current-password"
            ariaLabel="Master password"
          />
        </div>

        <FormError message={error} />

        <button type="submit" className="btn-primary w-full py-2.5" disabled={busy || !password}>
          {busy ? "Decrypting…" : "Unlock vault"}
        </button>

        <div className="flex items-center justify-between text-sm">
          <Link to="/forgot-password" className="text-muted hover:text-ink">
            Forgot master password?
          </Link>
          <button
            type="button"
            className="inline-flex items-center gap-1 text-muted hover:text-ink"
            onClick={async () => {
              await logout();
              navigate("/login", { replace: true });
            }}
          >
            <LogOut size={14} /> Sign out
          </button>
        </div>

        <FormNotice>
          <span className="inline-flex items-start gap-2">
            <ShieldCheck size={15} className="mt-0.5 shrink-0" />
            Unlocking happens entirely in this tab: the password is stretched with PBKDF2 and used
            to unwrap your vault key locally.
          </span>
        </FormNotice>
      </form>
    </AuthLayout>
  );
}
