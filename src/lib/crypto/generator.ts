/**
 * Password and passphrase generation with a CSPRNG.
 *
 * crypto.getRandomValues() only — Math.random() is never used, and modulo bias
 * is removed by rejection sampling.
 */

export interface PasswordOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  avoidAmbiguous: boolean;
}

export interface PassphraseOptions {
  words: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
}

export const DEFAULT_PASSWORD_OPTIONS: PasswordOptions = {
  length: 20,
  uppercase: true,
  lowercase: true,
  numbers: true,
  symbols: true,
  avoidAmbiguous: false,
};

export const DEFAULT_PASSPHRASE_OPTIONS: PassphraseOptions = {
  words: 5,
  separator: "-",
  capitalize: true,
  includeNumber: true,
};

const SETS = {
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  numbers: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/",
};

const AMBIGUOUS = new Set(["l", "I", "1", "O", "0", "o", "|", "`", "'", '"']);

function secureRandomInt(max: number): number {
  if (max <= 0) return 0;
  const limit = Math.floor(0xffffffff / max) * max;
  const buffer = new Uint32Array(1);
  let value = 0;
  do {
    globalThis.crypto.getRandomValues(buffer);
    value = buffer[0] as number;
  } while (value >= limit);
  return value % max;
}

function pick(source: string): string {
  return source.charAt(secureRandomInt(source.length));
}

function poolFor(options: PasswordOptions): string {
  let pool = "";
  if (options.lowercase) pool += SETS.lowercase;
  if (options.uppercase) pool += SETS.uppercase;
  if (options.numbers) pool += SETS.numbers;
  if (options.symbols) pool += SETS.symbols;
  if (options.avoidAmbiguous) {
    pool = Array.from(pool)
      .filter((char) => !AMBIGUOUS.has(char))
      .join("");
  }
  return pool || SETS.lowercase;
}

function withoutAmbiguous(source: string, options: PasswordOptions): string {
  if (!options.avoidAmbiguous) return source;
  const filtered = Array.from(source)
    .filter((char) => !AMBIGUOUS.has(char))
    .join("");
  return filtered || source;
}

export function generatePassword(options: PasswordOptions): string {
  const length = Math.min(128, Math.max(8, Math.round(options.length)));
  const pool = poolFor(options);

  const guaranteed: string[] = [];
  if (options.lowercase) guaranteed.push(pick(withoutAmbiguous(SETS.lowercase, options)));
  if (options.uppercase) guaranteed.push(pick(withoutAmbiguous(SETS.uppercase, options)));
  if (options.numbers) guaranteed.push(pick(withoutAmbiguous(SETS.numbers, options)));
  if (options.symbols) guaranteed.push(pick(withoutAmbiguous(SETS.symbols, options)));

  const chars = guaranteed.slice(0, length);
  while (chars.length < length) chars.push(pick(pool));

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = secureRandomInt(i + 1);
    const a = chars[i] as string;
    chars[i] = chars[j] as string;
    chars[j] = a;
  }
  return chars.join("");
}

export function generatePassphrase(
  options: PassphraseOptions,
  wordlist: readonly string[],
): string {
  if (wordlist.length === 0) throw new Error("Wordlist is empty");
  const count = Math.min(12, Math.max(3, Math.round(options.words)));
  const words: string[] = [];
  for (let i = 0; i < count; i += 1) {
    let word = wordlist[secureRandomInt(wordlist.length)] as string;
    if (options.capitalize) word = word.charAt(0).toUpperCase() + word.slice(1);
    words.push(word);
  }
  if (options.includeNumber) {
    const index = secureRandomInt(words.length);
    words[index] = `${words[index]}${secureRandomInt(10)}`;
  }
  return words.join(options.separator);
}

// --------------------------------------------------------------------------- //
// Strength estimation (entropy model with pattern penalties)
// --------------------------------------------------------------------------- //
export interface StrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Very weak" | "Weak" | "Fair" | "Strong" | "Excellent";
  entropy: number;
  crackTime: string;
  suggestions: string[];
}

const COMMON_PASSWORDS = new Set([
  "password",
  "password1",
  "123456",
  "12345678",
  "qwerty",
  "abc123",
  "letmein",
  "welcome",
  "admin",
  "iloveyou",
  "monkey",
  "dragon",
  "football",
  "master",
  "sunshine",
  "passw0rd",
  "trustno1",
  "qwerty123",
]);

function humaniseSeconds(seconds: number): string {
  if (!Number.isFinite(seconds)) return "centuries";
  if (seconds < 1) return "instantly";
  const minute = 60;
  const hour = minute * 60;
  const day = hour * 24;
  const year = day * 365;
  if (seconds < minute) return `${Math.round(seconds)} sec`;
  if (seconds < hour) return `${Math.round(seconds / minute)} min`;
  if (seconds < day) return `${Math.round(seconds / hour)} hours`;
  if (seconds < year) return `${Math.round(seconds / day)} days`;
  const years = seconds / year;
  if (years < 100) {
    const rounded = Math.max(1, Math.round(years));
    return `${rounded} year${rounded === 1 ? "" : "s"}`;
  }
  return "centuries";
}

export function estimateStrength(password: string): StrengthResult {
  if (!password) {
    return {
      score: 0,
      label: "Very weak",
      entropy: 0,
      crackTime: "—",
      suggestions: ["Enter a password"],
    };
  }

  let poolSize = 0;
  if (/[a-z]/.test(password)) poolSize += 26;
  if (/[A-Z]/.test(password)) poolSize += 26;
  if (/[0-9]/.test(password)) poolSize += 10;
  if (/[^A-Za-z0-9]/.test(password)) poolSize += 30;

  let entropy = password.length * Math.log2(Math.max(poolSize, 2));
  const suggestions: string[] = [];

  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    entropy = Math.min(entropy, 8);
    suggestions.push("This is one of the most common passwords");
  }
  if (/(.)\1{2,}/.test(password)) {
    entropy *= 0.85;
    suggestions.push("Avoid repeated characters");
  }
  if (/(0123|1234|2345|3456|4567|6789|abcd|qwerty|asdf)/i.test(password)) {
    entropy *= 0.7;
    suggestions.push("Avoid keyboard runs and sequences");
  }
  if (password.length < 12) suggestions.push("Use at least 12 characters");
  if (poolSize < 60) suggestions.push("Mix upper case, lower case, numbers and symbols");
  if (/(19|20)\d{2}/.test(password)) {
    entropy *= 0.85;
    suggestions.push("Avoid years and dates");
  }

  const seconds = Math.pow(2, entropy) / 1e11; // 10^11 guesses/second offline

  let score: StrengthResult["score"];
  if (entropy < 28) score = 0;
  else if (entropy < 40) score = 1;
  else if (entropy < 60) score = 2;
  else if (entropy < 80) score = 3;
  else score = 4;

  const labels: StrengthResult["label"][] = ["Very weak", "Weak", "Fair", "Strong", "Excellent"];

  return {
    score,
    label: labels[score] as StrengthResult["label"],
    entropy: Math.round(entropy),
    crackTime: humaniseSeconds(seconds),
    suggestions: suggestions.length ? suggestions : ["No obvious weaknesses detected"],
  };
}
