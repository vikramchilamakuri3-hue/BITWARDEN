import { beforeAll, describe, expect, it } from "vitest";

import {
  accountPasswordSchema,
  createAccountRequestSchema,
  emailSchema,
  folderNameSchema,
  itemPayloadSchema,
  otpSchema,
  signupSchema,
} from "@/lib/validation/schemas";

describe("email validation", () => {
  it("normalises to lowercase and trims", () => {
    expect(emailSchema.parse("  User@Example.COM ")).toBe("user@example.com");
  });

  it("rejects malformed addresses", () => {
    for (const value of ["", "user", "user@", "@example.com", "user@example"]) {
      expect(emailSchema.safeParse(value).success).toBe(false);
    }
  });

  it("accepts the signup payload shape", () => {
    expect(signupSchema.safeParse({ email: "a@b.co" }).success).toBe(true);
  });
});

describe("password policy", () => {
  it("requires 12 characters, mixed case, a number and a symbol", () => {
    expect(accountPasswordSchema.safeParse("short1!A").success).toBe(false);
    expect(accountPasswordSchema.safeParse("alllowercase123!").success).toBe(false);
    expect(accountPasswordSchema.safeParse("ALLUPPERCASE123!").success).toBe(false);
    expect(accountPasswordSchema.safeParse("NoNumbersHere!!").success).toBe(false);
    expect(accountPasswordSchema.safeParse("NoSymbols12345").success).toBe(false);
    expect(accountPasswordSchema.safeParse("Correct-Horse-9!").success).toBe(true);
  });
});

describe("otp validation", () => {
  it("accepts exactly six digits", () => {
    expect(otpSchema.safeParse("123456").success).toBe(true);
    expect(otpSchema.safeParse("12345").success).toBe(false);
    expect(otpSchema.safeParse("1234567").success).toBe(false);
    expect(otpSchema.safeParse("12a456").success).toBe(false);
  });
});

describe("account creation request", () => {
  it("rejects mismatched passwords", () => {
    const result = createAccountRequestSchema.safeParse({
      email: "user@example.com",
      password: "Correct-Horse-9!",
      confirmPassword: "Correct-Horse-8!",
      verificationToken: "x".repeat(40),
    });
    expect(result.success).toBe(false);
  });

  it("accepts a valid request", () => {
    const result = createAccountRequestSchema.safeParse({
      email: "user@example.com",
      password: "Correct-Horse-9!",
      confirmPassword: "Correct-Horse-9!",
      verificationToken: "x".repeat(40),
    });
    expect(result.success).toBe(true);
  });
});

describe("vault item payload", () => {
  it("requires a name and fills defaults", () => {
    const parsed = itemPayloadSchema.parse({ name: "GitHub" });
    expect(parsed.name).toBe("GitHub");
    expect(parsed.username).toBe("");
    expect(parsed.customFields).toEqual([]);
  });

  it("rejects an empty name", () => {
    expect(itemPayloadSchema.safeParse({ name: "   " }).success).toBe(false);
  });

  it("limits custom fields to 20", () => {
    const customFields = Array.from({ length: 21 }, (_, index) => ({
      id: String(index),
      label: "label",
      value: "value",
      secret: false,
    }));
    expect(itemPayloadSchema.safeParse({ name: "x", customFields }).success).toBe(false);
  });
});

describe("folder names", () => {
  it("requires 1–100 characters", () => {
    expect(folderNameSchema.safeParse("Work").success).toBe(true);
    expect(folderNameSchema.safeParse("").success).toBe(false);
    expect(folderNameSchema.safeParse("a".repeat(101)).success).toBe(false);
  });
});

describe("otp hashing and verification tokens", () => {
  let otp: typeof import("@/lib/server/otp");

  beforeAll(async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key-value-0123456789";
    process.env.BREVO_API_KEY = "test-brevo-key";
    process.env.BREVO_SENDER_EMAIL = "security@example.com";
    process.env.BREVO_SENDER_NAME = "Aegis Vault";
    process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-placeholder-000000000000";
    otp = await import("@/lib/server/otp");
  });

  it("generates six digit codes", () => {
    for (let index = 0; index < 20; index += 1) {
      expect(otp.generateOtp()).toMatch(/^[0-9]{6}$/);
    }
  });

  it("stores only a hash and verifies it", () => {
    const id = "challenge-1";
    const code = "123456";
    const hash = otp.hashOtp(id, code);

    expect(hash).toHaveLength(64);
    expect(hash).not.toContain(code);
    expect(otp.verifyOtpHash(id, code, hash)).toBe(true);
    expect(otp.verifyOtpHash(id, "654321", hash)).toBe(false);
    expect(otp.verifyOtpHash("challenge-2", code, hash)).toBe(false);
  });

  it("signs and reads verification tokens", () => {
    const token = otp.issueVerificationToken("user@example.com");
    const payload = otp.readVerificationToken(token);
    expect(payload?.email).toBe("user@example.com");
  });

  it("rejects tampered or foreign-signed tokens", () => {
    const token = otp.issueVerificationToken("user@example.com");
    const [body] = token.split(".");
    const forgedBody = Buffer.from(
      JSON.stringify({ email: "attacker@example.com", exp: Date.now() + 60_000 }),
    ).toString("base64url");

    expect(otp.readVerificationToken(`${forgedBody}.${token.split(".")[1]}`)).toBeNull();
    expect(otp.readVerificationToken(`${body}.deadbeef`)).toBeNull();
    expect(otp.readVerificationToken("not-a-token")).toBeNull();
  });
});
