import { useState } from "react";
import {
  Copy,
  Eye,
  EyeOff,
  Pencil,
  Star,
  Trash2,
} from "lucide-react";

import { ItemIcon } from "./ItemIcon";
import { hostnameOf, relativeTime } from "../lib/format";
import { copyToClipboard } from "../store/ui";
import type { DecryptedFolder, DecryptedItem } from "../types";

interface ItemRowProps {
  item: DecryptedItem;
  folders: DecryptedFolder[];
  onEdit: (item: DecryptedItem) => void;
  onDelete: (item: DecryptedItem) => void;
  onToggleFavorite: (item: DecryptedItem) => void;
}

export function ItemRow({ item, folders, onEdit, onDelete, onToggleFavorite }: ItemRowProps) {
  const [revealed, setRevealed] = useState(false);
  const folder = folders.find((entry) => entry.id === item.folderId);
  const subtitle =
    item.itemType === "login"
      ? item.username || hostnameOf(item.url) || "No username"
      : item.itemType === "card"
        ? `${item.card.brand} · ${item.card.number ? `•••• ${item.card.number.slice(-4)}` : "No number"}`
        : item.itemType === "identity"
          ? item.identity.email || item.identity.fullName || "Identity"
          : item.notes.slice(0, 48) || "Secure note";

  return (
    <div className="group flex items-center gap-3 border-b border-line px-3 py-2.5 transition-colors last:border-b-0 hover:bg-raised/60 sm:px-4">
      <ItemIcon type={item.itemType} />

      <button
        type="button"
        className="min-w-0 flex-1 text-left"
        onClick={() => onEdit(item)}
        aria-label={`Edit ${item.name}`}
      >
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium text-ink">{item.name || "Untitled"}</span>
          {item.favorite ? <Star size={12} className="shrink-0 fill-warn text-warn" /> : null}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="truncate">{subtitle}</span>
          {folder ? <span className="hidden shrink-0 sm:inline">· {folder.name}</span> : null}
        </div>
      </button>

      {item.itemType === "login" && item.password ? (
        <div className="hidden min-w-0 items-center gap-1.5 md:flex">
          <code className="max-w-[9rem] truncate rounded bg-raised px-2 py-1 font-mono text-[11px] text-muted">
            {revealed ? item.password : "•".repeat(Math.min(item.password.length, 14))}
          </code>
        </div>
      ) : null}

      <div className="flex shrink-0 items-center gap-0.5">
        {item.itemType === "login" && item.password ? (
          <>
            <button
              type="button"
              className="btn-ghost p-1.5"
              onClick={() => setRevealed((current) => !current)}
              aria-label={revealed ? "Hide password" : "Reveal password"}
              title={revealed ? "Hide password" : "Reveal password"}
            >
              {revealed ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
            <button
              type="button"
              className="btn-ghost hidden p-1.5 sm:inline-flex"
              onClick={() => void copyToClipboard(item.password, "Password copied")}
              aria-label="Copy password"
              title="Copy password"
            >
              <Copy size={15} />
            </button>
          </>
        ) : null}
        <button
          type="button"
          className="btn-ghost p-1.5"
          onClick={() => onToggleFavorite(item)}
          aria-label={item.favorite ? "Remove from favourites" : "Add to favourites"}
          title={item.favorite ? "Remove from favourites" : "Add to favourites"}
        >
          <Star size={15} className={item.favorite ? "fill-warn text-warn" : ""} />
        </button>
        <button
          type="button"
          className="btn-ghost p-1.5"
          onClick={() => onEdit(item)}
          aria-label={`Edit ${item.name}`}
          title="Edit"
        >
          <Pencil size={15} />
        </button>
        <button
          type="button"
          className="btn-ghost p-1.5 text-danger hover:bg-danger/10"
          onClick={() => onDelete(item)}
          aria-label={`Delete ${item.name}`}
          title="Move to trash"
        >
          <Trash2 size={15} />
        </button>
      </div>

      <span className="hidden w-20 shrink-0 text-right text-[11px] text-muted xl:block">
        {relativeTime(item.updatedAt)}
      </span>
    </div>
  );
}
