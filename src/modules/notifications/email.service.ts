import { env } from "../../config/env.js"

export type EmailPayload = {
  to: string
  subject: string
  title: string
  message: string
  ctaLabel?: string
  ctaUrl?: string
}

export type EmailDeliveryStatus = "sent" | "skipped" | "failed"

export interface EmailSender {
  isConfigured(): boolean
  send(payload: EmailPayload): Promise<{
    status: EmailDeliveryStatus
    id?: string
    error?: string
  }>
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function renderEmailHtml(payload: EmailPayload): string {
  const safeTitle = escapeHtml(payload.title)
  const safeMessage = escapeHtml(payload.message).replace(/\n/g, "<br/>")
  const ctaBlock =
    payload.ctaLabel && payload.ctaUrl
      ? `<p style="margin:24px 0 0;"><a href="${escapeHtml(payload.ctaUrl)}" style="display:inline-block;background:#065F46;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:999px;">${escapeHtml(payload.ctaLabel)}</a></p>`
      : ""

  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F9FAFB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#4B5563;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background:#065F46;padding:20px 28px;">
        <span style="color:#FFFFFF;font-size:18px;font-weight:700;letter-spacing:-0.01em;">AmerBazar</span>
        <span style="color:#D1FAE5;font-size:12px;margin-left:8px;">আমার বাজার</span>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h1 style="margin:0 0 12px;color:#111827;font-size:20px;line-height:1.3;">${safeTitle}</h1>
        <p style="margin:0;font-size:15px;line-height:1.6;color:#4B5563;">${safeMessage}</p>
        ${ctaBlock}
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;border-top:1px solid #F3F4F6;background:#F9FAFB;font-size:12px;color:#6B7280;">
        You received this transactional update from AmerBazar. Never share card details or OTPs outside Stripe Checkout.
      </td>
    </tr>
  </table>
</body>
</html>`
}

/**
 * Dependency-free transactional email client backed by Resend's REST API.
 * Gracefully reports `skipped` when `RESEND_API_KEY` is not configured.
 */
export const resendEmailSender: EmailSender = {
  isConfigured() {
    return Boolean(env.email.resendApiKey)
  },

  async send(payload) {
    const apiKey = env.email.resendApiKey
    if (!apiKey) {
      return {
        status: "skipped",
        error: "RESEND_API_KEY is not configured",
      }
    }

    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: env.email.from,
          to: [payload.to],
          subject: payload.subject,
          html: renderEmailHtml(payload),
          text: `${payload.title}\n\n${payload.message}${payload.ctaUrl ? `\n\n${payload.ctaUrl}` : ""}`,
        }),
      })

      const data = (await res.json().catch(() => ({}))) as {
        id?: string
        message?: string
      }

      if (!res.ok) {
        return {
          status: "failed",
          error: data.message ?? `Email provider returned HTTP ${res.status}`,
        }
      }

      return { status: "sent", id: data.id }
    } catch (error) {
      return {
        status: "failed",
        error: error instanceof Error ? error.message : "Email dispatch failed",
      }
    }
  },
}

let activeEmailSender: EmailSender = resendEmailSender

export function setEmailSenderForTests(sender: EmailSender) {
  activeEmailSender = sender
}

export function resetEmailSender() {
  activeEmailSender = resendEmailSender
}

export async function sendTransactionalEmail(payload: EmailPayload) {
  return activeEmailSender.send(payload)
}
