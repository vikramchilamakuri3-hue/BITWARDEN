import { useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  FolderPlus,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from "lucide-react";

import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { ItemRow } from "../components/ItemRow";
import { Modal } from "../components/Modal";
import type { ItemType } from "../lib/api";
import { errorMessage } from "../lib/format";
import { useUi } from "../store/ui";
import { useVault } from "../store/vault";
import type { DecryptedItem } from "../types";

export type VaultMode = "all" | "favorites" | "login" | "note" | "card" | "identity" | "folder";

const TITLES: Record<VaultMode, string> = {
  all: "All items",
  favorites: "Favorites",
  login: "Logins",
  note: "Secure notes",
  card: "Cards",
  identity: "Identities",
  folder: "Folder",
};

export default function VaultPage({ mode }: { mode: VaultMode }) {
  const { folderId } = useParams();
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";

  const items = useVault((state) => state.items);
  const folders = useVault((state) => state.folders);
  const status = useVault((state) => state.status);
  const deleteItem = useVault((state) => state.deleteItem);
  const toggleFavorite = useVault((state) => state.toggleFavorite);
  const createFolder = useVault((state) => state.createFolder);
  const deleteFolder = useVault((state) => state.deleteFolder);

  const openEditor = useUi((state) => state.openEditor);
  const pushToast = useUi((state) => state.pushToast);

  const [pendingDelete, setPendingDelete] = useState<DecryptedItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [folderModal, setFolderModal] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderError, setFolderError] = useState<string | null>(null);
  const [confirmFolderDelete, setConfirmFolderDelete] = useState<string | null>(null);

  const folder = folders.find((entry) => entry.id === folderId);

  const filtered = useMemo(() => {
    let scoped = items;
    if (mode === "favorites") scoped = scoped.filter((item) => item.favorite);
    else if (mode === "folder") scoped = scoped.filter((item) => item.folderId === folderId);
    else if (mode !== "all") scoped = scoped.filter((item) => item.itemType === (mode as ItemType));

    const term = query.trim().toLowerCase();
    if (!term) return scoped;
    return scoped.filter((item) =>
      [item.name, item.username, item.url, item.notes, item.identity.email, item.card.cardholder]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [items, mode, folderId, query]);

  const heading = mode === "folder" ? folder?.name ?? "Folder" : TITLES[mode];

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setBusy(true);
    try {
      await deleteItem(pendingDelete.id);
      pushToast("Moved to Recently deleted", "success");
      setPendingDelete(null);
    } catch (caught) {
      pushToast(errorMessage(caught, "Could not delete the item"), "error");
    } finally {
      setBusy(false);
    }
  };

  const submitFolder = async () => {
    if (!folderName.trim()) {
      setFolderError("Give the folder a name.");
      return;
    }
    try {
      await createFolder(folderName.trim());
      pushToast("Folder created", "success");
      setFolderModal(false);
      setFolderName("");
      setFolderError(null);
    } catch (caught) {
      setFolderError(errorMessage(caught, "Could not create the folder"));
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{heading}</h1>
          <p className="mt-1 text-sm text-muted">
            {filtered.length} {filtered.length === 1 ? "item" : "items"}
            {query ? ` matching “${query}”` : ""}
            {mode === "folder" && folder ? " in this folder" : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mode === "folder" && folder ? (
            <button
              type="button"
              className="btn-secondary text-danger"
              onClick={() => setConfirmFolderDelete(folder.id)}
            >
              <Trash2 size={15} /> Delete folder
            </button>
          ) : null}
          <button type="button" className="btn-secondary" onClick={() => setFolderModal(true)}>
            <FolderPlus size={15} /> New folder
          </button>
          <button type="button" className="btn-primary" onClick={() => openEditor(null)}>
            <Plus size={15} /> New item
          </button>
        </div>
      </header>

      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          className="input pl-9 pr-9"
          value={query}
          onChange={(event) => {
            const next = new URLSearchParams(params);
            if (event.target.value) next.set("q", event.target.value);
            else next.delete("q");
            setParams(next, { replace: true });
          }}
          placeholder="Filter by name, username, URL or notes"
          aria-label="Filter items"
        />
        {query ? (
          <button
            type="button"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink"
            onClick={() => {
              const next = new URLSearchParams(params);
              next.delete("q");
              setParams(next, { replace: true });
            }}
            aria-label="Clear filter"
          >
            <X size={15} />
          </button>
        ) : null}
      </div>

      {status === "loading" ? (
        <div className="card divide-y divide-line">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="flex items-center gap-3 p-4">
              <div className="skeleton h-10 w-10 rounded-lg" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-3 w-1/3" />
                <div className="skeleton h-3 w-1/4" />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={mode === "favorites" ? Star : mode === "folder" ? FolderPlus : KeyRound}
          title={query ? "No matches" : "Nothing here yet"}
          description={
            query
              ? "Try a different search term, or clear the filter to see everything."
              : mode === "favorites"
                ? "Star the items you reach for most and they will appear here."
                : "Add your first credential. It is encrypted in this browser before it is saved."
          }
          action={
            <button type="button" className="btn-primary" onClick={() => openEditor(null)}>
              <Plus size={15} /> New item
            </button>
          }
        />
      ) : (
        <div className="card overflow-hidden">
          {filtered.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              folders={folders}
              onEdit={(entry) => openEditor(entry)}
              onDelete={(entry) => setPendingDelete(entry)}
              onToggleFavorite={(entry) => void toggleFavorite(entry.id)}
            />
          ))}
        </div>
      )}

      <p className="flex items-center gap-1.5 text-xs text-muted">
        <ShieldCheck size={13} /> Items are decrypted in this tab only; the server stores ciphertext.
      </p>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`Move “${pendingDelete?.name ?? ""}” to trash?`}
        description="You can restore it from Recently deleted for 30 days."
        confirmLabel="Move to trash"
        busy={busy}
        onConfirm={() => void handleDelete()}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmFolderDelete)}
        title="Delete this folder?"
        description="Items inside stay in your vault — they simply lose their folder."
        confirmLabel="Delete folder"
        onConfirm={() => {
          if (confirmFolderDelete) {
            void deleteFolder(confirmFolderDelete).then(() => {
              pushToast("Folder deleted", "success");
              setConfirmFolderDelete(null);
            });
          }
        }}
        onCancel={() => setConfirmFolderDelete(null)}
      />

      <Modal
        open={folderModal}
        onClose={() => setFolderModal(false)}
        title="New folder"
        description="Folder names are encrypted too — the server sees only ciphertext."
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setFolderModal(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={() => void submitFolder()}>
              Create folder
            </button>
          </>
        }
      >
        <label className="label" htmlFor="folder-name">
          Folder name
        </label>
        <input
          id="folder-name"
          className="input"
          value={folderName}
          onChange={(event) => setFolderName(event.target.value)}
          placeholder="Work, Personal, Finance…"
          onKeyDown={(event) => {
            if (event.key === "Enter") void submitFolder();
          }}
        />
        {folderError ? <p className="mt-2 text-sm text-danger">{folderError}</p> : null}
      </Modal>
    </div>
  );
}
