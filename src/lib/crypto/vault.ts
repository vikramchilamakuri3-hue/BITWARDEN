/**
 * Client-side cryptography for the zero-knowledge vault.
 *
 *   master password
 *        │  Argon2id (64 MiB, t=3, p=1, 16-byte random salt)
 *        ▼
 *   master key (32 bytes, memory only)
 *        │  HKDF-SHA256, info="aegis-vault:enc:v1"
 *        ▼
 *   encryption key (AES-256-GCM)  ── unwraps ──▶  vault key (32 random bytes)
 *                                                      │
 *                                              AES-256-GCM per item
 *
 * The master password, the master key and the vault key never leave this
 * module's callers' memory and are never written to storage or sent anywhere.
 * Only `wrappedVaultKey` (AES-GCM ciphertext of the vault key) is stored.
 */

import { argon2id } from "hash-wasm";

export const ENCRYPTION_VERSION = 1 as const;
export const MIN_MASTER_PASSWORD_LENGTH = 12;

const HKDF_INFO = "aegis-vault:enc:v1";
const VAULT_KEY_AAD = "aegis:vault-key:v1";
const NONCE_BYTES = 12;
const KEY_BYTES = 32;

export interface KdfParams {
  algorithm: "argon2id";
  salt: string; // base64, 16 bytes
  memorySize: number; // KiB
  iterations: number;
  parallelism: number;
  hashLength: number;
}

export const DEFAULT_KDF_PARAMS: Omit<KdfParams, "salt"> = {
  algorithm: "argon2id",
  memorySize: 65536, // 64 MiB
  iterations: 3,
  parallelism: 1,
  hashLength: KEY_BYTES,
};

function subtle(): SubtleCrypto {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error(
      "Web Crypto is unavailable. Open the app over HTTPS in a modern browser.",
    );
  }
  return cryptoObj.subtle;
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
}

export function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i] as number);
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function wipe(...buffers: Array<Uint8Array | null | undefined>): void {
  for (const buffer of buffers) if (buffer) buffer.fill(0);
}

// --------------------------------------------------------------------------- //
// Key derivation
// --------------------------------------------------------------------------- //
export function createKdfParams(): KdfParams {
  return { ...DEFAULT_KDF_PARAMS, salt: toBase64(randomBytes(16)) };
}

export async function deriveMasterKey(password: string, kdf: KdfParams): Promise<Uint8Array> {
  if (kdf.algorithm !== "argon2id") throw new Error(`Unsupported KDF: ${kdf.algorithm}`);
  const key = await argon2id({
    password: password.normalize("NFKC"),
    salt: fromBase64(kdf.salt),
    parallelism: kdf.parallelism,
    iterations: kdf.iterations,
    memorySize: kdf.memorySize,
    hashLength: kdf.hashLength,
    outputType: "binary",
  });
  return key;
}

async function deriveEncryptionKey(masterKey: Uint8Array): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", toArrayBuffer(masterKey), "HKDF", false, [
    "deriveBits",
  ]);
  const bits = await subtle().deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(0),
      info: toArrayBuffer(new TextEncoder().encode(HKDF_INFO)),
    },
    base,
    KEY_BYTES * 8,
  );
  const raw = new Uint8Array(bits);
  const key = await subtle().importKey("raw", toArrayBuffer(raw), { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
  wipe(raw);
  return key;
}

async function importVaultKey(vaultKey: Uint8Array): Promise<CryptoKey> {
  return subtle().importKey("raw", toArrayBuffer(vaultKey), { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

// --------------------------------------------------------------------------- //
// AES-256-GCM
// --------------------------------------------------------------------------- //
export async function encryptBytes(
  key: CryptoKey,
  plaintext: Uint8Array,
  aad?: string,
): Promise<string> {
  const nonce = randomBytes(NONCE_BYTES);
  const ciphertext = await subtle().encrypt(
    {
      name: "AES-GCM",
      iv: toArrayBuffer(nonce),
      tagLength: 128,
      ...(aad ? { additionalData: toArrayBuffer(new TextEncoder().encode(aad)) } : {}),
    },
    key,
    toArrayBuffer(plaintext),
  );
  const packed = new Uint8Array(nonce.length + ciphertext.byteLength);
  packed.set(nonce, 0);
  packed.set(new Uint8Array(ciphertext), nonce.length);
  return toBase64(packed);
}

export async function decryptBytes(
  key: CryptoKey,
  blob: string,
  aad?: string,
): Promise<Uint8Array> {
  const packed = fromBase64(blob);
  if (packed.length <= NONCE_BYTES + 16) throw new Error("Malformed ciphertext");
  const plaintext = await subtle().decrypt(
    {
      name: "AES-GCM",
      iv: toArrayBuffer(packed.slice(0, NONCE_BYTES)),
      tagLength: 128,
      ...(aad ? { additionalData: toArrayBuffer(new TextEncoder().encode(aad)) } : {}),
    },
    key,
    toArrayBuffer(packed.slice(NONCE_BYTES)),
  );
  return new Uint8Array(plaintext);
}

// --------------------------------------------------------------------------- //
// Vault key wrapping
// --------------------------------------------------------------------------- //
export interface NewVaultKey {
  kdf: KdfParams;
  wrappedVaultKey: string;
}

/** First-time setup: create a random vault key and wrap it with the master password. */
export async function createVaultKeyMaterial(masterPassword: string): Promise<NewVaultKey> {
  const kdf = createKdfParams();
  const masterKey = await deriveMasterKey(masterPassword, kdf);
  const encryptionKey = await deriveEncryptionKey(masterKey);
  const vaultKey = randomBytes(KEY_BYTES);
  try {
    const wrappedVaultKey = await encryptBytes(encryptionKey, vaultKey, VAULT_KEY_AAD);
    return { kdf, wrappedVaultKey };
  } finally {
    wipe(masterKey, vaultKey);
  }
}

/** Unlock: recover the vault key. Throws when the master password is wrong. */
export async function unwrapVaultKey(
  masterPassword: string,
  kdf: KdfParams,
  wrappedVaultKey: string,
): Promise<Uint8Array> {
  const masterKey = await deriveMasterKey(masterPassword, kdf);
  const encryptionKey = await deriveEncryptionKey(masterKey);
  wipe(masterKey);
  try {
    return await decryptBytes(encryptionKey, wrappedVaultKey, VAULT_KEY_AAD);
  } catch {
    throw new Error("Incorrect master password");
  }
}

/** Rotate the master password: same vault key, new wrapping. */
export async function rewrapVaultKey(
  newMasterPassword: string,
  vaultKey: Uint8Array,
): Promise<NewVaultKey> {
  const kdf = createKdfParams();
  const masterKey = await deriveMasterKey(newMasterPassword, kdf);
  const encryptionKey = await deriveEncryptionKey(masterKey);
  wipe(masterKey);
  const wrappedVaultKey = await encryptBytes(encryptionKey, vaultKey, VAULT_KEY_AAD);
  return { kdf, wrappedVaultKey };
}

// --------------------------------------------------------------------------- //
// Vault payloads
// --------------------------------------------------------------------------- //
export function itemAad(itemId: string): string {
  return `aegis:item:${itemId}`;
}

export function folderAad(folderId: string): string {
  return `aegis:folder:${folderId}`;
}

export async function encryptJson(
  vaultKey: Uint8Array,
  payload: unknown,
  aad: string,
): Promise<string> {
  const key = await importVaultKey(vaultKey);
  return encryptBytes(key, new TextEncoder().encode(JSON.stringify(payload)), aad);
}

export async function decryptJson<T>(
  vaultKey: Uint8Array,
  blob: string,
  aad: string,
): Promise<T> {
  const key = await importVaultKey(vaultKey);
  const plaintext = await decryptBytes(key, blob, aad);
  return JSON.parse(new TextDecoder().decode(plaintext)) as T;
}

/** A fresh RFC 4122 v4 identifier, generated before encryption so it can be the AAD. */
export function newId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = randomBytes(16);
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
