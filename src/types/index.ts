export type ItemType = "login" | "note" | "card" | "identity";

export interface CustomField {
  id: string;
  label: string;
  value: string;
  secret: boolean;
}

/** Decrypted payload shape — only ever exists in memory on the client. */
export interface ItemPayload {
  name: string;
  notes: string;
  url: string;
  username: string;
  password: string;
  cardholder: string;
  cardNumber: string;
  cardExpMonth: string;
  cardExpYear: string;
  cardCode: string;
  fullName: string;
  identityEmail: string;
  phone: string;
  address: string;
  dateOfBirth: string;
  company: string;
  customFields: CustomField[];
}

export const EMPTY_PAYLOAD: ItemPayload = {
  name: "",
  notes: "",
  url: "",
  username: "",
  password: "",
  cardholder: "",
  cardNumber: "",
  cardExpMonth: "",
  cardExpYear: "",
  cardCode: "",
  fullName: "",
  identityEmail: "",
  phone: "",
  address: "",
  dateOfBirth: "",
  company: "",
  customFields: [],
};

export function payloadWithDefaults(raw: Partial<ItemPayload> | null | undefined): ItemPayload {
  return {
    ...EMPTY_PAYLOAD,
    ...(raw ?? {}),
    customFields: raw?.customFields ?? [],
  };
}

/** Row as stored in Postgres — `encrypted_payload` is AES-256-GCM ciphertext. */
export interface VaultItemRow {
  id: string;
  user_id: string;
  folder_id: string | null;
  item_type: ItemType;
  encrypted_payload: string;
  encryption_version: number;
  is_favorite: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** Row plus its decrypted payload, as held in client memory. */
export interface VaultItem extends VaultItemRow {
  payload: ItemPayload;
  decrypted: boolean;
}

export interface FolderRow {
  id: string;
  user_id: string;
  name: string; // ciphertext
  created_at: string;
  updated_at: string;
}

export interface Folder {
  id: string;
  name: string; // plaintext, client-side only
  createdAt: string;
}

export interface VaultKeyRow {
  user_id: string;
  kdf_params: {
    algorithm: "argon2id";
    salt: string;
    memorySize: number;
    iterations: number;
    parallelism: number;
    hashLength: number;
  };
  wrapped_vault_key: string;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserPreferences {
  user_id: string;
  theme: "light" | "dark" | "system";
  auto_lock_timeout: number;
  notification_preferences: Record<string, unknown>;
}

export interface SecurityEvent {
  id: string;
  user_id: string;
  event_type: string;
  event_metadata: Record<string, unknown> | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export const ITEM_TYPE_LABEL: Record<ItemType, { singular: string; plural: string }> = {
  login: { singular: "Login", plural: "Logins" },
  note: { singular: "Secure note", plural: "Secure notes" },
  card: { singular: "Card", plural: "Cards" },
  identity: { singular: "Identity", plural: "Identities" },
};
