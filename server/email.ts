import { Resend } from "resend";

import { config } from "./config.js";
import { AppError } from "./security.js";

type MailKind = "verification" | "password-reset" | "invitation";

function message(kind: MailKind, options: { name?: string; workspaceName?: string; role?: string; link: string }) {
  if (kind === "verification") {
    return {
      subject: "Verify your AutoQA email address",
      html: `<p>Welcome${options.name ? `, ${escapeHtml(options.name)}` : ""}.</p><p>Verify your AutoQA email address to secure your workspace.</p><p><a href="${options.link}">Verify email address</a></p><p>This link expires in 24 hours.</p>`,
    };
  }
  if (kind === "password-reset") {
    return {
      subject: "Reset your AutoQA password",
      html: `<p>We received a request to reset your AutoQA password.</p><p><a href="${options.link}">Reset password</a></p><p>This link expires in one hour. If you did not request it, you can ignore this message.</p>`,
    };
  }
  return {
    subject: `You are invited to ${options.workspaceName} on AutoQA`,
    html: `<p>You have been invited to join <strong>${escapeHtml(options.workspaceName ?? "an AutoQA workspace")}</strong> as <strong>${escapeHtml(options.role ?? "MEMBER")}</strong>.</p><p>AutoQA helps teams create, run, and explain browser and API tests.</p><p><a href="${options.link}">Review invitation</a></p><p>This invitation expires in 7 days.</p>`,
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character] ?? character);
}

export async function sendEmail(kind: MailKind, to: string, options: { name?: string; workspaceName?: string; role?: string; link: string }): Promise<{ delivery: "sent" | "development-log" }> {
  const content = message(kind, options);
  if (!config.RESEND_API_KEY) {
    if (config.isProduction) throw new AppError(503, "EMAIL_NOT_CONFIGURED", "Email delivery is not configured.");
    console.info(JSON.stringify({ event: "development_email", kind, to, subject: content.subject, link: options.link }));
    return { delivery: "development-log" };
  }

  const resend = new Resend(config.RESEND_API_KEY);
  const result = await resend.emails.send({ from: config.RESEND_FROM_EMAIL, to, subject: content.subject, html: content.html });
  if (result.error) throw new AppError(502, "EMAIL_DELIVERY_FAILED", "Email delivery failed. Please try again.");
  return { delivery: "sent" };
}
