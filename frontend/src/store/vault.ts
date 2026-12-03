import { create } from "zustand";

import { api, ApiError, type ApiFolder, type ApiTrashItem, type ApiVaultItem, type ItemType } from "../lib/api";
import {
  decryptJson,
  encryptJson,
  folderAad,
  itemAad,
  randomId,
} from "../lib/crypto";
import {
  payloadWithDefaults,
  type DecryptedFolder,
  type DecryptedItem,
  type DecryptedTrashItem,
  type ItemPayload,
} from "../types";
import { useAuth } from "./auth";

interface SaveItemInput {
  id?: string;
  itemType: ItemType;
  payload: ItemPayload;
  folderId: string | null;
  favorite: boolean;
}

interface VaultState {
  items: DecryptedItem[];
  folders: DecryptedFolder[];
  trash: DecryptedTrashItem[];
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;

  load: () => Promise<void>;
  loadTrash: () => Promise<void>;
  saveItem: (input: SaveItemInput) => Promise<DecryptedItem>;
  deleteItem: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  moveToFolder: (id: string, folderId: string | null) => Promise<void>;
  restore: (trashId: string) => Promise<void>;
  purge: (trashId: string) => Promise<void>;
  emptyTrash: () => Promise<void>;
  createFolder: (name: string) => Promise<DecryptedFolder>;
  renameFolder: (id: string, name: string) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  reset: () => void;
}

function requireKey(): Uint8Array {
  const key = useAuth.getState().vaultKey;
  if (!key) throw new Error("Vault is locked");
  return key;
}

async function decryptItem(vaultKey: Uint8Array, raw: ApiVaultItem): Promise<DecryptedItem> {
  let payload: Partial<ItemPayload> = {};
  let undecryptable = false;
  try {
    payload = await decryptJson<Partial<ItemPayload>>(vaultKey, raw.encrypted_data, itemAad(raw.id));
  } catch {
    undecryptable = true;
  }
  return {
    ...payloadWithDefaults(payload),
    name: undecryptable ? "⚠ Item could not be decrypted" : payloadWithDefaults(payload).name,
    id: raw.id,
    itemType: raw.item_type,
    folderId: raw.folder_id,
    favorite: raw.favorite,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

async function decryptFolder(vaultKey: Uint8Array, raw: ApiFolder): Promise<DecryptedFolder> {
  let name = "Untitled folder";
  try {
    name = await decryptJson<string>(vaultKey, raw.name, folderAad(raw.id));
  } catch {
    name = "⚠ Undecryptable folder";
  }
  return { id: raw.id, name, createdAt: raw.created_at };
}

async function decryptTrash(vaultKey: Uint8Array, raw: ApiTrashItem): Promise<DecryptedTrashItem> {
  const base = await decryptItem(vaultKey, {
    id: raw.original_item_id,
    item_type: raw.item_type,
    encrypted_data: raw.encrypted_data,
    folder_id: raw.folder_id,
    favorite: raw.favorite,
    created_at: raw.item_created_at ?? raw.deleted_at,
    updated_at: raw.deleted_at,
  });
  return { ...base, trashId: raw.id, originalId: raw.original_item_id, deletedAt: raw.deleted_at };
}

function sortItems(items: DecryptedItem[]): DecryptedItem[] {
  return [...items].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export const useVault = create<VaultState>()((set, get) => ({
  items: [],
  folders: [],
  trash: [],
  status: "idle",
  error: null,

  async load() {
    const vaultKey = requireKey();
    set({ status: "loading", error: null });
    try {
      const [rawItems, rawFolders] = await Promise.all([api.listItems(), api.listFolders()]);
      const [items, folders] = await Promise.all([
        Promise.all(rawItems.map((item) => decryptItem(vaultKey, item))),
        Promise.all(rawFolders.map((folder) => decryptFolder(vaultKey, folder))),
      ]);
      set({ items: sortItems(items), folders, status: "ready" });
    } catch (error) {
      set({
        status: "error",
        error: error instanceof ApiError ? error.detail : "Could not load your vault",
      });
    }
  },

  async loadTrash() {
    const vaultKey = requireKey();
    const raw = await api.listTrash();
    const trash = await Promise.all(raw.map((item) => decryptTrash(vaultKey, item)));
    set({ trash });
  },

  async saveItem(input) {
    const vaultKey = requireKey();
    const id = input.id ?? randomId();
    const encrypted = await encryptJson(vaultKey, input.payload, itemAad(id));

    if (input.id) {
      const updated = await api.updateItem(id, {
        item_type: input.itemType,
        encrypted_data: encrypted,
        folder_id: input.folderId,
        favorite: input.favorite,
      });
      const decrypted = await decryptItem(vaultKey, updated);
      set({ items: sortItems([decrypted, ...get().items.filter((item) => item.id !== id)]) });
      return decrypted;
    }

    const created = await api.createItem({
      id,
      item_type: input.itemType,
      encrypted_data: encrypted,
      folder_id: input.folderId,
      favorite: input.favorite,
    });
    const decrypted = await decryptItem(vaultKey, created);
    set({ items: sortItems([decrypted, ...get().items]) });
    return decrypted;
  },

  async deleteItem(id) {
    await api.deleteItem(id);
    set({ items: get().items.filter((item) => item.id !== id) });
  },

  async toggleFavorite(id) {
    const updated = await api.toggleFavorite(id);
    set({
      items: get().items.map((item) =>
        item.id === id ? { ...item, favorite: updated.favorite, updatedAt: updated.updated_at } : item,
      ),
    });
  },

  async moveToFolder(id, folderId) {
    const vaultKey = requireKey();
    const item = get().items.find((entry) => entry.id === id);
    if (!item) return;
    const encrypted = await encryptJson(vaultKey, stripMeta(item), itemAad(id));
    await api.updateItem(id, { folder_id: folderId, encrypted_data: encrypted });
    set({
      items: get().items.map((entry) =>
        entry.id === id ? { ...entry, folderId } : entry,
      ),
    });
  },

  async restore(trashId) {
    const vaultKey = requireKey();
    const restored = await api.restoreItem(trashId);
    const decrypted = await decryptItem(vaultKey, restored);
    set({
      items: sortItems([decrypted, ...get().items]),
      trash: get().trash.filter((entry) => entry.trashId !== trashId),
    });
  },

  async purge(trashId) {
    await api.purgeItem(trashId);
    set({ trash: get().trash.filter((entry) => entry.trashId !== trashId) });
  },

  async emptyTrash() {
    await api.emptyTrash();
    set({ trash: [] });
  },

  async createFolder(name) {
    const vaultKey = requireKey();
    const id = randomId();
    const encrypted = await encryptJson(vaultKey, name, folderAad(id));
    const created = await api.createFolder(id, encrypted);
    const folder: DecryptedFolder = { id: created.id, name, createdAt: created.created_at };
    set({ folders: [...get().folders, folder] });
    return folder;
  },

  async renameFolder(id, name) {
    const vaultKey = requireKey();
    const encrypted = await encryptJson(vaultKey, name, folderAad(id));
    await api.renameFolder(id, encrypted);
    set({
      folders: get().folders.map((folder) => (folder.id === id ? { ...folder, name } : folder)),
    });
  },

  async deleteFolder(id) {
    await api.deleteFolder(id);
    set({
      folders: get().folders.filter((folder) => folder.id !== id),
      items: get().items.map((item) =>
        item.folderId === id ? { ...item, folderId: null } : item,
      ),
    });
  },

  reset() {
    set({ items: [], folders: [], trash: [], status: "idle", error: null });
  },
}));

export function stripMeta(item: DecryptedItem): ItemPayload {
  return {
    name: item.name,
    url: item.url,
    username: item.username,
    password: item.password,
    notes: item.notes,
    customFields: item.customFields,
    card: item.card,
    identity: item.identity,
    totp: item.totp,
  };
}
