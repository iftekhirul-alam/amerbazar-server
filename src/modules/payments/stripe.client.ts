import crypto from "node:crypto"

import { env } from "../../config/env.js"
import { HttpError } from "../../lib/http-error.js"

const STRIPE_API_BASE = "https://api.stripe.com/v1"
const WEBHOOK_TOLERANCE_SECONDS = 300

export type StripeCheckoutPayload = {
  tranId: string
  orderId: string
  orderNumber: string
  amount: number
  currency: string
  productName: string
  productImage?: string
  customerEmail: string
  successUrl: string
  cancelUrl: string
}

export type StripeCheckoutSessionResult = {
  id: string
  status: string
  paymentStatus: string
  paymentIntentId: string
  amountTotal: number
  currency: string
  clientReferenceId: string
  url: string
  metadata: Record<string, string>
  raw: Record<string, unknown>
}

export type StripeRefundResult = {
  id: string
  status: string
  amount: number
  currency: string
  raw: Record<string, unknown>
}

export type StripeWebhookEvent = {
  id: string
  type: string
  data: {
    object: Record<string, unknown>
  }
}

export interface StripeGateway {
  isConfigured(): boolean
  createCheckoutSession(
    payload: StripeCheckoutPayload
  ): Promise<StripeCheckoutSessionResult>
  retrieveCheckoutSession(
    sessionId: string
  ): Promise<StripeCheckoutSessionResult>
  refundPaymentIntent(input: {
    paymentIntentId: string
    amount: number
    reason: string
    idempotencyKey: string
  }): Promise<StripeRefundResult>
  verifyWebhookEvent(
    rawBody: Buffer,
    signatureHeader: string
  ): StripeWebhookEvent
}

function getSecretKey(): string {
  const key = env.stripe.secretKey
  if (!key) {
    throw new HttpError(
      503,
      "Stripe secret key is not configured on the server. Set STRIPE_SECRET_KEY in amerbazar-server/.env.local."
    )
  }
  return key
}

function parseSessionResponse(
  data: Record<string, unknown>
): StripeCheckoutSessionResult {
  const paymentIntentRaw = data.payment_intent
  const paymentIntentId =
    typeof paymentIntentRaw === "string"
      ? paymentIntentRaw
      : paymentIntentRaw &&
          typeof paymentIntentRaw === "object" &&
          typeof (paymentIntentRaw as Record<string, unknown>).id === "string"
        ? String((paymentIntentRaw as Record<string, unknown>).id)
        : ""

  const metadataRaw = data.metadata
  const metadata: Record<string, string> = {}
  if (metadataRaw && typeof metadataRaw === "object") {
    for (const [k, v] of Object.entries(
      metadataRaw as Record<string, unknown>
    )) {
      if (typeof v === "string") metadata[k] = v
    }
  }

  return {
    id: String(data.id ?? ""),
    status: String(data.status ?? ""),
    paymentStatus: String(data.payment_status ?? ""),
    paymentIntentId,
    amountTotal: Number(data.amount_total ?? NaN),
    currency: String(data.currency ?? "").toLowerCase(),
    clientReferenceId: String(data.client_reference_id ?? ""),
    url: typeof data.url === "string" ? data.url : "",
    metadata,
    raw: data,
  }
}

async function stripeRequest(
  path: string,
  init: {
    method: "GET" | "POST"
    form?: URLSearchParams
    idempotencyKey?: string
  }
): Promise<Record<string, unknown>> {
  const secretKey = getSecretKey()
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey}`,
  }
  if (init.form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded"
  }
  if (init.idempotencyKey) {
    headers["Idempotency-Key"] = init.idempotencyKey
  }

  const res = await fetch(`${STRIPE_API_BASE}${path}`, {
    method: init.method,
    headers,
    body: init.form?.toString(),
  })

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>

  if (!res.ok) {
    const errObj =
      data.error && typeof data.error === "object"
        ? (data.error as Record<string, unknown>)
        : null
    const message =
      errObj && typeof errObj.message === "string"
        ? errObj.message
        : "Stripe API request failed"
    throw new HttpError(res.status >= 400 && res.status < 500 ? 400 : 502, message)
  }

  return data
}

/**
 * Verifies a Stripe webhook signature header (`t=...,v1=...`) using HMAC-SHA256
 * and constant-time comparison against the raw request body.
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string,
  webhookSecret: string
): StripeWebhookEvent {
  if (!signatureHeader) {
    throw new HttpError(400, "Missing stripe-signature header")
  }

  let timestamp = ""
  const signatures: string[] = []
  for (const part of signatureHeader.split(",")) {
    const idx = part.indexOf("=")
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    if (key === "t") timestamp = val
    if (key === "v1" && val) signatures.push(val)
  }

  const tsNum = Number(timestamp)
  if (!timestamp || !Number.isFinite(tsNum) || signatures.length === 0) {
    throw new HttpError(400, "Invalid stripe-signature header format")
  }

  const nowSeconds = Math.floor(Date.now() / 1000)
  if (Math.abs(nowSeconds - tsNum) > WEBHOOK_TOLERANCE_SECONDS) {
    throw new HttpError(400, "Stripe webhook timestamp outside tolerance")
  }

  const signedPayload = `${timestamp}.${rawBody.toString("utf8")}`
  const expectedHex = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex")
  const expectedBuf = Buffer.from(expectedHex, "hex")

  const matched = signatures.some((sig) => {
    try {
      const candidate = Buffer.from(sig, "hex")
      return (
        candidate.length === expectedBuf.length &&
        crypto.timingSafeEqual(candidate, expectedBuf)
      )
    } catch {
      return false
    }
  })

  if (!matched) {
    throw new HttpError(400, "Stripe webhook signature verification failed")
  }

  const event = JSON.parse(rawBody.toString("utf8")) as StripeWebhookEvent
  if (!event || typeof event.type !== "string" || !event.data?.object) {
    throw new HttpError(400, "Malformed Stripe webhook event payload")
  }
  return event
}

/**
 * Dependency-free Stripe v1 REST client using built-in `fetch` and `node:crypto`.
 * Keeps `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` strictly on the backend.
 */
export const stripeClient: StripeGateway = {
  isConfigured() {
    return Boolean(env.stripe.secretKey)
  },

  async createCheckoutSession(payload) {
    const unitAmount = Math.round(payload.amount * 100)
    if (!Number.isFinite(unitAmount) || unitAmount <= 0) {
      throw new HttpError(400, "Order amount must be greater than zero")
    }

    const form = new URLSearchParams({
      mode: "payment",
      client_reference_id: payload.tranId,
      customer_email: payload.customerEmail,
      success_url: payload.successUrl,
      cancel_url: payload.cancelUrl,
      "line_items[0][price_data][currency]": payload.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": String(unitAmount),
      "line_items[0][price_data][product_data][name]":
        payload.productName.slice(0, 120),
      "line_items[0][quantity]": "1",
      "metadata[orderId]": payload.orderId,
      "metadata[orderNumber]": payload.orderNumber,
      "metadata[tranId]": payload.tranId,
      "payment_intent_data[metadata][orderId]": payload.orderId,
      "payment_intent_data[metadata][tranId]": payload.tranId,
    })

    if (
      payload.productImage &&
      /^https:\/\//i.test(payload.productImage)
    ) {
      form.set(
        "line_items[0][price_data][product_data][images][0]",
        payload.productImage
      )
    }

    const data = await stripeRequest("/checkout/sessions", {
      method: "POST",
      form,
      idempotencyKey: payload.tranId,
    })

    const session = parseSessionResponse(data)
    if (!session.id || !session.url) {
      throw new HttpError(502, "Stripe did not return a Checkout URL")
    }
    return session
  },

  async retrieveCheckoutSession(sessionId) {
    const safeId = encodeURIComponent(sessionId.trim())
    const data = await stripeRequest(
      `/checkout/sessions/${safeId}?expand[]=payment_intent`,
      { method: "GET" }
    )
    return parseSessionResponse(data)
  },

  async refundPaymentIntent({ paymentIntentId, amount, reason, idempotencyKey }) {
    const amountMinor = Math.round(amount * 100)
    const form = new URLSearchParams({
      payment_intent: paymentIntentId,
      amount: String(amountMinor),
      reason: "requested_by_customer",
      "metadata[note]": reason.slice(0, 400),
    })

    const data = await stripeRequest("/refunds", {
      method: "POST",
      form,
      idempotencyKey,
    })

    const id = String(data.id ?? "")
    const status = String(data.status ?? "")
    if (!id || (status !== "succeeded" && status !== "pending")) {
      throw new HttpError(502, "Stripe refund request did not succeed")
    }

    return {
      id,
      status,
      amount: Number(data.amount ?? amountMinor),
      currency: String(data.currency ?? "").toLowerCase(),
      raw: data,
    }
  },

  verifyWebhookEvent(rawBody, signatureHeader) {
    const secret = env.stripe.webhookSecret
    if (!secret) {
      throw new HttpError(
        503,
        "Stripe webhook secret is not configured on the server. Set STRIPE_WEBHOOK_SECRET in amerbazar-server/.env.local."
      )
    }
    return verifyStripeWebhookSignature(rawBody, signatureHeader, secret)
  },
}
