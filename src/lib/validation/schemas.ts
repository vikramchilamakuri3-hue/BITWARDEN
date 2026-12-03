import { z } from "zod";

/** Shared validation used by forms (client) and route handlers (server). */

export const emailSchema = z
  .string()
  .trim()
  .min(5, "Enter your email address")
  .max(254, "Email address is too long")
  .email("Enter a valid email address")
  .transform((value) => value.toLowerCase());

export const PASSWORD_MIN_LENGTH = 12;

export const accountPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(128, "Password is too long")
  .refine((value) => /[a-z]/.test(value), "Include a lowercase letter")
  .refine((value) => /[A-Z]/.test(value), "Include an uppercase letter")
  .refine((value) => /[0-9]/.test(value), "Include a number")
  .refine((value) => /[^A-Za-z0-9]/.test(value), "Include a symbol");

export const otpSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{6}$/, "Enter the 6-digit code");

export const signupSchema = z.object({ email: emailSchema });

export const verifyOtpSchema = z.object({
  email: emailSchema,
  code: otpSchema,
});

export const createPasswordSchema = z
  .object({
    email: emailSchema,
    code: otpSchema,
    password: accountPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password"),
  remember: z.boolean().optional(),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({
    password: accountPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const masterPasswordSchema = z
  .string()
  .min(12, "Use at least 12 characters")
  .max(128, "Master password is too long");

export const itemTypeSchema = z.enum(["login", "note", "card", "identity"]);

const customFieldSchema = z.object({
  id: z.string(),
  label: z.string().max(100),
  value: z.string().max(2000),
  secret: z.boolean(),
});

export const itemPayloadSchema = z.object({
  name: z.string().trim().min(1, "Give the item a name").max(200),
  notes: z.string().max(10_000).default(""),
  url: z.string().max(2048).default(""),
  username: z.string().max(320).default(""),
  password: z.string().max(1024).default(""),
  cardholder: z.string().max(200).default(""),
  cardNumber: z.string().max(32).default(""),
  cardExpMonth: z.string().max(2).default(""),
  cardExpYear: z.string().max(4).default(""),
  cardCode: z.string().max(4).default(""),
  fullName: z.string().max(200).default(""),
  identityEmail: z.string().max(320).default(""),
  phone: z.string().max(40).default(""),
  address: z.string().max(500).default(""),
  dateOfBirth: z.string().max(20).default(""),
  company: z.string().max(200).default(""),
  customFields: z.array(customFieldSchema).max(20).default([]),
});

export type ItemPayloadInput = z.infer<typeof itemPayloadSchema>;

export const folderNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a folder name")
  .max(100, "Folder name is too long");

export const themeSchema = z.enum(["light", "dark", "system"]);

export const createAccountRequestSchema = z
  .object({
    email: emailSchema,
    password: accountPasswordSchema,
    confirmPassword: z.string(),
    verificationToken: z.string().min(20, "Verify your email first"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type CreateAccountRequest = z.infer<typeof createAccountRequestSchema>;
