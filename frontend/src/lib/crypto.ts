/**
 * Zero-knowledge crypto layer.
 *
 * Everything here runs in the browser with the Web Crypto API. The master
 * password is used only to derive keys; it is never stored, logged or sent.
 *
 *   master password
 *        │  PBKDF2-SHA256, 600 000 iterations, per-user 16-byte salt
 *        ▼
 *   master key material (32 bytes, memory only)
 *        ├── HKDF "aegis:auth:v1"  -> auth hash  -> sent to the server (argon2id there)
 *        └── HKDF "aegis:wrap:v1"  -> wrapping key -> AES-256-GCM unwraps the vault key
 *
 * The vault key is a random 256-bit value wrapped by the wrapping key. Rotating
 * the master password only re-wraps the vault key — vault items are untouched.
 */

const subtle = globalThis.crypto?.subtle;

export const KDF_ALGORITHM = "PBKDF2-SHA256" as const;
export const DEFAULT_ITERATIONS = 600_000;
export const MIN_ITERATIONS = 100_000;
export const NONCE_BYTES = 12;
export const KEY_BYTES = 32;

const AUTH_INFO = "aegis:auth:v1";
const WRAP_INFO = "aegis:wrap:v1";
const RECOVERY_INFO = "aegis:recovery:v1";
const VAULT_KEY_AAD = "aegis:vault-key:v1";
const RECOVERY_AAD = "aegis:recovery-key:v1";

export interface KdfConfiguration {
  algorithm: typeof KDF_ALGORITHM;
  iterations: number;
  salt: string;
}

export function assertCryptoAvailable(): void {
  if (!subtle) {
    throw new Error(
      "Web Crypto is unavailable. Open Aegis Vault over HTTPS (or localhost) in a modern browser.",
    );
  }
}

/** Copy into a plain ArrayBuffer so the value is a valid BufferSource everywhere. */
function ab(view: Uint8Array): ArrayBuffer {
  return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
}

export function randomBytes(length: number): Uint8Array {
  assertCryptoAvailable();
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export function randomId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function zeroize(...buffers: Array<Uint8Array | null | undefined>): void {
  for (const buf of buffers) if (buf) buf.fill(0);
}

// --------------------------------------------------------------------------- //
// Key derivation
// --------------------------------------------------------------------------- //
async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const baseKey = await subtle!.importKey(
    "raw",
    ab(new TextEncoder().encode(password.normalize("NFKC"))),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await subtle!.deriveBits(
    { name: "PBKDF2", salt: ab(salt), iterations, hash: "SHA-256" },
    baseKey,
    256,
  );
  return new Uint8Array(bits);
}

async function hkdf(ikm: Uint8Array, info: string, length = KEY_BYTES): Promise<Uint8Array> {
  const key = await subtle!.importKey("raw", ab(ikm), "HKDF", false, ["deriveBits"]);
  const bits = await subtle!.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(0),
      info: ab(new TextEncoder().encode(info)),
    },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await subtle!.digest("SHA-256", ab(bytes)));
}

async function importAesKey(raw: Uint8Array): Promise<CryptoKey> {
  return subtle!.importKey("raw", ab(raw), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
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
  const ciphertext = await subtle!.encrypt(
    {
      name: "AES-GCM",
      iv: ab(nonce),
      tagLength: 128,
      ...(aad ? { additionalData: ab(new TextEncoder().encode(aad)) } : {}),
    },
    key,
    ab(plaintext),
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
  const nonce = packed.slice(0, NONCE_BYTES);
  const ciphertext = packed.slice(NONCE_BYTES);
  const plaintext = await subtle!.decrypt(
    {
      name: "AES-GCM",
      iv: ab(nonce),
      tagLength: 128,
      ...(aad ? { additionalData: ab(new TextEncoder().encode(aad)) } : {}),
    },
    key,
    ab(ciphertext),
  );
  return new Uint8Array(plaintext);
}

export async function encryptString(
  vaultKey: Uint8Array,
  value: string,
  aad?: string,
): Promise<string> {
  const key = await importAesKey(vaultKey);
  return encryptBytes(key, new TextEncoder().encode(value), aad);
}

export async function decryptString(
  vaultKey: Uint8Array,
  blob: string,
  aad?: string,
): Promise<string> {
  const key = await importAesKey(vaultKey);
  return new TextDecoder().decode(await decryptBytes(key, blob, aad));
}

// --------------------------------------------------------------------------- //
// Account key material
// --------------------------------------------------------------------------- //
export interface AccountKeys {
  kdf: KdfConfiguration;
  authHash: string;
  encryptedKeyMaterial: string;
  recoveryCode: string;
  recoveryKeyMaterial: string;
}

export function makeKdfConfiguration(iterations = DEFAULT_ITERATIONS): KdfConfiguration {
  return {
    algorithm: KDF_ALGORITHM,
    iterations: Math.max(MIN_ITERATIONS, Math.round(iterations)),
    salt: toBase64(randomBytes(16)),
  };
}

/** Derive the value the server authenticates against. Never the password itself. */
export async function deriveAuthHash(password: string, kdf: KdfConfiguration): Promise<string> {
  const masterBits = await pbkdf2(password, fromBase64(kdf.salt), kdf.iterations);
  const authHash = await hkdf(masterBits, AUTH_INFO, KEY_BYTES);
  const encoded = toBase64(authHash);
  zeroize(masterBits, authHash);
  return encoded;
}

async function wrappingKeyFrom(password: string, kdf: KdfConfiguration): Promise<CryptoKey> {
  const masterBits = await pbkdf2(password, fromBase64(kdf.salt), kdf.iterations);
  const wrapBits = await hkdf(masterBits, WRAP_INFO, KEY_BYTES);
  const key = await importAesKey(wrapBits);
  zeroize(masterBits, wrapBits);
  return key;
}

/** Build every secret the account needs, once, at registration. */
export async function createAccountKeys(
  password: string,
  iterations = DEFAULT_ITERATIONS,
): Promise<AccountKeys> {
  assertCryptoAvailable();
  const kdf = makeKdfConfiguration(iterations);
  const masterBits = await pbkdf2(password, fromBase64(kdf.salt), kdf.iterations);
  const authBits = await hkdf(masterBits, AUTH_INFO, KEY_BYTES);
  const wrapBits = await hkdf(masterBits, WRAP_INFO, KEY_BYTES);

  const vaultKey = randomBytes(KEY_BYTES);
  const encryptedKeyMaterial = await encryptBytes(
    await importAesKey(wrapBits),
    vaultKey,
    VAULT_KEY_AAD,
  );

  const recoveryCode = generateRecoveryCode();
  const recoveryBits = await recoveryKeyBits(recoveryCode);
  const recoveryKeyMaterial = await encryptBytes(
    await importAesKey(recoveryBits),
    vaultKey,
    RECOVERY_AAD,
  );

  const result: AccountKeys = {
    kdf,
    authHash: toBase64(authBits),
    encryptedKeyMaterial,
    recoveryCode,
    recoveryKeyMaterial,
  };

  zeroize(masterBits, authBits, wrapBits, recoveryBits, vaultKey);
  return result;
}

/** Unwrap the vault key with the master password. Throws when the password is wrong. */
export async function unlockVaultKey(
  password: string,
  kdf: KdfConfiguration,
  encryptedKeyMaterial: string,
): Promise<Uint8Array> {
  assertCryptoAvailable();
  const wrappingKey = await wrappingKeyFrom(password, kdf);
  try {
    return await decryptBytes(wrappingKey, encryptedKeyMaterial, VAULT_KEY_AAD);
  } catch {
    throw new Error("Incorrect master password");
  }
}

/** Re-wrap the existing vault key under a new master password. */
export async function rewrapVaultKey(
  newPassword: string,
  vaultKey: Uint8Array,
  newKdf: KdfConfiguration,
): Promise<string> {
  const wrappingKey = await wrappingKeyFrom(newPassword, newKdf);
  return encryptBytes(wrappingKey, vaultKey, VAULT_KEY_AAD);
}

// --------------------------------------------------------------------------- //
// Recovery code (Crockford base32, 160 bits, shown once)
// --------------------------------------------------------------------------- //
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += CROCKFORD[(value << (5 - bits)) & 31];
  return out;
}

export function generateRecoveryCode(): string {
  const raw = base32Encode(randomBytes(20)); // 32 chars
  return (raw.match(/.{1,4}/g) ?? []).join("-");
}

export function normaliseRecoveryCode(code: string): string {
  return code
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0");
}

async function recoveryKeyBits(code: string): Promise<Uint8Array> {
  const normalised = normaliseRecoveryCode(code);
  const digest = await sha256(new TextEncoder().encode(normalised));
  const bits = await hkdf(digest, RECOVERY_INFO, KEY_BYTES);
  zeroize(digest);
  return bits;
}

export async function recoverVaultKey(
  code: string,
  recoveryKeyMaterial: string,
): Promise<Uint8Array> {
  const bits = await recoveryKeyBits(code);
  try {
    return await decryptBytes(await importAesKey(bits), recoveryKeyMaterial, RECOVERY_AAD);
  } catch {
    throw new Error("That recovery code does not unlock this vault");
  } finally {
    zeroize(bits);
  }
}

export async function rewrapWithRecoveryCode(
  code: string,
  vaultKey: Uint8Array,
): Promise<string> {
  const bits = await recoveryKeyBits(code);
  const material = await encryptBytes(await importAesKey(bits), vaultKey, RECOVERY_AAD);
  zeroize(bits);
  return material;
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
  return encryptString(vaultKey, JSON.stringify(payload), aad);
}

export async function decryptJson<T>(vaultKey: Uint8Array, blob: string, aad: string): Promise<T> {
  const raw = await decryptString(vaultKey, blob, aad);
  return JSON.parse(raw) as T;
}
