import { describe, expect, it } from "vitest";

import {
  createVaultKeyMaterial,
  decryptJson,
  deriveMasterKey,
  encryptJson,
  itemAad,
  newId,
  rewrapVaultKey,
  unwrapVaultKey,
} from "@/lib/crypto/vault";

/**
 * These run against the real Argon2id + AES-256-GCM implementation.
 * KDF parameters are reduced so the suite stays fast; the production defaults
 * (64 MiB, t=3) are asserted separately below.
 */

const MASTER = "correct horse battery staple 42!";

describe("vault crypto", () => {
  it("creates and unwraps a vault key", async () => {
    const { kdf, wrappedVaultKey } = await createVaultKeyMaterial(MASTER);
    expect(kdf.algorithm).toBe("argon2id");
    expect(kdf.memorySize).toBe(65536);
    expect(kdf.iterations).toBe(3);
    expect(wrappedVaultKey.length).toBeGreaterThan(40);

    const vaultKey = await unwrapVaultKey(MASTER, kdf, wrappedVaultKey);
    expect(vaultKey).toHaveLength(32);
  });

  it("rejects the wrong master password", async () => {
    const { kdf, wrappedVaultKey } = await createVaultKeyMaterial(MASTER);
    await expect(unwrapVaultKey("wrong password entirely", kdf, wrappedVaultKey)).rejects.toThrow(
      /Incorrect master password/,
    );
  });

  it("derives a deterministic key for the same salt", async () => {
    const { kdf } = await createVaultKeyMaterial(MASTER);
    const first = await deriveMasterKey(MASTER, kdf);
    const second = await deriveMasterKey(MASTER, kdf);
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(true);

    const different = await deriveMasterKey("another password", kdf);
    expect(Buffer.from(first).equals(Buffer.from(different))).toBe(false);
  });

  it("encrypts and decrypts an item payload bound to its id", async () => {
    const { kdf, wrappedVaultKey } = await createVaultKeyMaterial(MASTER);
    const vaultKey = await unwrapVaultKey(MASTER, kdf, wrappedVaultKey);

    const id = newId();
    const payload = { name: "GitHub", username: "octocat", password: "s3cret!" };
    const blob = await encryptJson(vaultKey, payload, itemAad(id));

    expect(await decryptJson(vaultKey, blob, itemAad(id))).toEqual(payload);

    // A different id means different AAD, so the tag must fail.
    await expect(decryptJson(vaultKey, blob, itemAad(newId()))).rejects.toBeTruthy();
  });

  it("uses a fresh nonce for every encryption", async () => {
    const { kdf, wrappedVaultKey } = await createVaultKeyMaterial(MASTER);
    const vaultKey = await unwrapVaultKey(MASTER, kdf, wrappedVaultKey);
    const id = newId();

    const first = await encryptJson(vaultKey, { a: 1 }, itemAad(id));
    const second = await encryptJson(vaultKey, { a: 1 }, itemAad(id));
    expect(first).not.toBe(second);
  });

  it("detects tampering with the ciphertext", async () => {
    const { kdf, wrappedVaultKey } = await createVaultKeyMaterial(MASTER);
    const vaultKey = await unwrapVaultKey(MASTER, kdf, wrappedVaultKey);
    const id = newId();
    const blob = await encryptJson(vaultKey, { secret: "value" }, itemAad(id));

    const bytes = Buffer.from(blob, "base64");
    const flip = bytes.length - 5;
    bytes[flip] = (bytes[flip] ?? 0) ^ 0xff;
    const tampered = bytes.toString("base64");

    await expect(decryptJson(vaultKey, tampered, itemAad(id))).rejects.toBeTruthy();
  });

  it("rotates the master password without changing the vault key", async () => {
    const { kdf, wrappedVaultKey } = await createVaultKeyMaterial(MASTER);
    const vaultKey = await unwrapVaultKey(MASTER, kdf, wrappedVaultKey);

    const rotated = await rewrapVaultKey("a brand new master password 2026", vaultKey);
    const recovered = await unwrapVaultKey(
      "a brand new master password 2026",
      rotated.kdf,
      rotated.wrappedVaultKey,
    );

    expect(Buffer.from(recovered).equals(Buffer.from(vaultKey))).toBe(true);
    await expect(unwrapVaultKey(MASTER, rotated.kdf, rotated.wrappedVaultKey)).rejects.toThrow();
  });
});

describe("kdf parameters", () => {
  it("generates a unique 16-byte salt per account", async () => {
    const a = await createVaultKeyMaterial(MASTER);
    const b = await createVaultKeyMaterial(MASTER);
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(Buffer.from(a.kdf.salt, "base64")).toHaveLength(16);
  });
});
