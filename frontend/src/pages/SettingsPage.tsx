import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  MonitorSmartphone,
  Moon,
  Palette,
  ShieldCheck,
  Sun,
  UserCog,
} from "lucide-react";

import { ConfirmDialog } from "../components/ConfirmDialog";
import { FormError, FormNotice } from "../components/AuthLayout";
import { Modal } from "../components/Modal";
import { PasswordInput } from "../components/PasswordInput";
import { StrengthMeter } from "../components/StrengthMeter";
import { api } from "../lib/api";
import { deriveAuthHash } from "../lib/crypto";
import { errorMessage, formatDate, formatDateTime } from "../lib/format";
import { useAuth } from "../store/auth";
import { copyToClipboard, useUi } from "../store/ui";

interface SessionRow {
  id: string;
  created_at: string;
  expires_at: string;
  user_agent: string | null;
  ip_address: string | null;
}

export default function SettingsPage() {
  const user = useAuth((state) => state.user);
  const changeMasterPassword = useAuth((state) => state.changeMasterPassword);
  const logout = useAuth((state) => state.logout);
  const kdf = useAuth((state) => state.kdf);
  const theme = useUi((state) => state.theme);
  const setTheme = useUi((state) => state.setTheme);
  const pushToast = useUi((state) => state.pushToast);
  const navigate = useNavigate();

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmNext, setConfirmNext] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [newRecovery, setNewRecovery] = useState<string | null>(null);

  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [sessionsBusy, setSessionsBusy] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    api
      .sessions()
      .then(setSessions)
      .catch(() => setSessions([]));
  }, []);

  const submitPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (next.length < 10) {
      setPasswordError("Use at least 10 characters.");
      return;
    }
    if (next !== confirmNext) {
      setPasswordError("The two new passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    setPasswordError(null);
    try {
      const result = await changeMasterPassword(current, next);
      setNewRecovery(result.recoveryCode);
      setCurrent("");
      setNext("");
      setConfirmNext("");
    } catch (caught) {
      setPasswordError(errorMessage(caught, "Could not change the master password"));
    } finally {
      setPasswordBusy(false);
    }
  };

  const deleteAccount = async () => {
    if (!deletePassword) {
      setDeleteError("Enter your master password to confirm.");
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      if (!kdf) throw new Error("Key material unavailable");
      const authHash = await deriveAuthHash(deletePassword, kdf);
      await api.deleteAccount(authHash);
      await logout();
      navigate("/register", { replace: true });
    } catch (caught) {
      setDeleteError(errorMessage(caught, "Could not delete the account"));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-ink">
          <UserCog size={22} className="text-accent" /> Account settings
        </h1>
        <p className="mt-1 text-sm text-muted">Manage your account, keys and sessions.</p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-ink">Account</h2>
          <dl className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Email</dt>
              <dd className="truncate font-medium text-ink">{user?.email}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Email verified</dt>
              <dd className="inline-flex items-center gap-1 text-ok">
                {user?.is_verified ? (
                  <>
                    <Check size={14} /> Verified
                  </>
                ) : (
                  <span className="text-warn">Pending</span>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Member since</dt>
              <dd className="text-ink">{user ? formatDate(user.created_at) : "—"}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Last sign-in</dt>
              <dd className="text-ink">{user?.last_login_at ? formatDateTime(user.last_login_at) : "—"}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Key derivation</dt>
              <dd className="font-mono text-xs text-ink">
                {kdf ? `PBKDF2-SHA256 · ${kdf.iterations.toLocaleString("en-US")}` : "—"}
              </dd>
            </div>
          </dl>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink">
            <Palette size={15} /> Appearance
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: "light", label: "Light", icon: Sun },
                { id: "dark", label: "Dark", icon: Moon },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setTheme(option.id)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-3 text-sm transition-colors ${
                  theme === option.id
                    ? "border-accent bg-accent-soft text-ink"
                    : "border-line bg-panel text-muted hover:bg-raised"
                }`}
              >
                <option.icon size={16} /> {option.label}
              </button>
            ))}
          </div>
          <div className="mt-4 rounded-lg border border-line bg-raised/50 p-3 text-xs leading-relaxed text-muted">
            <span className="mb-1 flex items-center gap-1.5 font-medium text-ink">
              <ShieldCheck size={13} /> What is stored where
            </span>
            Your theme preference is the only thing kept in localStorage. The vault key and access
            token stay in memory and vanish when the tab closes.
          </div>
        </section>

        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-ink">
            <KeyRound size={15} /> Change master password
          </h2>
          <p className="mb-4 text-xs text-muted">
            Only the key material is re-wrapped: your vault items are not re-encrypted, and the
            server never learns either password.
          </p>

          <form onSubmit={submitPassword} className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="current-password">
                Current password
              </label>
              <PasswordInput
                id="current-password"
                value={current}
                onChange={setCurrent}
                autoComplete="current-password"
                ariaLabel="Current master password"
              />
            </div>
            <div>
              <label className="label" htmlFor="new-password">
                New password
              </label>
              <PasswordInput
                id="new-password"
                value={next}
                onChange={setNext}
                ariaLabel="New master password"
              />
              <div className="mt-2">
                <StrengthMeter password={next} compact />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="confirm-new">
                Confirm new password
              </label>
              <input
                id="confirm-new"
                type="password"
                className="input"
                value={confirmNext}
                onChange={(event) => setConfirmNext(event.target.value)}
                autoComplete="new-password"
              />
            </div>

            <div className="sm:col-span-3">
              <FormError message={passwordError} />
            </div>

            <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
              <button type="submit" className="btn-primary" disabled={passwordBusy}>
                {passwordBusy ? "Re-wrapping…" : "Update master password"}
              </button>
              <span className="text-xs text-muted">
                You will be signed out of every device afterwards.
              </span>
            </div>
          </form>
        </section>

        <section className="card p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <MonitorSmartphone size={15} /> Active sessions
            </h2>
            <button
              type="button"
              className="btn-secondary text-xs"
              disabled={sessionsBusy || sessions.length === 0}
              onClick={async () => {
                setSessionsBusy(true);
                try {
                  await api.revokeSessions();
                  setSessions([]);
                  pushToast("All sessions signed out", "success");
                  await logout();
                  navigate("/login", { replace: true });
                } catch (caught) {
                  pushToast(errorMessage(caught, "Could not revoke sessions"), "error");
                } finally {
                  setSessionsBusy(false);
                }
              }}
            >
              Sign out everywhere
            </button>
          </div>

          {sessions.length === 0 ? (
            <p className="text-sm text-muted">No other sessions recorded.</p>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {sessions.map((session) => (
                <li key={session.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ink">
                      {session.user_agent?.slice(0, 64) || "Unknown device"}
                    </p>
                    <p className="text-xs text-muted">
                      {session.ip_address ?? "unknown IP"} · started {formatDateTime(session.created_at)}
                    </p>
                  </div>
                  <span className="chip shrink-0">expires {formatDate(session.expires_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card border-danger/30 p-5 lg:col-span-2">
          <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-danger">
            <AlertTriangle size={15} /> Delete account
          </h2>
          <p className="mb-4 text-xs leading-relaxed text-muted">
            Permanently removes your account and every encrypted item, folder and session. Because
            the vault is zero-knowledge, this data cannot be recovered by anyone.
          </p>
          <button type="button" className="btn-danger" onClick={() => setDeleteOpen(true)}>
            Delete my account
          </button>
        </section>
      </div>

      <p className="text-center text-[11px] text-muted">
        Aegis Vault v1.0.0 · AES-256-GCM · PBKDF2-SHA256 · built for self-hosting
      </p>

      <Modal
        open={Boolean(newRecovery)}
        onClose={() => navigate("/login", { replace: true })}
        title="Master password changed"
        description="Your new recovery code is shown once. Save it before signing in again."
        size="sm"
        footer={
          <button type="button" className="btn-primary" onClick={() => navigate("/login", { replace: true })}>
            Go to sign in
          </button>
        }
      >
        <div className="space-y-3">
          <div className="rounded-xl border border-line bg-raised p-4 text-center">
            <p className="select-all break-all font-mono text-sm tracking-wider text-ink">{newRecovery}</p>
          </div>
          <button
            type="button"
            className="btn-secondary w-full"
            onClick={() => newRecovery && void copyToClipboard(newRecovery, "Recovery code copied")}
          >
            <Copy size={15} /> Copy code
          </button>
          <FormNotice tone="warn">
            All sessions were revoked. Sign in again with your new master password.
          </FormNotice>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete your account permanently?"
        description={
          <div className="space-y-3">
            <p>This erases every item, folder and session. It cannot be undone.</p>
            <div>
              <label className="label" htmlFor="delete-password">
                Master password
              </label>
              <PasswordInput
                id="delete-password"
                value={deletePassword}
                onChange={setDeletePassword}
                autoComplete="current-password"
                ariaLabel="Master password confirmation"
              />
            </div>
            <FormError message={deleteError} />
          </div>
        }
        confirmLabel="Delete everything"
        busy={deleteBusy}
        onConfirm={() => void deleteAccount()}
        onCancel={() => {
          setDeleteOpen(false);
          setDeletePassword("");
          setDeleteError(null);
        }}
      />
    </div>
  );
}
