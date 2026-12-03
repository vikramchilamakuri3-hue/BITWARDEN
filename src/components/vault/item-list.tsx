"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  Search,
  Star,
  StickyNote,
  Trash2,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { ConfirmDeleteDialog } from "@/components/vault/confirm-delete-dialog";
import { useItemEditor } from "@/components/vault/item-editor-context";
import { useVault } from "@/components/vault/vault-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { copyToClipboard } from "@/lib/client/clipboard";
import { hostnameOf, relativeTime } from "@/lib/utils";
import type { ItemType, VaultItem } from "@/types";

const ICONS: Record<ItemType, React.ComponentType<{ className?: string }>> = {
  login: KeyRound,
  note: StickyNote,
  card: CreditCard,
  identity: User,
};

function subtitleFor(item: VaultItem): string {
  switch (item.item_type) {
    case "login":
      return item.payload.username || hostnameOf(item.payload.url) || "No username";
    case "card": {
      const last4 = item.payload.cardNumber.replace(/\s/g, "").slice(-4);
      return last4 ? `•••• ${last4}` : "No card number";
    }
    case "identity":
      return item.payload.identityEmail || item.payload.fullName || "Identity";
    default:
      return item.payload.notes.slice(0, 60) || "Secure note";
  }
}

export interface ItemListProps {
  title: string;
  description: string;
  type?: ItemType;
  favoritesOnly?: boolean;
  emptyTitle: string;
  emptyDescription: string;
}

export function ItemList({ title, description, type, favoritesOnly, emptyTitle, emptyDescription }: ItemListProps) {
  const { items, folders, itemsLoading, toggleFavorite, deleteItem } = useVault();
  const { openNew, openEdit } = useItemEditor();
  const params = useSearchParams();
  const query = (params.get("q") ?? "").toLowerCase().trim();
  const folderFilter = params.get("folder");

  const [revealed, setRevealed] = React.useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = React.useState<VaultItem | null>(null);

  const visible = React.useMemo(() => {
    return items
      .filter((item) => !item.deleted_at)
      .filter((item) => (type ? item.item_type === type : true))
      .filter((item) => (favoritesOnly ? item.is_favorite : true))
      .filter((item) => (folderFilter ? item.folder_id === folderFilter : true))
      .filter((item) => {
        if (!query) return true;
        const haystack = [
          item.payload.name,
          item.payload.username,
          item.payload.url,
          item.payload.notes,
          item.payload.identityEmail,
          item.payload.cardholder,
          item.payload.fullName,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(query);
      });
  }, [items, type, favoritesOnly, folderFilter, query]);

  const toggleReveal = (id: string) =>
    setRevealed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const folderName = (folderId: string | null) =>
    folderId ? folders.find((folder) => folder.id === folderId)?.name : undefined;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {visible.length} {visible.length === 1 ? "item" : "items"}
            {query ? ` matching “${query}”` : ""}
            {folderFilter ? " in this folder" : ""}
          </p>
        </div>
        <Button onClick={() => openNew(type ?? "login")}>
          <Plus /> New item
        </Button>
      </header>

      <p className="text-sm text-muted-foreground">{description}</p>

      {itemsLoading ? (
        <div className="divide-y rounded-xl border bg-card">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="flex items-center gap-3 p-4">
              <Skeleton className="h-10 w-10 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3 w-1/3" />
                <Skeleton className="h-3 w-1/4" />
              </div>
            </div>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-16 text-center">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <Search className="h-5 w-5" />
          </span>
          <h2 className="text-sm font-semibold">{query ? "No matches" : emptyTitle}</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {query ? "Try a different search term, or clear the search box." : emptyDescription}
          </p>
          {!query ? (
            <Button className="mt-4" onClick={() => openNew(type ?? "login")}>
              <Plus /> Create your first item
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          {visible.map((item) => {
            const Icon = ICONS[item.item_type];
            const isRevealed = revealed.has(item.id);
            const folder = folderName(item.folder_id);

            return (
              <div
                key={item.id}
                className="flex items-center gap-3 border-b px-3 py-2.5 transition-colors last:border-b-0 hover:bg-accent/40 sm:px-4"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="h-4 w-4" />
                </span>

                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => openEdit(item)}
                  aria-label={`Edit ${item.payload.name}`}
                >
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium">
                      {item.decrypted ? item.payload.name || "Untitled" : "⚠ Undecryptable item"}
                    </span>
                    {item.is_favorite ? <Star className="h-3 w-3 shrink-0 fill-warning text-warning" /> : null}
                  </span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="truncate">{subtitleFor(item)}</span>
                    {folder ? <span className="hidden shrink-0 sm:inline">· {folder}</span> : null}
                  </span>
                </button>

                {item.item_type === "login" && item.payload.password ? (
                  <code className="hidden max-w-[10rem] truncate rounded bg-muted px-2 py-1 font-mono text-[11px] text-muted-foreground md:block">
                    {isRevealed ? item.payload.password : "•".repeat(Math.min(item.payload.password.length, 14))}
                  </code>
                ) : null}

                <div className="flex shrink-0 items-center gap-0.5">
                  {item.item_type === "login" && item.payload.password ? (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => toggleReveal(item.id)}
                        aria-label={isRevealed ? "Hide password" : "Reveal password"}
                        title={isRevealed ? "Hide password" : "Reveal password"}
                      >
                        {isRevealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="hidden sm:inline-flex"
                        onClick={() => void copyToClipboard(item.payload.password, "Password copied")}
                        aria-label="Copy password"
                        title="Copy password"
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </>
                  ) : null}

                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      void toggleFavorite(item.id).catch(() => toast.error("Could not update favorite"))
                    }
                    aria-label={item.is_favorite ? "Remove from favorites" : "Add to favorites"}
                    title={item.is_favorite ? "Remove from favorites" : "Add to favorites"}
                  >
                    <Star className={item.is_favorite ? "h-4 w-4 fill-warning text-warning" : "h-4 w-4"} />
                  </Button>

                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => openEdit(item)}
                    aria-label={`Edit ${item.payload.name}`}
                    title="Edit"
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>

                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setPendingDelete(item)}
                    aria-label={`Delete ${item.payload.name}`}
                    title="Move to trash"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>

                <span className="hidden w-20 shrink-0 text-right text-[11px] text-muted-foreground xl:block">
                  {relativeTime(item.updated_at)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDeleteDialog
        open={Boolean(pendingDelete)}
        title={`Move “${pendingDelete?.payload.name ?? ""}” to trash?`}
        description="You can restore it from Trash for 30 days before it is erased permanently."
        confirmLabel="Move to trash"
        onConfirm={() => {
          if (!pendingDelete) return;
          void deleteItem(pendingDelete.id)
            .then(() => toast.success("Moved to trash"))
            .catch(() => toast.error("Could not delete the item"))
            .finally(() => setPendingDelete(null));
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

export function SearchHint() {
  const params = useSearchParams();
  const query = params.get("q");
  if (!query) return null;
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
      <Search className="h-4 w-4 text-muted-foreground" />
      <span className="text-muted-foreground">
        Showing results for <span className="font-medium text-foreground">{query}</span>
      </span>
      <Button asChild variant="ghost" size="sm" className="ml-auto">
        <a href="/vault">
          <X /> Clear
        </a>
      </Button>
    </div>
  );
}
