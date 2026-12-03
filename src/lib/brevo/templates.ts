import "server-only";

import { appUrl } from "@/lib/env";
import { formatDateTime } from "@/lib/utils";

/**
 * Transactional email templates.
 *
 * Everything is inline-styled and table-based so it renders in Gmail, Outlook
 * and Apple Mail without an external stylesheet. Colours mirror the app's
 * navy/blue design system.
 */

const COLORS = {
  navy: "#0f1b3d",
  blue: "#2b4488",
  ink: "#0b1b33",
  muted: "#5b6b85",
  line: "#dbe3ef",
  bg: "#f4f7fc",
  panel: "#ffffff",
  danger: "#c12d3c",
  warn: "#be760a",
};

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

function layout(options: {
  preheader: string;
  heading: string;
  body: string;
  footerNote?: string;
}): string {
  const appName = "Aegis Vault";
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(options.heading)}</title>
  </head>
  <body style="margin:0;padding:0;background:${COLORS.bg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(options.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.bg};padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${COLORS.panel};border:1px solid ${COLORS.line};border-radius:14px;overflow:hidden;">
            <tr>
              <td style="background:${COLORS.navy};padding:22px 28px;">
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="width:32px;height:32px;background:rgba(255,255,255,0.12);border-radius:9px;text-align:center;vertical-align:middle;color:#ffffff;font-size:16px;font-weight:700;">A</td>
                    <td style="padding-left:10px;color:#ffffff;font-size:15px;font-weight:600;letter-spacing:0.2px;">${appName}</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;color:${COLORS.ink};font-weight:600;">${escapeHtml(options.heading)}</h1>
                ${options.body}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px 26px;border-top:1px solid ${COLORS.line};">
                <p style="margin:0;font-size:12px;line-height:1.6;color:${COLORS.muted};">
                  ${options.footerNote ?? `This is an automated security message from ${appName}.`}
                </p>
                <p style="margin:8px 0 0;font-size:12px;color:${COLORS.muted};">
                  <a href="${appUrl()}" style="color:${COLORS.blue};text-decoration:none;">${appUrl()}</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:${COLORS.ink};">${text}</p>`;
}

function muted(text: string): string {
  return `<p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:${COLORS.muted};">${text}</p>`;
}

function callout(text: string, tone: "info" | "warn" | "danger" = "info"): string {
  const colour =
    tone === "danger" ? COLORS.danger : tone === "warn" ? COLORS.warn : COLORS.blue;
  return `<div style="margin:0 0 16px;padding:12px 14px;background:${COLORS.bg};border-left:3px solid ${colour};border-radius:6px;">
    <p style="margin:0;font-size:13px;line-height:1.6;color:${COLORS.ink};">${text}</p>
  </div>`;
}

function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;">
    <tr>
      <td style="background:${COLORS.blue};border-radius:8px;">
        <a href="${href}" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(label)}</a>
      </td>
    </tr>
  </table>`;
}

function detailsTable(rows: Array<[string, string]>): string {
  const body = rows
    .map(
      ([label, value]) => `<tr>
        <td style="padding:8px 0;font-size:13px;color:${COLORS.muted};width:40%;vertical-align:top;">${escapeHtml(label)}</td>
        <td style="padding:8px 0;font-size:13px;color:${COLORS.ink};vertical-align:top;">${escapeHtml(value)}</td>
      </tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-top:1px solid ${COLORS.line};border-bottom:1px solid ${COLORS.line};">${body}</table>`;
}

// --------------------------------------------------------------------------- //
// Templates
// --------------------------------------------------------------------------- //
export function verificationCodeEmail(input: {
  code: string;
  expiresInMinutes: number;
}): RenderedEmail {
  const digits = input.code
    .split("")
    .map(
      (digit) =>
        `<span style="display:inline-block;width:38px;height:46px;line-height:46px;margin-right:6px;text-align:center;background:${COLORS.bg};border:1px solid ${COLORS.line};border-radius:8px;font-family:ui-monospace,Menlo,monospace;font-size:22px;font-weight:600;color:${COLORS.ink};">${digit}</span>`,
    )
    .join("");

  return {
    subject: `Your Aegis Vault verification code: ${input.code}`,
    html: layout({
      preheader: `Your verification code expires in ${input.expiresInMinutes} minutes.`,
      heading: "Verify your email address",
      body: [
        paragraph("Enter this code to finish creating your Aegis Vault account:"),
        `<div style="margin:0 0 18px;">${digits}</div>`,
        muted(
          `This code expires in ${input.expiresInMinutes} minutes and can be used once. If you did not request it, ignore this email — nobody can access an account that was never verified.`,
        ),
        callout(
          "Aegis Vault staff will never ask you for this code, your password, or your master password.",
          "warn",
        ),
      ].join(""),
    }),
    text: [
      "Verify your email address",
      "",
      `Your Aegis Vault verification code is ${input.code}`,
      `It expires in ${input.expiresInMinutes} minutes and can be used once.`,
      "",
      "If you did not request this code, ignore this email.",
      `Aegis Vault staff will never ask you for this code.`,
      appUrl(),
    ].join("\n"),
  };
}

export function welcomeEmail(input: { email: string }): RenderedEmail {
  return {
    subject: "Your Aegis Vault account is ready",
    html: layout({
      preheader: "Account created. Next: set your master password.",
      heading: "Welcome to Aegis Vault",
      body: [
        paragraph(`Your account <strong>${escapeHtml(input.email)}</strong> has been created.`),
        paragraph(
          "Sign in, then set a <strong>master password</strong>. It is the only key to your vault: it is never sent to our servers and cannot be reset by us. If you lose it, your vault cannot be decrypted.",
        ),
        button(appUrl("/login"), "Sign in to your vault"),
        callout(
          "Store your master password in a safe place. We cannot recover it for you.",
          "warn",
        ),
        muted("You are receiving this because an account was created with this address."),
      ].join(""),
    }),
    text: [
      "Welcome to Aegis Vault",
      "",
      `Your account ${input.email} has been created.`,
      "Sign in and set your master password — it never leaves your browser and cannot be reset.",
      "",
      appUrl("/login"),
    ].join("\n"),
  };
}

export function loginNotificationEmail(input: {
  email: string;
  when: Date;
  device: string;
  ip: string;
}): RenderedEmail {
  return {
    subject: "New sign-in to your Aegis Vault account",
    html: layout({
      preheader: "A new sign-in to your account was recorded.",
      heading: "New sign-in to your account",
      body: [
        paragraph("Your Aegis Vault account was just signed in to."),
        detailsTable([
          ["Account", input.email],
          ["Date and time", formatDateTime(input.when)],
          ["Device", input.device],
          ["IP address", input.ip],
        ]),
        callout(
          "If this was not you, change your account password immediately and review your active sessions in Settings → Security.",
          "danger",
        ),
        muted("No passwords or session tokens are ever included in this email."),
      ].join(""),
    }),
    text: [
      "New sign-in to your Aegis Vault account",
      "",
      `Account: ${input.email}`,
      `When: ${formatDateTime(input.when)}`,
      `Device: ${input.device}`,
      `IP: ${input.ip}`,
      "",
      "If this was not you, change your password and review active sessions immediately.",
    ].join("\n"),
  };
}

export function passwordChangedEmail(input: { email: string; when: Date }): RenderedEmail {
  return {
    subject: "Your Aegis Vault password was changed",
    html: layout({
      preheader: "Your account password was changed.",
      heading: "Your password was changed",
      body: [
        paragraph("The password for your Aegis Vault account was changed."),
        detailsTable([
          ["Account", input.email],
          ["Date and time", formatDateTime(input.when)],
        ]),
        callout(
          "If you did not make this change, reset your password immediately and contact support.",
          "danger",
        ),
        muted("Your master password was not affected unless you changed it yourself."),
      ].join(""),
    }),
    text: [
      "Your Aegis Vault password was changed",
      "",
      `Account: ${input.email}`,
      `When: ${formatDateTime(input.when)}`,
      "",
      "If you did not make this change, reset your password immediately.",
    ].join("\n"),
  };
}

export function passwordResetEmail(input: { email: string; resetUrl: string }): RenderedEmail {
  return {
    subject: "Reset your Aegis Vault password",
    html: layout({
      preheader: "Use this link within 60 minutes to reset your password.",
      heading: "Reset your password",
      body: [
        paragraph("We received a request to reset the password for your Aegis Vault account."),
        button(input.resetUrl, "Reset password"),
        muted("This link expires in 60 minutes and can be used once."),
        callout(
          "If you did not request a reset, you can ignore this email — your password will not change. Your master password is never reset by email.",
          "warn",
        ),
      ].join(""),
    }),
    text: [
      "Reset your Aegis Vault password",
      "",
      `Open this link within 60 minutes: ${input.resetUrl}`,
      "",
      "If you did not request this, ignore this email.",
    ].join("\n"),
  };
}

export function securityAlertEmail(input: {
  email: string;
  title: string;
  detail: string;
  when: Date;
}): RenderedEmail {
  return {
    subject: `Security alert: ${input.title}`,
    html: layout({
      preheader: input.title,
      heading: input.title,
      body: [
        paragraph(escapeHtml(input.detail)),
        detailsTable([
          ["Account", input.email],
          ["Date and time", formatDateTime(input.when)],
        ]),
        muted("Review your security settings if you do not recognise this activity."),
      ].join(""),
    }),
    text: [
      `Security alert: ${input.title}`,
      "",
      input.detail,
      `Account: ${input.email}`,
      `When: ${formatDateTime(input.when)}`,
    ].join("\n"),
  };
}

export function accountDeletionEmail(input: { email: string; when: Date }): RenderedEmail {
  return {
    subject: "Your Aegis Vault account deletion request",
    html: layout({
      preheader: "Your account is scheduled for deletion.",
      heading: "Account deletion requested",
      body: [
        paragraph("A request to delete your Aegis Vault account was received."),
        detailsTable([
          ["Account", input.email],
          ["Date and time", formatDateTime(input.when)],
        ]),
        paragraph(
          "All vault items, folders and preferences will be permanently removed. Encrypted data cannot be recovered once deleted.",
        ),
        callout("If you did not request this, change your password immediately.", "danger"),
      ].join(""),
    }),
    text: [
      "Account deletion requested",
      "",
      `Account: ${input.email}`,
      `When: ${formatDateTime(input.when)}`,
      "",
      "All vault data will be permanently removed.",
    ].join("\n"),
  };
}
