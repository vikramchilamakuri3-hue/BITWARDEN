/** Domain types shared by the stores and the UI. */

import type { ItemType } from "./lib/api";

export interface CustomField {
  id: string;
  label: string;
  value: string;
  secret: boolean;
}

export interface CardDetails {
  cardholder: string;
  brand: string;
  number: string;
  expiry: string;
  cvv: string;
}

export interface IdentityDetails {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  company: string;
  passport: string;
}

/** The decrypted payload that is serialised and encrypted per item. */
export interface ItemPayload {
  name: string;
  url: string;
  username: string;
  password: string;
  notes: string;
  customFields: CustomField[];
  card: CardDetails;
  identity: IdentityDetails;
  totp: string;
}

export interface DecryptedItem extends ItemPayload {
  id: string;
  itemType: ItemType;
  folderId: string | null;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DecryptedFolder {
  id: string;
  name: string;
  createdAt: string;
}

export interface DecryptedTrashItem extends DecryptedItem {
  trashId: string;
  originalId: string;
  deletedAt: string;
}

export const EMPTY_PAYLOAD: ItemPayload = {
  name: "",
  url: "",
  username: "",
  password: "",
  notes: "",
  customFields: [],
  card: { cardholder: "", brand: "Visa", number: "", expiry: "", cvv: "" },
  identity: { fullName: "", email: "", phone: "", address: "", company: "", passport: "" },
  totp: "",
};

export function payloadWithDefaults(raw: Partial<ItemPayload> | null | undefined): ItemPayload {
  return {
    ...EMPTY_PAYLOAD,
    ...(raw ?? {}),
    customFields: raw?.customFields ?? [],
    card: { ...EMPTY_PAYLOAD.card, ...(raw?.card ?? {}) },
    identity: { ...EMPTY_PAYLOAD.identity, ...(raw?.identity ?? {}) },
  };
}

export const ITEM_TYPE_META: Record<ItemType, { label: string; plural: string }> = {
  login: { label: "Login", plural: "Logins" },
  note: { label: "Secure note", plural: "Secure notes" },
  card: { label: "Card", plural: "Cards" },
  identity: { label: "Identity", plural: "Identities" },
};
