"use client";

import { useState } from "react";
import { Folder as FolderIcon, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDeleteDialog } from "@/components/vault/confirm-delete-dialog";
import { useVault } from "@/components/vault/vault-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { folderNameSchema } from "@/lib/validation/schemas";
import type { Folder } from "@/types";

export function FolderManager() {
  const { folders, items, createFolder, renameFolder, deleteFolder } = useVault();

  const [editing, setEditing] = useState<Folder | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Folder | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName("");
    setError(null);
    setDialogOpen(true);
  };

  const openRename = (folder: Folder) => {
    setEditing(folder);
    setName(folder.name);
    setError(null);
    setDialogOpen(true);
  };

  const submit = async () => {
    const parsed = folderNameSchema.safeParse(name);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a name");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      if (editing) {
        await renameFolder(editing.id, parsed.data);
        toast.success("Folder renamed");
      } else {
        await createFolder(parsed.data);
        toast.success("Folder created");
      }
      setDialogOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the folder");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Folders</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Folder names are encrypted too — the database only sees ciphertext.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus /> New folder
        </Button>
      </header>

      {folders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-16 text-center">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <FolderIcon className="h-5 w-5" />
          </span>
          <h2 className="text-sm font-semibold">No folders yet</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Group related items — work, personal, finance — into encrypted folders.
          </p>
          <Button className="mt-4" onClick={openCreate}>
            <Plus /> Create a folder
          </Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          {folders.map((folder) => {
            const count = items.filter((item) => item.folder_id === folder.id && !item.deleted_at).length;
            return (
              <div key={folder.id} className="flex items-center gap-3 border-b px-4 py-3 last:border-b-0">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <FolderIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{folder.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {count} {count === 1 ? "item" : "items"}
                  </p>
                </div>
                <Button variant="ghost" size="icon" onClick={() => openRename(folder)} aria-label={`Rename ${folder.name}`}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setPendingDelete(folder)}
                  aria-label={`Delete ${folder.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{editing ? "Rename folder" : "New folder"}</DialogTitle>
          </DialogHeader>
          <div>
            <Label htmlFor="folder-name">Folder name</Label>
            <Input
              id="folder-name"
              className="mt-1.5"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void submit();
              }}
              placeholder="Work, Personal, Finance…"
              autoFocus
            />
            {error ? <p className="mt-1.5 text-xs text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={() => void submit()} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : null}
              {editing ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={Boolean(pendingDelete)}
        title={`Delete “${pendingDelete?.name ?? ""}”?`}
        description="Items inside stay in your vault — they simply lose their folder."
        confirmLabel="Delete folder"
        onConfirm={() => {
          if (!pendingDelete) return;
          void deleteFolder(pendingDelete.id)
            .then(() => toast.success("Folder deleted"))
            .catch(() => toast.error("Could not delete the folder"))
            .finally(() => setPendingDelete(null));
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
