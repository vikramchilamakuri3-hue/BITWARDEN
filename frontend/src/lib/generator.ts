/** Cryptographically secure password + passphrase generation and strength scoring. */

export interface PasswordOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
}

export interface PassphraseOptions {
  words: number;
  separator: string;
  capitalise: boolean;
  includeNumber: boolean;
}

const SETS = {
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  numbers: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/",
};

const AMBIGUOUS = new Set(["l", "I", "1", "O", "0", "o", "|", "`", "'", '"']);

export const DEFAULT_PASSWORD_OPTIONS: PasswordOptions = {
  length: 20,
  uppercase: true,
  lowercase: true,
  numbers: true,
  symbols: true,
  excludeAmbiguous: false,
};

export const DEFAULT_PASSPHRASE_OPTIONS: PassphraseOptions = {
  words: 4,
  separator: "-",
  capitalise: true,
  includeNumber: true,
};

/** Unbiased integer in [0, max) using rejection sampling over crypto.getRandomValues. */
function secureRandomInt(max: number): number {
  if (max <= 0) return 0;
  const limit = Math.floor(0xffffffff / max) * max;
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    globalThis.crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % max;
}

function pick(source: string): string {
  return source.charAt(secureRandomInt(source.length));
}

export function characterPool(options: PasswordOptions): string {
  let pool = "";
  if (options.lowercase) pool += SETS.lowercase;
  if (options.uppercase) pool += SETS.uppercase;
  if (options.numbers) pool += SETS.numbers;
  if (options.symbols) pool += SETS.symbols;
  if (options.excludeAmbiguous) {
    pool = Array.from(pool)
      .filter((ch) => !AMBIGUOUS.has(ch))
      .join("");
  }
  return pool;
}

export function generatePassword(options: PasswordOptions): string {
  const length = Math.min(128, Math.max(5, Math.round(options.length)));
  let pool = characterPool(options);
  if (!pool) pool = SETS.lowercase;

  const required: string[] = [];
  if (options.uppercase) required.push(pick(filterAmbiguous(SETS.uppercase, options)));
  if (options.lowercase) required.push(pick(filterAmbiguous(SETS.lowercase, options)));
  if (options.numbers) required.push(pick(filterAmbiguous(SETS.numbers, options)));
  if (options.symbols) required.push(pick(filterAmbiguous(SETS.symbols, options)));

  const chars: string[] = required.slice(0, length);
  while (chars.length < length) chars.push(pick(pool));

  // Fisher–Yates with a CSPRNG so the guaranteed characters are not at the front.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = secureRandomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function filterAmbiguous(source: string, options: PasswordOptions): string {
  if (!options.excludeAmbiguous) return source;
  const filtered = Array.from(source)
    .filter((ch) => !AMBIGUOUS.has(ch))
    .join("");
  return filtered || source;
}

export function generatePassphrase(
  options: PassphraseOptions,
  wordlist: readonly string[],
): string {
  const count = Math.min(12, Math.max(3, Math.round(options.words)));
  const words: string[] = [];
  for (let i = 0; i < count; i += 1) {
    let word = wordlist[secureRandomInt(wordlist.length)];
    if (options.capitalise) word = word.charAt(0).toUpperCase() + word.slice(1);
    words.push(word);
  }
  if (options.includeNumber) {
    const index = secureRandomInt(words.length);
    words[index] = `${words[index]}${secureRandomInt(10)}`;
  }
  return words.join(options.separator);
}

// --------------------------------------------------------------------------- //
// Strength estimation
// --------------------------------------------------------------------------- //
export type StrengthLabel = "Very weak" | "Weak" | "Fair" | "Strong" | "Excellent";

export interface StrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: StrengthLabel;
  entropy: number;
  crackTime: string;
  suggestions: string[];
  colour: string;
}

const COMMON = new Set([
  "password",
  "123456",
  "12345678",
  "qwerty",
  "abc123",
  "letmein",
  "monkey",
  "dragon",
  "iloveyou",
  "admin",
  "welcome",
  "login",
  "passw0rd",
  "football",
  "master",
  "sunshine",
  "princess",
  "trustno1",
  "superman",
  "qwerty123",
  "password1",
  "1q2w3e4r",
  "zaq12wsx",
  "india123",
  "god",
]);

export function estimateStrength(password: string): StrengthResult {
  const suggestions: string[] = [];
  if (!password) {
    return {
      score: 0,
      label: "Very weak",
      entropy: 0,
      crackTime: "—",
      suggestions: ["Enter a password"],
      colour: "rgb(var(--c-danger))",
    };
  }

  let poolSize = 0;
  if (/[a-z]/.test(password)) poolSize += 26;
  if (/[A-Z]/.test(password)) poolSize += 26;
  if (/[0-9]/.test(password)) poolSize += 10;
  if (/[^A-Za-z0-9]/.test(password)) poolSize += 30;

  let entropy = password.length * Math.log2(Math.max(poolSize, 1));

  // Penalties for patterns that shrink real-world search space.
  if (/^(.)\1+$/.test(password)) entropy = Math.min(entropy, 10);
  if (/^[0-9]+$/.test(password)) entropy *= 0.6;
  if (/(.)\1{2,}/.test(password)) {
    entropy *= 0.85;
    suggestions.push("Avoid repeated characters");
  }
  if (/(0123|1234|2345|3456|4567|5678|6789|abcd|qwer|asdf)/i.test(password)) {
    entropy *= 0.7;
    suggestions.push("Avoid keyboard runs and sequences");
  }
  if (COMMON.has(password.toLowerCase())) {
    entropy = Math.min(entropy, 8);
    suggestions.push("This is one of the most common passwords");
  }
  if (password.length < 12) suggestions.push("Use at least 12 characters");
  if (poolSize < 60) suggestions.push("Mix upper case, lower case, numbers and symbols");
  if (/(19|20)\d{2}/.test(password)) {
    entropy *= 0.85;
    suggestions.push("Avoid years and dates");
  }

  // 10^11 guesses/second offline attack model.
  const guesses = Math.pow(2, entropy);
  const seconds = guesses / 1e11;

  let score: StrengthResult["score"];
  if (entropy < 28) score = 0;
  else if (entropy < 40) score = 1;
  else if (entropy < 60) score = 2;
  else if (entropy < 80) score = 3;
  else score = 4;

  const labels: StrengthLabel[] = ["Very weak", "Weak", "Fair", "Strong", "Excellent"];
  const colours = [
    "rgb(var(--c-danger))",
    "rgb(var(--c-danger))",
    "rgb(var(--c-warn))",
    "rgb(var(--c-ok))",
    "rgb(var(--c-ok))",
  ];

  return {
    score,
    label: labels[score],
    entropy: Math.round(entropy),
    crackTime: humaniseSeconds(seconds),
    suggestions: suggestions.length ? suggestions : ["No obvious weaknesses detected"],
    colour: colours[score],
  };
}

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
  if (seconds < year) {
    const days = Math.round(seconds / day);
    return `${days} day${days === 1 ? "" : "s"}`;
  }

  const years = seconds / year;
  if (years < 100) {
    const rounded = Math.max(1, Math.round(years));
    return `${rounded} year${rounded === 1 ? "" : "s"}`;
  }
  return "centuries";
}
