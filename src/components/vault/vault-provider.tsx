"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { toast } from "sonner";

import {
  decryptJson,
  encryptJson,
  folderAad,
  itemAad,
  newId,
  rewrapVaultKey,
  unwrapVaultKey,
  wipe,
  type KdfParams,
} from "@/lib/crypto/vault";
import { createVaultKeyMaterial } from "@/lib/crypto/vault";
import { createClient } from "@/lib/supabase/client";
import type { Folder, FolderRow, ItemPayload, ItemType, VaultItem, VaultItemRow } from "@/types";
import { payloadWithDefaults } from "@/types";

export type VaultStatus = "loading" | "needs-setup" | "locked" | "unlocked" | "error";

interface SaveItemInput {
  id?: string;
  itemType: ItemType;
  payload: ItemPayload;
  folderId: string | null;
  isFavorite: boolean;
}

interface VaultContextValue {
  status: VaultStatus;
  user: User | null;
  error: string | null;
  items: VaultItem[];
  folders: Folder[];
  itemsLoading: boolean;
  autoLockMinutes: number;
  setupMasterPassword: (password: string) => Promise<void>;
  unlock: (password: string) => Promise<void>;
  lock: () => void;
  refresh: () => Promise<void>;
  saveItem: (input: SaveItemInput) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  restoreItem: (id: string) => Promise<void>;
  purgeItem: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  createFolder: (name: string) => Promise<void>;
  renameFolder: (id: string, name: string) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  changeMasterPassword: (current: string, next: string) => Promise<void>;
  setAutoLockMinutes: (minutes: number) => Promise<void>;
}

const VaultContext = React.createContext<VaultContextValue | null>(null);

export function useVault(): VaultContextValue {
  const context = React.useContext(VaultContext);
  if (!context) throw new Error("useVault must be used inside <VaultProvider>");
  return context;
}

const DEFAULT_AUTO_LOCK_MINUTES = 15;

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const supabase = React.useMemo(() => createClient(), []);

  const [status, setStatus] = React.useState<VaultStatus>("loading");
  const [user, setUser] = React.useState<User | null>(null);
  const [items, setItems] = React.useState<VaultItem[]>([]);
  const [folders, setFolders] = React.useState<Folder[]>([]);
  const [itemsLoading, setItemsLoading] = React.useState(false);
  const [autoLockMinutes, setAutoLockMinutesState] = React.useState(DEFAULT_AUTO_LOCK_MINUTES);

  // The vault key lives in a ref + state pair: never persisted anywhere.
  const vaultKeyRef = React.useRef<Uint8Array | null>(null);
  const kdfRef = React.useRef<KdfParams | null>(null);
  const wrappedKeyRef = React.useRef<string | null>(null);
  const autoLockTimer = React.useRef<number | null>(null);

  const clearKey = React.useCallback(() => {
    wipe(vaultKeyRef.current);
    vaultKeyRef.current = null;
  }, []);

  const loadFolders = React.useCallback(
    async (key: Uint8Array) => {
      const { data, error: foldersError } = await supabase
        .from("folders")
        .select("id, user_id, name, created_at, updated_at")
        .order("created_at", { ascending: true });

      if (foldersError) {
        console.error("folders", foldersError.message);
        return;
      }

      const decrypted = await Promise.all(
        ((data ?? []) as FolderRow[]).map(async (row) => {
          try {
            const name = await decryptJson<string>(key, row.name, folderAad(row.id));
            return { id: row.id, name, createdAt: row.created_at };
          } catch {
            return { id: row.id, name: "⚠ Undecryptable folder", createdAt: row.created_at };
          }
        }),
      );
      setFolders(decrypted);
    },
    [supabase],
  );

  const loadItems = React.useCallback(
    async (key: Uint8Array) => {
      setItemsLoading(true);
      const { data, error: itemsError } = await supabase
        .from("vault_items")
        .select("*")
        .order("updated_at", { ascending: false });

      if (itemsError) {
        console.error("vault_items", itemsError.message);
        setItemsLoading(false);
        toast.error("Could not load your vault", { description: itemsError.message });
        return;
      }

      const decrypted = await Promise.all(
        ((data ?? []) as VaultItemRow[]).map(async (row) => {
          try {
            const payload = await decryptJson<Partial<ItemPayload>>(
              key,
              row.encrypted_payload,
              itemAad(row.id),
            );
            return { ...row, payload: payloadWithDefaults(payload), decrypted: true } as VaultItem;
          } catch {
            return {
              ...row,
              payload: payloadWithDefaults({ name: "⚠ Item could not be decrypted" }),
              decrypted: false,
            } as VaultItem;
          }
        }),
      );

      setItems(decrypted);
      setItemsLoading(false);
    },
    [supabase],
  );

  const refresh = React.useCallback(async () => {
    const key = vaultKeyRef.current;
    if (!key) return;
    await Promise.all([loadItems(key), loadFolders(key)]);
  }, [loadFolders, loadItems]);

  // --------------------------------------------------------------------- //
  // Session + vault bootstrap
  // --------------------------------------------------------------------- //
  React.useEffect(() => {
    let cancelled = false;

    (async () => {
      // "Keep me signed in" was off: a session that outlived the browser ends here.
      const remember = window.localStorage.getItem("aegis.remember");
      const active = window.sessionStorage.getItem("aegis.session-active");
      if (remember === "0" && !active) {
        await supabase.auth.signOut().catch(() => undefined);
        router.replace("/login");
        return;
      }
      window.sessionStorage.setItem("aegis.session-active", "1");

      const {
        data: { user: currentUser },
        error: userError,
      } = await supabase.auth.getUser();

      if (cancelled) return;

      if (userError || !currentUser) {
        router.replace("/login");
        return;
      }

      setUser(currentUser);

      const [{ data: keyRow }, { data: prefs }] = await Promise.all([
        supabase
          .from("vault_keys")
          .select("kdf_params, wrapped_vault_key")
          .eq("user_id", currentUser.id)
          .maybeSingle(),
        supabase
          .from("user_preferences")
          .select("auto_lock_timeout")
          .eq("user_id", currentUser.id)
          .maybeSingle(),
      ]);

      if (cancelled) return;

      if (prefs?.auto_lock_timeout) {
        setAutoLockMinutesState(prefs.auto_lock_timeout as number);
      }

      if (!keyRow) {
        setStatus("needs-setup");
        return;
      }

      kdfRef.current = keyRow.kdf_params as KdfParams;
      wrappedKeyRef.current = keyRow.wrapped_vault_key as string;
      setStatus("locked");
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --------------------------------------------------------------------- //
  // Locking
  // --------------------------------------------------------------------- //
  const lock = React.useCallback(() => {
    if (!vaultKeyRef.current) return;
    clearKey();
    setItems([]);
    setFolders([]);
    setStatus((current) => (current === "unlocked" ? "locked" : current));
    if (autoLockTimer.current) window.clearTimeout(autoLockTimer.current);
  }, [clearKey]);

  const scheduleAutoLock = React.useCallback(
    (minutes: number) => {
      if (autoLockTimer.current) window.clearTimeout(autoLockTimer.current);
      if (minutes <= 0) return;
      autoLockTimer.current = window.setTimeout(
        () => {
          if (vaultKeyRef.current) {
            lock();
            toast.info("Vault locked", {
              description: "Your vault locked itself after a period of inactivity.",
            });
          }
        },
        minutes * 60 * 1000,
      );
    },
    [lock],
  );

  // Activity resets the auto-lock countdown.
  React.useEffect(() => {
    if (status !== "unlocked") return;
    const reset = () => scheduleAutoLock(autoLockMinutes);
    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown"];
    events.forEach((event) => window.addEventListener(event, reset, { passive: true }));
    reset();
    return () => {
      events.forEach((event) => window.removeEventListener(event, reset));
      if (autoLockTimer.current) window.clearTimeout(autoLockTimer.current);
    };
  }, [status, autoLockMinutes, scheduleAutoLock]);

  // Lock when the tab is hidden for a long time, and wipe on unmount.
  React.useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && status === "unlocked") {
        window.setTimeout(() => {
          if (document.visibilityState === "hidden") lock();
        }, 30 * 60 * 1000);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [status, lock]);

  React.useEffect(() => clearKey, [clearKey]);

  // --------------------------------------------------------------------- //
  // Master password
  // --------------------------------------------------------------------- //
  const setupMasterPassword = React.useCallback(
    async (password: string) => {
      if (!user) throw new Error("Not signed in");

      const { kdf, wrappedVaultKey } = await createVaultKeyMaterial(password);

      const { error: insertError } = await supabase.from("vault_keys").upsert(
        {
          user_id: user.id,
          kdf_params: kdf,
          wrapped_vault_key: wrappedVaultKey,
        },
        { onConflict: "user_id" },
      );

      if (insertError) throw new Error(insertError.message);

      // Keep the freshly derived key in memory so the user lands in the vault.
      const key = await unwrapVaultKey(password, kdf, wrappedVaultKey);
      vaultKeyRef.current = key;
      kdfRef.current = kdf;
      wrappedKeyRef.current = wrappedVaultKey;

      void fetch("/api/auth/security-event", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "master_password_set" }),
      }).catch(() => undefined);

      setStatus("unlocked");
      await Promise.all([loadItems(key), loadFolders(key)]);
    },
    [user, supabase, loadItems, loadFolders],
  );

  const unlock = React.useCallback(
    async (password: string) => {
      const kdf = kdfRef.current;
      const wrapped = wrappedKeyRef.current;
      if (!kdf || !wrapped) throw new Error("Vault key material is missing");

      const key = await unwrapVaultKey(password, kdf, wrapped);
      vaultKeyRef.current = key;
      setStatus("unlocked");
      await Promise.all([loadItems(key), loadFolders(key)]);
    },
    [loadItems, loadFolders],
  );

  const changeMasterPassword = React.useCallback(
    async (current: string, next: string) => {
      const kdf = kdfRef.current;
      const wrapped = wrappedKeyRef.current;
      if (!kdf || !wrapped || !user) throw new Error("Unlock the vault first");

      const existingKey = await unwrapVaultKey(current, kdf, wrapped);
      const { kdf: newKdf, wrappedVaultKey } = await rewrapVaultKey(next, existingKey);

      const { error: updateError } = await supabase
        .from("vault_keys")
        .update({ kdf_params: newKdf, wrapped_vault_key: wrappedVaultKey })
        .eq("user_id", user.id);

      wipe(existingKey);
      if (updateError) throw new Error(updateError.message);

      kdfRef.current = newKdf;
      wrappedKeyRef.current = wrappedVaultKey;
    },
    [user, supabase],
  );

  // --------------------------------------------------------------------- //
  // Items
  // --------------------------------------------------------------------- //
  const saveItem = React.useCallback(
    async ({ id, itemType, payload, folderId, isFavorite }: SaveItemInput) => {
      const key = vaultKeyRef.current;
      if (!key || !user) throw new Error("Vault is locked");

      const itemId = id ?? newId();
      const encrypted = await encryptJson(key, payload, itemAad(itemId));

      if (id) {
        const { data, error: updateError } = await supabase
          .from("vault_items")
          .update({
            item_type: itemType,
            encrypted_payload: encrypted,
            folder_id: folderId,
            is_favorite: isFavorite,
            encryption_version: 1,
          })
          .eq("id", id)
          .select("*")
          .single();

        if (updateError) throw new Error(updateError.message);
        const row = data as VaultItemRow;
        setItems((current) => [
          { ...row, payload, decrypted: true },
          ...current.filter((item) => item.id !== id),
        ]);
        return;
      }

      const { data, error: insertError } = await supabase
        .from("vault_items")
        .insert({
          id: itemId,
          user_id: user.id,
          item_type: itemType,
          encrypted_payload: encrypted,
          folder_id: folderId,
          is_favorite: isFavorite,
          encryption_version: 1,
        })
        .select("*")
        .single();

      if (insertError) throw new Error(insertError.message);
      const row = data as VaultItemRow;
      setItems((current) => [{ ...row, payload, decrypted: true }, ...current]);
    },
    [supabase, user],
  );

  const deleteItem = React.useCallback(
    async (id: string) => {
      const { error: deleteError } = await supabase
        .from("vault_items")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", id);
      if (deleteError) throw new Error(deleteError.message);
      setItems((current) =>
        current.map((item) =>
          item.id === id ? { ...item, deleted_at: new Date().toISOString() } : item,
        ),
      );
    },
    [supabase],
  );

  const restoreItem = React.useCallback(
    async (id: string) => {
      const { error: restoreError } = await supabase
        .from("vault_items")
        .update({ deleted_at: null })
        .eq("id", id);
      if (restoreError) throw new Error(restoreError.message);
      setItems((current) =>
        current.map((item) => (item.id === id ? { ...item, deleted_at: null } : item)),
      );
    },
    [supabase],
  );

  const purgeItem = React.useCallback(
    async (id: string) => {
      const { error: purgeError } = await supabase.from("vault_items").delete().eq("id", id);
      if (purgeError) throw new Error(purgeError.message);
      setItems((current) => current.filter((item) => item.id !== id));
    },
    [supabase],
  );

  const toggleFavorite = React.useCallback(
    async (id: string) => {
      const item = items.find((entry) => entry.id === id);
      if (!item) return;
      const next = !item.is_favorite;
      const { error: updateError } = await supabase
        .from("vault_items")
        .update({ is_favorite: next })
        .eq("id", id);
      if (updateError) throw new Error(updateError.message);
      setItems((current) =>
        current.map((entry) => (entry.id === id ? { ...entry, is_favorite: next } : entry)),
      );
    },
    [items, supabase],
  );

  // --------------------------------------------------------------------- //
  // Folders
  // --------------------------------------------------------------------- //
  const createFolder = React.useCallback(
    async (name: string) => {
      const key = vaultKeyRef.current;
      if (!key || !user) throw new Error("Vault is locked");

      const id = newId();
      const encrypted = await encryptJson(key, name, folderAad(id));

      const { error: insertError } = await supabase
        .from("folders")
        .insert({ id, user_id: user.id, name: encrypted });

      if (insertError) throw new Error(insertError.message);
      setFolders((current) => [...current, { id, name, createdAt: new Date().toISOString() }]);
    },
    [supabase, user],
  );

  const renameFolder = React.useCallback(
    async (id: string, name: string) => {
      const key = vaultKeyRef.current;
      if (!key) throw new Error("Vault is locked");
      const encrypted = await encryptJson(key, name, folderAad(id));
      const { error: updateError } = await supabase
        .from("folders")
        .update({ name: encrypted })
        .eq("id", id);
      if (updateError) throw new Error(updateError.message);
      setFolders((current) => current.map((folder) => (folder.id === id ? { ...folder, name } : folder)));
    },
    [supabase],
  );

  const deleteFolder = React.useCallback(
    async (id: string) => {
      const { error: deleteError } = await supabase.from("folders").delete().eq("id", id);
      if (deleteError) throw new Error(deleteError.message);
      setFolders((current) => current.filter((folder) => folder.id !== id));
      setItems((current) =>
        current.map((item) => (item.folder_id === id ? { ...item, folder_id: null } : item)),
      );
    },
    [supabase],
  );

  const setAutoLockMinutes = React.useCallback(
    async (minutes: number) => {
      if (!user) return;
      const clamped = Math.min(240, Math.max(1, Math.round(minutes)));
      const { error: updateError } = await supabase
        .from("user_preferences")
        .update({ auto_lock_timeout: clamped })
        .eq("user_id", user.id);
      if (updateError) throw new Error(updateError.message);
      setAutoLockMinutesState(clamped);
      scheduleAutoLock(clamped);
    },
    [supabase, user, scheduleAutoLock],
  );

  const value: VaultContextValue = {
    status,
    user,
    error: null,
    items,
    folders,
    itemsLoading,
    autoLockMinutes,
    setupMasterPassword,
    unlock,
    lock,
    refresh,
    saveItem,
    deleteItem,
    restoreItem,
    purgeItem,
    toggleFavorite,
    createFolder,
    renameFolder,
    deleteFolder,
    changeMasterPassword,
    setAutoLockMinutes,
  };

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}
