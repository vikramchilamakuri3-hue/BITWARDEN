"use client";

import * as React from "react";
import { Loader2, Plus, Trash2, Wand2, X } from "lucide-react";
import { toast } from "sonner";

import { PasswordInput } from "@/components/auth/password-input";
import { StrengthMeter } from "@/components/auth/strength-meter";
import { ConfirmDeleteDialog } from "@/components/vault/confirm-delete-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { copyToClipboard } from "@/lib/client/clipboard";
import { DEFAULT_PASSWORD_OPTIONS, generatePassword } from "@/lib/crypto/generator";
import { newId } from "@/lib/crypto/vault";
import { itemPayloadSchema } from "@/lib/validation/schemas";
import { useVault } from "@/components/vault/vault-provider";
import { EMPTY_PAYLOAD, ITEM_TYPE_LABEL, payloadWithDefaults, type CustomField, type ItemPayload, type ItemType, type VaultItem } from "@/types";

interface ItemDialogProps {
  open: boolean;
  item: VaultItem | null;
  initialType: ItemType;
  onClose: () => void;
}

const TYPES: ItemType[] = ["login", "note", "card", "identity"];

export function ItemDialog({ open, item, initialType, onClose }: ItemDialogProps) {
  const { folders, saveItem, deleteItem } = useVault();

  const [type, setType] = React.useState<ItemType>(initialType);
  const [payload, setPayload] = React.useState<ItemPayload>(EMPTY_PAYLOAD);
  const [folderId, setFolderId] = React.useState<string>("none");
  const [isFavorite, setIsFavorite] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    setConfirmDelete(false);
    if (item) {
      setType(item.item_type);
      setPayload(payloadWithDefaults(item.payload));
      setFolderId(item.folder_id ?? "none");
      setIsFavorite(item.is_favorite);
    } else {
      setType(initialType);
      setPayload(EMPTY_PAYLOAD);
      setFolderId("none");
      setIsFavorite(false);
    }
  }, [open, item, initialType]);

  const update = <K extends keyof ItemPayload>(key: K, value: ItemPayload[K]) =>
    setPayload((current) => ({ ...current, [key]: value }));

  const updateField = (id: string, patch: Partial<CustomField>) =>
    setPayload((current) => ({
      ...current,
      customFields: current.customFields.map((field) =>
        field.id === id ? { ...field, ...patch } : field,
      ),
    }));

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const parsed = itemPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the highlighted fields");
      return;
    }

    setSaving(true);
    try {
      await saveItem({
        id: item?.id,
        itemType: type,
        payload: parsed.data as ItemPayload,
        folderId: folderId === "none" ? null : folderId,
        isFavorite,
      });
      toast.success(item ? "Item updated" : "Item saved to your vault");
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the item");
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!item) return;
    try {
      await deleteItem(item.id);
      toast.success("Moved to trash", { description: "Restore it within 30 days." });
      setConfirmDelete(false);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete the item");
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{item ? "Edit item" : "New vault item"}</DialogTitle>
            <DialogDescription>
              Everything here is encrypted in this browser with AES-256-GCM before it is saved.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={onSubmit} className="space-y-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TYPES.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setType(option)}
                  className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                    type === option
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-input bg-card text-muted-foreground hover:bg-accent"
                  }`}
                  aria-pressed={type === option}
                >
                  {ITEM_TYPE_LABEL[option].singular}
                </button>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="item-name">Name</Label>
                <Input
                  id="item-name"
                  className="mt-1.5"
                  value={payload.name}
                  onChange={(event) => update("name", event.target.value)}
                  placeholder="e.g. GitHub"
                  maxLength={200}
                  autoFocus
                  required
                />
              </div>

              <div>
                <Label htmlFor="item-folder">Folder</Label>
                <Select value={folderId} onValueChange={setFolderId}>
                  <SelectTrigger id="item-folder" className="mt-1.5">
                    <SelectValue placeholder="No folder" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No folder</SelectItem>
                    {folders.map((folder) => (
                      <SelectItem key={folder.id} value={folder.id}>
                        {folder.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-end">
                <div className="flex w-full items-center justify-between rounded-lg border px-3 py-2.5">
                  <Label htmlFor="favorite" className="mb-0 cursor-pointer">
                    Favorite
                  </Label>
                  <Switch id="favorite" checked={isFavorite} onCheckedChange={setIsFavorite} />
                </div>
              </div>
            </div>

            {type === "login" ? (
              <div className="space-y-4 border-t pt-4">
                <div>
                  <Label htmlFor="item-username">Username or email</Label>
                  <div className="mt-1.5 flex gap-2">
                    <Input
                      id="item-username"
                      value={payload.username}
                      onChange={(event) => update("username", event.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="you@example.com"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void copyToClipboard(payload.username, "Username copied")}
                      disabled={!payload.username}
                    >
                      Copy
                    </Button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="item-password">Password</Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => update("password", generatePassword(DEFAULT_PASSWORD_OPTIONS))}
                    >
                      <Wand2 /> Generate
                    </Button>
                  </div>
                  <div className="mt-1.5">
                    <PasswordInput
                      id="item-password"
                      value={payload.password}
                      onChange={(event) => update("password", event.target.value)}
                      autoComplete="new-password"
                      placeholder="Leave empty if there is no password"
                    />
                  </div>
                  {payload.password ? (
                    <div className="mt-2">
                      <StrengthMeter password={payload.password} compact />
                    </div>
                  ) : null}
                </div>

                <div>
                  <Label htmlFor="item-url">Website URL</Label>
                  <Input
                    id="item-url"
                    className="mt-1.5"
                    value={payload.url}
                    onChange={(event) => update("url", event.target.value)}
                    placeholder="https://example.com"
                    inputMode="url"
                  />
                </div>
              </div>
            ) : null}

            {type === "card" ? (
              <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label htmlFor="cardholder">Cardholder name</Label>
                  <Input
                    id="cardholder"
                    className="mt-1.5"
                    value={payload.cardholder}
                    onChange={(event) => update("cardholder", event.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="card-number">Card number</Label>
                  <PasswordInput
                    id="card-number"
                    value={payload.cardNumber}
                    onChange={(event) => update("cardNumber", event.target.value)}
                    autoComplete="off"
                    placeholder="0000 0000 0000 0000"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="card-month">Expiry month</Label>
                    <Input
                      id="card-month"
                      className="mt-1.5"
                      value={payload.cardExpMonth}
                      onChange={(event) => update("cardExpMonth", event.target.value)}
                      placeholder="MM"
                      inputMode="numeric"
                      maxLength={2}
                    />
                  </div>
                  <div>
                    <Label htmlFor="card-year">Expiry year</Label>
                    <Input
                      id="card-year"
                      className="mt-1.5"
                      value={payload.cardExpYear}
                      onChange={(event) => update("cardExpYear", event.target.value)}
                      placeholder="YYYY"
                      inputMode="numeric"
                      maxLength={4}
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="card-code">Security code</Label>
                  <PasswordInput
                    id="card-code"
                    value={payload.cardCode}
                    onChange={(event) => update("cardCode", event.target.value)}
                    autoComplete="off"
                    placeholder="CVV"
                  />
                </div>
              </div>
            ) : null}

            {type === "identity" ? (
              <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                {(
                  [
                    ["fullName", "Full name"],
                    ["identityEmail", "Email"],
                    ["phone", "Phone"],
                    ["company", "Company"],
                    ["dateOfBirth", "Date of birth"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <Label htmlFor={`identity-${key}`}>{label}</Label>
                    <Input
                      id={`identity-${key}`}
                      className="mt-1.5"
                      value={payload[key]}
                      onChange={(event) => update(key, event.target.value)}
                    />
                  </div>
                ))}
                <div className="sm:col-span-2">
                  <Label htmlFor="identity-address">Address</Label>
                  <Input
                    id="identity-address"
                    className="mt-1.5"
                    value={payload.address}
                    onChange={(event) => update("address", event.target.value)}
                  />
                </div>
              </div>
            ) : null}

            <div className="border-t pt-4">
              <div className="mb-2 flex items-center justify-between">
                <Label className="mb-0">Custom fields</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    update("customFields", [
                      ...payload.customFields,
                      { id: newId(), label: "", value: "", secret: false },
                    ])
                  }
                >
                  <Plus /> Add field
                </Button>
              </div>

              {payload.customFields.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Extra encrypted values — recovery codes, PINs, security answers.
                </p>
              ) : (
                <div className="space-y-2">
                  {payload.customFields.map((field) => (
                    <div key={field.id} className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        className="sm:w-40"
                        placeholder="Label"
                        value={field.label}
                        onChange={(event) => updateField(field.id, { label: event.target.value })}
                        aria-label="Field label"
                      />
                      <Input
                        className="flex-1 font-mono text-[13px]"
                        placeholder="Value"
                        type={field.secret ? "password" : "text"}
                        value={field.value}
                        onChange={(event) => updateField(field.id, { value: event.target.value })}
                        aria-label="Field value"
                      />
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant={field.secret ? "secondary" : "outline"}
                          size="sm"
                          onClick={() => updateField(field.id, { secret: !field.secret })}
                          aria-pressed={field.secret}
                        >
                          {field.secret ? "Hidden" : "Shown"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          aria-label="Remove field"
                          onClick={() =>
                            update(
                              "customFields",
                              payload.customFields.filter((entry) => entry.id !== field.id),
                            )
                          }
                        >
                          <X />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <Label htmlFor="item-notes">Notes</Label>
              <Textarea
                id="item-notes"
                className="mt-1.5 min-h-[90px]"
                value={payload.notes}
                onChange={(event) => update("notes", event.target.value)}
                placeholder="Anything else worth keeping with this item"
              />
            </div>

            {error ? (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            ) : null}

            <DialogFooter className="gap-2 border-t pt-4">
              {item ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 /> Delete
                </Button>
              ) : null}
              <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="animate-spin" /> Saving…
                  </>
                ) : item ? (
                  "Save changes"
                ) : (
                  "Save item"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={confirmDelete}
        title="Move this item to trash?"
        description="It stays in Trash for 30 days, then it is erased permanently."
        confirmLabel="Move to trash"
        onConfirm={() => void onDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
