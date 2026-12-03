import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, Copy, ShieldCheck } from "lucide-react";

import { AuthLayout, FormError, FormNotice } from "../components/AuthLayout";
import { Modal } from "../components/Modal";
import { PasswordInput } from "../components/PasswordInput";
import { StrengthMeter } from "../components/StrengthMeter";
import { api } from "../lib/api";
import {
  createAccountKeys,
  deriveAuthHash,
  generateRecoveryCode,
  makeKdfConfiguration,
  recoverVaultKey,
  rewrapVaultKey,
  rewrapWithRecoveryCode,
  zeroize,
  type KdfConfiguration,
} from "../lib/crypto";
import { errorMessage } from "../lib/format";
import { copyToClipboard, useUi } from "../store/ui";

interface Prepared {
  email_masked: string;
  kdf_configuration: KdfConfiguration;
  recovery_key_material: string | null;
  has_recovery_code: boolean;
}

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const pushToast = useUi((state) => state.pushToast);

  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [prepareError, setPrepareError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [acceptLoss, setAcceptLoss] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newRecoveryCode, setNewRecoveryCode] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setPrepareError("This reset link is missing its token.");
      return;
    }
    api
      .resetPasswordPrepare(token)
      .then(setPrepared)
      .catch((caught) => setPrepareError(errorMessage(caught, "This reset link is not valid")));
  }, [token]);

  const usingRecovery = recoveryCode.trim().length > 0;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!prepared) return;
    if (password.length < 10) {
      setError("Use at least 10 characters for your master password.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    if (!usingRecovery && !acceptLoss) {
      setError("Confirm that you understand your existing items stay locked without a recovery code.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const iterations = prepared.kdf_configuration.iterations;

      if (usingRecovery) {
        if (!prepared.recovery_key_material) throw new Error("This account has no recovery code on file");
        const vaultKey = await recoverVaultKey(recoveryCode, prepared.recovery_key_material);
        const kdf = makeKdfConfiguration(iterations);
        const authHash = await deriveAuthHash(password, kdf);
        const keyMaterial = await rewrapVaultKey(password, vaultKey, kdf);
        const freshRecovery = generateRecoveryCode();
        const recoveryMaterial = await rewrapWithRecoveryCode(freshRecovery, vaultKey);

        await api.resetPassword({
          token,
          auth_hash: authHash,
          kdf_configuration: kdf,
          encrypted_key_material: keyMaterial,
          recovery_key_material: recoveryMaterial,
        });

        zeroize(vaultKey);
        setNewRecoveryCode(freshRecovery);
      } else {
        const keys = await createAccountKeys(password, iterations);
        await api.resetPassword({
          token,
          auth_hash: keys.authHash,
          kdf_configuration: keys.kdf,
          encrypted_key_material: keys.encryptedKeyMaterial,
          recovery_key_material: keys.recoveryKeyMaterial,
        });
        setNewRecoveryCode(keys.recoveryCode);
      }

      pushToast("Master password updated", "success");
    } catch (caught) {
      setError(errorMessage(caught, "Could not reset the master password"));
    } finally {
      setBusy(false);
    }
  };

  if (prepareError) {
    return (
      <AuthLayout title="Reset link unavailable" subtitle="The link may have expired or already been used.">
        <div className="space-y-4">
          <FormError message={prepareError} />
          <Link to="/forgot-password" className="btn-primary w-full py-2.5">
            Request a new link
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Choose a new master password"
      subtitle={
        prepared
          ? `Resetting the vault for ${prepared.email_masked}.`
          : "Checking your reset link…"
      }
      footer={
        <p>
          <Link to="/login" className="font-medium text-accent hover:underline">
            Back to sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="new-password">
            New master password
          </label>
          <PasswordInput
            id="new-password"
            value={password}
            onChange={setPassword}
            placeholder="At least 10 characters"
            ariaLabel="New master password"
          />
          <div className="mt-2">
            <StrengthMeter password={password} />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="confirm-password">
            Confirm new master password
          </label>
          <input
            id="confirm-password"
            type="password"
            className="input"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            autoComplete="new-password"
            required
          />
        </div>

        {prepared?.has_recovery_code ? (
          <div>
            <label className="label" htmlFor="recovery-code">
              Recovery code
            </label>
            <input
              id="recovery-code"
              className="input font-mono uppercase tracking-wider"
              value={recoveryCode}
              onChange={(event) => setRecoveryCode(event.target.value)}
              placeholder="XXXX-XXXX-XXXX-…"
              spellCheck={false}
            />
            <p className="mt-1 text-xs text-muted">
              Required to keep your existing vault items readable. Without it, the old ciphertext
              stays locked forever — new items still work.
            </p>
          </div>
        ) : (
          <FormNotice tone="warn">
            <span className="inline-flex items-start gap-2">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              No recovery code is stored for this account, so existing items cannot be decrypted
              after this reset.
            </span>
          </FormNotice>
        )}

        {!usingRecovery ? (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-raised/50 p-3 text-xs leading-relaxed text-muted">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[rgb(var(--c-accent))]"
              checked={acceptLoss}
              onChange={(event) => setAcceptLoss(event.target.checked)}
            />
            <span>
              I understand that without the recovery code my existing vault items cannot be
              decrypted, by me or by anyone else.
            </span>
          </label>
        ) : null}

        <FormError message={error} />

        <button type="submit" className="btn-primary w-full py-2.5" disabled={busy || !prepared}>
          {busy ? "Re-wrapping your vault key…" : "Set new master password"}
        </button>
      </form>

      <Modal
        open={Boolean(newRecoveryCode)}
        onClose={() => navigate("/login", { replace: true })}
        title="Your new recovery code"
        description="Shown once. Save it offline before you continue."
        size="sm"
        footer={
          <button type="button" className="btn-primary" onClick={() => navigate("/login", { replace: true })}>
            Continue to sign in
          </button>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-raised p-4 text-center">
            <p className="select-all break-all font-mono text-sm tracking-wider text-ink">{newRecoveryCode}</p>
          </div>
          <button
            type="button"
            className="btn-secondary w-full"
            onClick={() => newRecoveryCode && void copyToClipboard(newRecoveryCode, "Recovery code copied")}
          >
            <Copy size={15} /> Copy code
          </button>
          <FormNotice tone="success">
            <span className="inline-flex items-start gap-2">
              <ShieldCheck size={15} className="mt-0.5 shrink-0" />
              Your vault key was re-wrapped locally. The server only ever saw ciphertext.
            </span>
          </FormNotice>
        </div>
      </Modal>
    </AuthLayout>
  );
}
