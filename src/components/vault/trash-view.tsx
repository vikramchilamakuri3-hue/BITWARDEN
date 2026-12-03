"use client";

import { useState } from "react";
import { CreditCard, KeyRound, RotateCcw, StickyNote, Trash2, User } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDeleteDialog } from "@/components/vault/confirm-delete-dialog";
import { useVault } from "@/components/vault/vault-provider";
import { Button } from "@/components/ui/button";
import { relativeTime } from "@/lib/utils";
import type { ItemType, VaultItem } from "@/types";

const ICONS: Record<ItemType, React.ComponentType<{ className?: string }>> = {
  login: KeyRound,
  note: StickyNote,
  card: CreditCard,
  identity: User,
};

export function TrashView() {
  const { items, restoreItem, purgeItem } = useVault();
  const [pending, setPending] = useState<VaultItem | null>(null);

  const deleted = items
    .filter((item) => item.deleted_at)
    .sort((a, b) => Date.parse(b.deleted_at ?? "") - Date.parse(a.deleted_at ?? ""));

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Trash</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Deleted items stay here until you remove them. Permanent deletion cannot be undone.
        </p>
      </header>

      {deleted.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-16 text-center">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <Trash2 className="h-5 w-5" />
          </span>
          <h2 className="text-sm font-semibold">Trash is empty</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Items you delete land here first, so an accidental click is never final.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          {deleted.map((item) => {
            const Icon = ICONS[item.item_type];
            return (
              <div key={item.id} className="flex items-center gap-3 border-b px-4 py-3 last:border-b-0">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.payload.name || "Untitled"}</p>
                  <p className="text-xs text-muted-foreground">
                    Deleted {relativeTime(item.deleted_at)}
                    {item.payload.username ? ` · ${item.payload.username}` : ""}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void restoreItem(item.id)
                      .then(() => toast.success("Item restored"))
                      .catch(() => toast.error("Could not restore the item"))
                  }
                >
                  <RotateCcw /> Restore
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setPending(item)}
                  aria-label={`Delete ${item.payload.name} permanently`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDeleteDialog
        open={Boolean(pending)}
        title="Delete permanently?"
        description="The encrypted item is removed from the database immediately. This cannot be undone."
        confirmLabel="Delete forever"
        onConfirm={() => {
          if (!pending) return;
          void purgeItem(pending.id)
            .then(() => toast.success("Item deleted permanently"))
            .catch(() => toast.error("Could not delete the item"))
            .finally(() => setPending(null));
        }}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}
