import { create } from "zustand";

import { api, setAccessToken, type ApiUser } from "../lib/api";
import {
  createAccountKeys,
  deriveAuthHash,
  generateRecoveryCode,
  makeKdfConfiguration,
  rewrapVaultKey,
  rewrapWithRecoveryCode,
  unlockVaultKey,
  zeroize,
  type KdfConfiguration,
} from "../lib/crypto";

export type AuthStatus = "initialising" | "anonymous" | "locked" | "unlocked";

interface AuthState {
  user: ApiUser | null;
  status: AuthStatus;
  /** AES-256-GCM vault key. Lives in memory only — never localStorage. */
  vaultKey: Uint8Array | null;
  kdf: KdfConfiguration | null;

  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (
    email: string,
    password: string,
  ) => Promise<{ verificationToken: string | null; recoveryCode: string }>;
  unlock: (password: string) => Promise<void>;
  lock: () => void;
  logout: () => Promise<void>;
  changeMasterPassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<{ recoveryCode: string }>;
}

export const useAuth = create<AuthState>()((set, get) => ({
  user: null,
  status: "initialising",
  vaultKey: null,
  kdf: null,

  /** Silent session restore: the httpOnly refresh cookie decides. */
  async bootstrap() {
    try {
      const user = await api.me();
      const settings = await api.securitySettings();
      set({ user, kdf: settings.kdf_configuration, status: "locked" });
    } catch {
      setAccessToken(null);
      set({ user: null, vaultKey: null, kdf: null, status: "anonymous" });
    }
  },

  async login(email, password) {
    const normalised = email.trim().toLowerCase();
    const { kdf_configuration } = await api.kdfParams(normalised);
    const authHash = await deriveAuthHash(password, kdf_configuration);
    const session = await api.login(normalised, authHash);
    setAccessToken(session.access_token);

    const settings = await api.securitySettings();
    const vaultKey = await unlockVaultKey(
      password,
      settings.kdf_configuration,
      settings.encrypted_key_material,
    );

    set({
      user: session.user,
      kdf: settings.kdf_configuration,
      vaultKey,
      status: "unlocked",
    });
  },

  async register(email, password) {
    const normalised = email.trim().toLowerCase();
    const keys = await createAccountKeys(password);
    const response = await api.register({
      email: normalised,
      auth_hash: keys.authHash,
      kdf_configuration: keys.kdf,
      encrypted_key_material: keys.encryptedKeyMaterial,
      recovery_key_material: keys.recoveryKeyMaterial,
    });
    return {
      verificationToken: response.dev_verification_token,
      recoveryCode: keys.recoveryCode,
    };
  },

  async unlock(password) {
    const { user, kdf } = get();
    if (!user || !kdf) throw new Error("No account is loaded");
    const settings = await api.securitySettings();
    const vaultKey = await unlockVaultKey(
      password,
      settings.kdf_configuration,
      settings.encrypted_key_material,
    );
    set({ vaultKey, kdf: settings.kdf_configuration, status: "unlocked" });
  },

  lock() {
    const { vaultKey } = get();
    zeroize(vaultKey);
    set({ vaultKey: null, status: get().user ? "locked" : "anonymous" });
  },

  async logout() {
    try {
      await api.logout();
    } finally {
      setAccessToken(null);
      const { vaultKey } = get();
      zeroize(vaultKey);
      set({ user: null, vaultKey: null, kdf: null, status: "anonymous" });
    }
  },

  async changeMasterPassword(currentPassword, newPassword) {
    const { user, vaultKey } = get();
    if (!user || !vaultKey) throw new Error("Unlock the vault before changing the master password");

    const settings = await api.securitySettings();
    // Proves the current password locally (GCM tag) before touching the server.
    await unlockVaultKey(
      currentPassword,
      settings.kdf_configuration,
      settings.encrypted_key_material,
    );
    const currentAuthHash = await deriveAuthHash(currentPassword, settings.kdf_configuration);

    const newKdf = makeKdfConfiguration(settings.kdf_configuration.iterations);
    const newAuthHash = await deriveAuthHash(newPassword, newKdf);
    const newKeyMaterial = await rewrapVaultKey(newPassword, vaultKey, newKdf);

    const newRecoveryCode = generateRecoveryCode();
    const newRecoveryMaterial = await rewrapWithRecoveryCode(newRecoveryCode, vaultKey);

    await api.changeMasterPassword({
      current_auth_hash: currentAuthHash,
      new_auth_hash: newAuthHash,
      kdf_configuration: newKdf,
      encrypted_key_material: newKeyMaterial,
      recovery_key_material: newRecoveryMaterial,
    });

    // The server revoked every session; the user signs in again.
    setAccessToken(null);
    zeroize(vaultKey);
    set({ user: null, vaultKey: null, kdf: null, status: "anonymous" });
    return { recoveryCode: newRecoveryCode };
  },
}));
