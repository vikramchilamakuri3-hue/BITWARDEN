import { useEffect, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";

import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { ItemIcon } from "../components/ItemIcon";
import { errorMessage, relativeTime } from "../lib/format";
import { useUi } from "../store/ui";
import { useVault } from "../store/vault";

export default function TrashPage() {
  const trash = useVault((state) => state.trash);
  const loadTrash = useVault((state) => state.loadTrash);
  const restore = useVault((state) => state.restore);
  const purge = useVault((state) => state.purge);
  const emptyTrash = useVault((state) => state.emptyTrash);
  const pushToast = useUi((state) => state.pushToast);

  const [loading, setLoading] = useState(true);
  const [pendingPurge, setPendingPurge] = useState<string | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadTrash()
      .catch((caught) => pushToast(errorMessage(caught, "Could not load the trash"), "error"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-ink">
            <Trash2 size={22} className="text-accent" /> Recently deleted
          </h1>
          <p className="mt-1 text-sm text-muted">
            Deleted items stay recoverable for 30 days, then they are erased permanently.
          </p>
        </div>
        {trash.length ? (
          <button type="button" className="btn-secondary text-danger" onClick={() => setConfirmEmpty(true)}>
            <Trash2 size={15} /> Empty trash
          </button>
        ) : null}
      </header>

      {loading ? (
        <div className="card p-6">
          <div className="skeleton h-4 w-1/3" />
        </div>
      ) : trash.length === 0 ? (
        <EmptyState
          icon={Trash2}
          title="Nothing deleted"
          description="Items you delete land here first, so an accidental click is never final."
        />
      ) : (
        <div className="card divide-y divide-line">
          {trash.map((item) => (
            <div key={item.trashId} className="flex items-center gap-3 px-4 py-3">
              <ItemIcon type={item.itemType} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{item.name || "Untitled"}</p>
                <p className="text-xs text-muted">
                  Deleted {relativeTime(item.deletedAt)}
                  {item.username ? ` · ${item.username}` : ""}
                </p>
              </div>
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={async () => {
                  try {
                    await restore(item.trashId);
                    pushToast("Item restored", "success");
                  } catch (caught) {
                    pushToast(errorMessage(caught, "Could not restore the item"), "error");
                  }
                }}
              >
                <RotateCcw size={14} /> Restore
              </button>
              <button
                type="button"
                className="btn-ghost p-1.5 text-danger hover:bg-danger/10"
                onClick={() => setPendingPurge(item.trashId)}
                aria-label="Delete permanently"
                title="Delete permanently"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingPurge)}
        title="Delete permanently?"
        description="This removes the encrypted item from the database immediately. It cannot be undone."
        confirmLabel="Delete forever"
        busy={busy}
        onConfirm={async () => {
          if (!pendingPurge) return;
          setBusy(true);
          try {
            await purge(pendingPurge);
            pushToast("Item deleted permanently", "success");
            setPendingPurge(null);
          } catch (caught) {
            pushToast(errorMessage(caught, "Could not delete the item"), "error");
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setPendingPurge(null)}
      />

      <ConfirmDialog
        open={confirmEmpty}
        title="Empty the trash?"
        description="Every deleted item is erased permanently. This cannot be undone."
        confirmLabel="Empty trash"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await emptyTrash();
            pushToast("Trash emptied", "success");
            setConfirmEmpty(false);
          } catch (caught) {
            pushToast(errorMessage(caught, "Could not empty the trash"), "error");
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setConfirmEmpty(false)}
      />
    </div>
  );
}
