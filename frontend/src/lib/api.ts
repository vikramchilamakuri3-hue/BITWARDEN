/** Typed fetch wrapper: bearer auth, single-flight refresh, typed errors. */

import type { KdfConfiguration } from "./crypto";

const BASE_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${BASE_URL}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { access_token: string };
        accessToken = data.access_token;
        return data.access_token;
      } catch {
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

function extractDetail(payload: unknown, fallback: string): string {
  if (typeof payload === "string" && payload) return payload;
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (typeof record.detail === "string") return record.detail;
    if (Array.isArray(record.detail) && record.detail.length > 0) {
      const first = record.detail[0] as Record<string, unknown>;
      const loc = Array.isArray(first?.loc) ? first.loc.slice(1).join(".") : "";
      const msg = typeof first?.msg === "string" ? first.msg : "Invalid value";
      return loc ? `${loc}: ${msg}` : msg;
    }
  }
  return fallback;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
  retryOn401?: boolean;
  signal?: AbortSignal;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, retryOn401 = true, signal } = options;

  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      credentials: "include",
      signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if ((error as Error)?.name === "AbortError") throw error;
    throw new ApiError(0, "Cannot reach the server. Check that the API is running.");
  }

  if (res.status === 401 && auth && retryOn401) {
    const fresh = await refreshAccessToken();
    if (fresh) return request<T>(path, { ...options, retryOn401: false });
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }

  if (!res.ok) {
    throw new ApiError(res.status, extractDetail(payload, `Request failed (${res.status})`));
  }
  return payload as T;
}

// --------------------------------------------------------------------------- //
// Domain types + endpoints
// --------------------------------------------------------------------------- //
export type ItemType = "login" | "note" | "card" | "identity";

export interface ApiUser {
  id: string;
  email: string;
  is_verified: boolean;
  created_at: string;
  last_login_at: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: ApiUser;
}

export interface ApiVaultItem {
  id: string;
  item_type: ItemType;
  encrypted_data: string;
  folder_id: string | null;
  favorite: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApiTrashItem {
  id: string;
  original_item_id: string;
  item_type: ItemType;
  encrypted_data: string;
  folder_id: string | null;
  favorite: boolean;
  item_created_at: string | null;
  deleted_at: string;
}

export interface ApiFolder {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface SecuritySettings {
  encrypted_key_material: string;
  recovery_key_material: string | null;
  kdf_configuration: KdfConfiguration;
  updated_at: string;
}

export const api = {
  // auth --------------------------------------------------------------------
  kdfParams: (email: string) =>
    request<{ kdf_configuration: KdfConfiguration }>("/auth/kdf-params", {
      method: "POST",
      auth: false,
      body: { email },
    }),

  register: (body: {
    email: string;
    auth_hash: string;
    kdf_configuration: KdfConfiguration;
    encrypted_key_material: string;
    recovery_key_material?: string | null;
  }) =>
    request<{ user: ApiUser; message: string; dev_verification_token: string | null }>(
      "/auth/register",
      { method: "POST", auth: false, body },
    ),

  verifyEmail: (token: string) =>
    request<{ message: string }>("/auth/verify-email", {
      method: "POST",
      auth: false,
      body: { token },
    }),

  resendVerification: (email: string) =>
    request<{ message: string; dev_token: string | null }>("/auth/resend-verification", {
      method: "POST",
      auth: false,
      body: { email },
    }),

  login: (email: string, authHash: string) =>
    request<TokenResponse>("/auth/login", {
      method: "POST",
      auth: false,
      body: { email, auth_hash: authHash },
    }),

  logout: () => request<{ message: string }>("/auth/logout", { method: "POST", auth: false }),

  me: () => request<ApiUser>("/auth/me"),

  securitySettings: () => request<SecuritySettings>("/auth/security-settings"),

  forgotPassword: (email: string) =>
    request<{ message: string; dev_token: string | null }>("/auth/forgot-password", {
      method: "POST",
      auth: false,
      body: { email },
    }),

  resetPasswordPrepare: (token: string) =>
    request<{
      email_masked: string;
      kdf_configuration: KdfConfiguration;
      recovery_key_material: string | null;
      has_recovery_code: boolean;
    }>("/auth/reset-password/prepare", { method: "POST", auth: false, body: { token } }),

  resetPassword: (body: {
    token: string;
    auth_hash: string;
    kdf_configuration: KdfConfiguration;
    encrypted_key_material: string;
    recovery_key_material?: string | null;
  }) => request<{ message: string }>("/auth/reset-password", { method: "POST", auth: false, body }),

  changeMasterPassword: (body: {
    current_auth_hash: string;
    new_auth_hash: string;
    kdf_configuration: KdfConfiguration;
    encrypted_key_material: string;
    recovery_key_material?: string | null;
  }) => request<{ message: string }>("/auth/change-master-password", { method: "POST", body }),

  // vault -------------------------------------------------------------------
  listItems: () => request<ApiVaultItem[]>("/vault/items"),

  createItem: (body: {
    id: string;
    item_type: ItemType;
    encrypted_data: string;
    folder_id: string | null;
    favorite: boolean;
  }) => request<ApiVaultItem>("/vault/items", { method: "POST", body }),

  updateItem: (
    id: string,
    body: Partial<{
      item_type: ItemType;
      encrypted_data: string;
      folder_id: string | null;
      favorite: boolean;
    }>,
  ) => request<ApiVaultItem>(`/vault/items/${id}`, { method: "PATCH", body }),

  toggleFavorite: (id: string) =>
    request<ApiVaultItem>(`/vault/items/${id}/favorite`, { method: "POST" }),

  deleteItem: (id: string) => request<ApiTrashItem>(`/vault/items/${id}`, { method: "DELETE" }),

  listTrash: () => request<ApiTrashItem[]>("/vault/trash"),

  restoreItem: (trashId: string) =>
    request<ApiVaultItem>(`/vault/trash/${trashId}/restore`, { method: "POST" }),

  purgeItem: (trashId: string) =>
    request<void>(`/vault/trash/${trashId}`, { method: "DELETE" }),

  emptyTrash: () => request<void>("/vault/trash", { method: "DELETE" }),

  // folders -----------------------------------------------------------------
  listFolders: () => request<ApiFolder[]>("/folders"),

  createFolder: (id: string, name: string) =>
    request<ApiFolder>("/folders", { method: "POST", body: { id, name } }),

  renameFolder: (id: string, name: string) =>
    request<ApiFolder>(`/folders/${id}`, { method: "PATCH", body: { name } }),

  deleteFolder: (id: string) => request<void>(`/folders/${id}`, { method: "DELETE" }),

  // account -----------------------------------------------------------------
  sessions: () =>
    request<Array<{ id: string; created_at: string; expires_at: string; user_agent: string | null; ip_address: string | null }>>(
      "/account/sessions",
    ),

  revokeSessions: () =>
    request<{ message: string }>("/account/sessions", { method: "DELETE" }),

  deleteAccount: (authHash: string) =>
    request<void>("/account", { method: "DELETE", body: { auth_hash: authHash } }),
};
