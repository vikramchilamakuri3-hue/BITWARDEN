import { useEffect, useMemo, useState } from "react";
import { Plus, Star, Trash2, X } from "lucide-react";

import type { ItemType } from "../lib/api";
import { randomId } from "../lib/crypto";
import { copyToClipboard, useUi } from "../store/ui";
import { useVault } from "../store/vault";
import {
  EMPTY_PAYLOAD,
  ITEM_TYPE_META,
  payloadWithDefaults,
  type CustomField,
  type ItemPayload,
} from "../types";
import { ConfirmDialog } from "./ConfirmDialog";
import { Modal } from "./Modal";
import { PasswordInput } from "./PasswordInput";
import { StrengthMeter } from "./StrengthMeter";

const TYPE_ORDER: ItemType[] = ["login", "note", "card", "identity"];

export function ItemEditor() {
  const editorOpen = useUi((state) => state.editorOpen);
  const editingItem = useUi((state) => state.editingItem);
  const closeEditor = useUi((state) => state.closeEditor);
  const pushToast = useUi((state) => state.pushToast);

  const saveItem = useVault((state) => state.saveItem);
  const deleteItem = useVault((state) => state.deleteItem);
  const folders = useVault((state) => state.folders);

  const [itemType, setItemType] = useState<ItemType>("login");
  const [payload, setPayload] = useState<ItemPayload>(EMPTY_PAYLOAD);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [favorite, setFavorite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!editorOpen) return;
    setError(null);
    setBusy(false);
    if (editingItem) {
      setItemType(editingItem.itemType);
      setPayload(payloadWithDefaults(editingItem));
      setFolderId(editingItem.folderId);
      setFavorite(editingItem.favorite);
    } else {
      setItemType("login");
      setPayload(EMPTY_PAYLOAD);
      setFolderId(null);
      setFavorite(false);
    }
  }, [editorOpen, editingItem]);

  const isEditing = Boolean(editingItem);
  const title = useMemo(
    () => (isEditing ? `Edit ${ITEM_TYPE_META[itemType].label.toLowerCase()}` : "New vault item"),
    [isEditing, itemType],
  );

  const update = <K extends keyof ItemPayload>(key: K, value: ItemPayload[K]) =>
    setPayload((current) => ({ ...current, [key]: value }));

  const updateField = (id: string, patch: Partial<CustomField>) =>
    setPayload((current) => ({
      ...current,
      customFields: current.customFields.map((field) =>
        field.id === id ? { ...field, ...patch } : field,
      ),
    }));

  const addField = () =>
    setPayload((current) => ({
      ...current,
      customFields: [
        ...current.customFields,
        { id: randomId(), label: "", value: "", secret: false },
      ],
    }));

  const removeField = (id: string) =>
    setPayload((current) => ({
      ...current,
      customFields: current.customFields.filter((field) => field.id !== id),
    }));

  const handleSave = async () => {
    if (!payload.name.trim()) {
      setError("Give the item a name so you can find it later.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveItem({
        id: editingItem?.id,
        itemType,
        payload: { ...payload, name: payload.name.trim() },
        folderId,
        favorite,
      });
      pushToast(isEditing ? "Item updated" : "Item saved to your vault", "success");
      closeEditor();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this item");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!editingItem) return;
    setBusy(true);
    try {
      await deleteItem(editingItem.id);
      pushToast("Moved to trash — recoverable for 30 days", "success");
      setConfirmDelete(false);
      closeEditor();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete this item");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Modal
        open={editorOpen}
        onClose={closeEditor}
        title={title}
        description="Everything you type is encrypted in this browser before it is saved."
        footer={
          <>
            {isEditing ? (
              <button
                type="button"
                className="btn-ghost mr-auto text-danger hover:bg-danger/10 hover:text-danger"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
              >
                <Trash2 size={15} /> Delete
              </button>
            ) : null}
            <button type="button" className="btn-secondary" onClick={closeEditor} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={() => void handleSave()} disabled={busy}>
              {busy ? "Saving…" : isEditing ? "Save changes" : "Save item"}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TYPE_ORDER.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setItemType(type)}
                className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                  itemType === type
                    ? "border-accent bg-accent-soft text-ink"
                    : "border-line bg-panel text-muted hover:bg-raised"
                }`}
              >
                {ITEM_TYPE_META[type].label}
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="item-name">
                Name *
              </label>
              <input
                id="item-name"
                className="input"
                value={payload.name}
                onChange={(event) => update("name", event.target.value)}
                placeholder="e.g. GitHub"
                maxLength={200}
              />
            </div>
            <div>
              <label className="label" htmlFor="item-folder">
                Folder
              </label>
              <select
                id="item-folder"
                className="input"
                value={folderId ?? ""}
                onChange={(event) => setFolderId(event.target.value || null)}
              >
                <option value="">No folder</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => setFavorite((current) => !current)}
                className={`btn w-full border ${
                  favorite
                    ? "border-warn/40 bg-warn/10 text-warn"
                    : "border-line bg-panel text-muted hover:bg-raised"
                }`}
              >
                <Star size={15} className={favorite ? "fill-current" : ""} />
                {favorite ? "Favourite" : "Mark as favourite"}
              </button>
            </div>
          </div>

          {itemType === "login" ? (
            <div className="space-y-4 border-t border-line pt-4">
              <div>
                <label className="label" htmlFor="item-username">
                  Username or email
                </label>
                <div className="flex gap-2">
                  <input
                    id="item-username"
                    className="input"
                    value={payload.username}
                    onChange={(event) => update("username", event.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="you@example.com"
                  />
                  <button
                    type="button"
                    className="btn-secondary shrink-0"
                    onClick={() => void copyToClipboard(payload.username, "Username copied")}
                    disabled={!payload.username}
                  >
                    Copy
                  </button>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="item-password">
                  Password
                </label>
                <PasswordInput
                  id="item-password"
                  value={payload.password}
                  onChange={(value) => update("password", value)}
                  allowGenerate
                  placeholder="Leave empty if there is no password"
                  ariaLabel="Item password"
                />
                <div className="mt-2">
                  <StrengthMeter password={payload.password} />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="item-url">
                  Website URL
                </label>
                <input
                  id="item-url"
                  className="input"
                  value={payload.url}
                  onChange={(event) => update("url", event.target.value)}
                  placeholder="https://github.com"
                  inputMode="url"
                />
              </div>
              <div>
                <label className="label" htmlFor="item-totp">
                  One-time password secret (optional)
                </label>
                <input
                  id="item-totp"
                  className="input font-mono text-[13px]"
                  value={payload.totp}
                  onChange={(event) => update("totp", event.target.value)}
                  placeholder="Base32 secret from the site"
                  spellCheck={false}
                />
              </div>
            </div>
          ) : null}

          {itemType === "card" ? (
            <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="label" htmlFor="card-holder">
                  Cardholder
                </label>
                <input
                  id="card-holder"
                  className="input"
                  value={payload.card.cardholder}
                  onChange={(event) =>
                    update("card", { ...payload.card, cardholder: event.target.value })
                  }
                />
              </div>
              <div>
                <label className="label" htmlFor="card-brand">
                  Brand
                </label>
                <select
                  id="card-brand"
                  className="input"
                  value={payload.card.brand}
                  onChange={(event) => update("card", { ...payload.card, brand: event.target.value })}
                >
                  {["Visa", "Mastercard", "RuPay", "Amex", "Diners", "Other"].map((brand) => (
                    <option key={brand} value={brand}>
                      {brand}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="card-number">
                  Card number
                </label>
                <input
                  id="card-number"
                  className="input font-mono"
                  value={payload.card.number}
                  onChange={(event) =>
                    update("card", { ...payload.card, number: event.target.value })
                  }
                  inputMode="numeric"
                  placeholder="4111 1111 1111 1111"
                />
              </div>
              <div>
                <label className="label" htmlFor="card-expiry">
                  Expiry
                </label>
                <input
                  id="card-expiry"
                  className="input font-mono"
                  value={payload.card.expiry}
                  onChange={(event) =>
                    update("card", { ...payload.card, expiry: event.target.value })
                  }
                  placeholder="MM/YY"
                />
              </div>
              <div>
                <label className="label" htmlFor="card-cvv">
                  CVV
                </label>
                <PasswordInput
                  id="card-cvv"
                  value={payload.card.cvv}
                  onChange={(value) => update("card", { ...payload.card, cvv: value })}
                  ariaLabel="Card CVV"
                  autoComplete="off"
                />
              </div>
            </div>
          ) : null}

          {itemType === "identity" ? (
            <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
              {(
                [
                  ["fullName", "Full name"],
                  ["email", "Email"],
                  ["phone", "Phone"],
                  ["company", "Company"],
                  ["passport", "Passport / ID"],
                  ["address", "Address"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className={key === "address" ? "sm:col-span-2" : ""}>
                  <label className="label" htmlFor={`identity-${key}`}>
                    {label}
                  </label>
                  <input
                    id={`identity-${key}`}
                    className="input"
                    value={payload.identity[key]}
                    onChange={(event) =>
                      update("identity", { ...payload.identity, [key]: event.target.value })
                    }
                  />
                </div>
              ))}
            </div>
          ) : null}

          <div className="border-t border-line pt-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="label mb-0">Custom fields</span>
              <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={addField}>
                <Plus size={13} /> Add field
              </button>
            </div>
            {payload.customFields.length === 0 ? (
              <p className="text-xs text-muted">
                Add extra encrypted values — recovery codes, PINs, security answers.
              </p>
            ) : (
              <div className="space-y-2">
                {payload.customFields.map((field) => (
                  <div key={field.id} className="flex flex-col gap-2 sm:flex-row">
                    <input
                      className="input sm:w-40"
                      placeholder="Label"
                      value={field.label}
                      onChange={(event) => updateField(field.id, { label: event.target.value })}
                      aria-label="Field label"
                    />
                    <input
                      className="input flex-1 font-mono text-[13px]"
                      placeholder="Value"
                      type={field.secret ? "password" : "text"}
                      value={field.value}
                      onChange={(event) => updateField(field.id, { value: event.target.value })}
                      aria-label="Field value"
                    />
                    <div className="flex gap-1">
                      <button
                        type="button"
                        className={`btn px-2 ${
                          field.secret ? "bg-accent-soft text-accent" : "text-muted hover:bg-raised"
                        }`}
                        onClick={() => updateField(field.id, { secret: !field.secret })}
                        title="Mask this value"
                        aria-label="Toggle masking"
                      >
                        {field.secret ? "Masked" : "Plain"}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost px-2 text-danger hover:bg-danger/10"
                        onClick={() => removeField(field.id)}
                        aria-label="Remove field"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="label" htmlFor="item-notes">
              Notes
            </label>
            <textarea
              id="item-notes"
              className="input min-h-[88px] resize-y"
              value={payload.notes}
              onChange={(event) => update("notes", event.target.value)}
              placeholder="Anything else worth keeping with this item"
            />
          </div>

          {error ? (
            <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title="Move this item to trash?"
        description="It stays recoverable in Recently deleted for 30 days, then it is erased for good."
        confirmLabel="Move to trash"
        busy={busy}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
