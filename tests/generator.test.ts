import { describe, expect, it } from "vitest";

import {
  DEFAULT_PASSWORD_OPTIONS,
  DEFAULT_PASSPHRASE_OPTIONS,
  estimateStrength,
  generatePassphrase,
  generatePassword,
} from "@/lib/crypto/generator";
import { WORDLIST } from "@/lib/crypto/wordlist";

describe("password generator", () => {
  it("respects the requested length", () => {
    for (const length of [8, 12, 20, 64]) {
      expect(generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length })).toHaveLength(length);
    }
  });

  it("only uses characters from the selected sets", () => {
    const digitsOnly = generatePassword({
      length: 24,
      uppercase: false,
      lowercase: false,
      numbers: true,
      symbols: false,
      avoidAmbiguous: false,
    });
    expect(digitsOnly).toMatch(/^[0-9]+$/);
  });

  it("includes every enabled character class", () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const password = generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 16 });
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[0-9]/);
      expect(password).toMatch(/[^A-Za-z0-9]/);
    }
  });

  it("omits ambiguous characters when asked", () => {
    const password = generatePassword({
      ...DEFAULT_PASSWORD_OPTIONS,
      length: 40,
      avoidAmbiguous: true,
    });
    expect(password).not.toMatch(/[lI1O0o|`'"]/);
  });

  it("never repeats a value", () => {
    const samples = new Set(
      Array.from({ length: 50 }, () => generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 20 })),
    );
    expect(samples.size).toBe(50);
  });
});

describe("passphrase generator", () => {
  it("joins the requested number of words", () => {
    const phrase = generatePassphrase(
      { ...DEFAULT_PASSPHRASE_OPTIONS, words: 5, includeNumber: false },
      WORDLIST,
    );
    expect(phrase.split("-")).toHaveLength(5);
  });

  it("adds a digit when requested", () => {
    const phrase = generatePassphrase({ ...DEFAULT_PASSPHRASE_OPTIONS, words: 4 }, WORDLIST);
    expect(phrase).toMatch(/[0-9]/);
  });

  it("uses the configured separator", () => {
    const phrase = generatePassphrase(
      { words: 4, separator: ".", capitalize: false, includeNumber: false },
      WORDLIST,
    );
    expect(phrase.split(".")).toHaveLength(4);
  });
});

describe("strength estimation", () => {
  it("scores common passwords as very weak", () => {
    expect(estimateStrength("password").score).toBe(0);
    expect(estimateStrength("12345678").score).toBe(0);
  });

  it("scores a generated password highly", () => {
    const result = estimateStrength(generatePassword(DEFAULT_PASSWORD_OPTIONS));
    expect(result.score).toBeGreaterThanOrEqual(3);
    expect(result.entropy).toBeGreaterThan(80);
  });

  it("grows with length", () => {
    const short = estimateStrength("Abcdef1!ghij");
    const long = estimateStrength("Abcdef1!ghijklmnopqrstuvwx");
    expect(long.entropy).toBeGreaterThan(short.entropy);
  });
});
