import crypto from "node:crypto"

import { env } from "../../config/env.js"
import { HttpError } from "../../lib/http-error.js"
import { toObjectId } from "../../lib/object-id.js"
import type { AuthContextUser } from "../../types/express.js"
import { buildPaginationMeta } from "../../utils/pagination.js"
import { buildPaymentReceiptPdf } from "../../utils/pdf-receipt.js"
import { listingRepository } from "../listings/listing.repository.js"
import { notifyUser } from "../notifications/notification.service.js"
import { orderRepository } from "../orders/order.repository.js"
import { userRepository } from "../users/user.repository.js"
import { type IPayment, PaymentModel } from "./payment.model.js"
import { paymentRepository } from "./payment.repository.js"
import type {
  InitiatePaymentBodyInput,
  ListPaymentsQueryInput,
  RefundPaymentBodyInput,
  UpdatePaymentStatusInput,
} from "./payment.schema.js"
import {
  stripeClient,
  type StripeCheckoutSessionResult,
  type StripeGateway,
} from "./stripe.client.js"

let activeGateway: StripeGateway = stripeClient

/** Allows automated integration tests to swap in a controlled Stripe stub. */
export function setStripeGatewayForTests(gateway: StripeGateway) {
  activeGateway = gateway
}

export function resetStripeGateway() {
  activeGateway = stripeClient
}

function serializePayment(payment: IPayment) {
  return {
    id: String(payment._id),
    orderId: String(payment.orderId),
    orderNumber: payment.orderNumber ?? "",
    transactionId: payment.transactionId,
    stripeSessionId: payment.stripeSessionId ?? "",
    stripePaymentIntentId: payment.stripePaymentIntentId ?? "",
    amount: payment.amount,
    currency: payment.currency,
    method: payment.method,
    status: payment.status,
    refundRefId: payment.refundRefId ?? "",
    refundReason: payment.refundReason ?? "",
    paidAt: payment.paidAt,
    refundedAt: payment.refundedAt,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  }
}

function generateTranId(prefix = "AB-STR"): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`
}

async function markOrderPaidAtomic(
  payment: IPayment,
  meta: {
    stripePaymentIntentId?: string
    by?: string
    note: string
    gatewayResponse: Record<string, unknown>
  }
) {
  // Atomic idempotent transition: only transitions if not already `paid` or `refunded`.
  const updated = await PaymentModel.findOneAndUpdate(
    { _id: payment._id, status: { $in: ["pending", "failed"] } },
    {
      $set: {
        status: "paid",
        paidAt: new Date(),
        ...(meta.stripePaymentIntentId
          ? { stripePaymentIntentId: meta.stripePaymentIntentId }
          : {}),
        gatewayResponse: meta.gatewayResponse,
      },
    },
    { returnDocument: "after" }
  )
    .lean<IPayment>()
    .exec()

  if (!updated) {
    const current = await PaymentModel.findById(payment._id)
      .lean<IPayment>()
      .exec()
    return { payment: current ?? payment, alreadyPaid: true }
  }

  const order = await orderRepository.findById(payment.orderId)
  if (order) {
    await orderRepository.transitionStatus(
      order._id,
      { status: "confirmed", by: meta.by, note: meta.note },
      "paid"
    )
    await listingRepository.setApprovalStatus(order.listingId, "sold", null)
    await listingRepository.releaseReservation(order.listingId, order._id)

    void notifyUser({
      userId: order.buyerId,
      type: "payment_paid",
      title: `Payment confirmed for ${order.orderNumber}`,
      message: `We verified your payment of ${order.currency} ${order.amount.toLocaleString("en-US")} for "${order.listingSnapshot.title}". Your receipt is ready to download.`,
      link: `/dashboard/user/orders/${String(order._id)}`,
      ctaLabel: "View Order & Receipt",
      metadata: { orderId: String(order._id), paymentId: String(updated._id) },
    })
    void notifyUser({
      userId: order.sellerId,
      type: "payment_paid",
      title: `Order paid: ${order.orderNumber}`,
      message: `Buyer payment for "${order.listingSnapshot.title}" has been verified. Please ship the item and mark it shipped in Seller Hub.`,
      link: `/dashboard/user/orders/${String(order._id)}`,
      ctaLabel: "Manage Order",
      metadata: { orderId: String(order._id), paymentId: String(updated._id) },
    })
  }

  return { payment: updated, alreadyPaid: false }
}

async function reconcileSession(
  payment: IPayment,
  session: StripeCheckoutSessionResult,
  actorId?: string
) {
  if (payment.status === "paid") {
    return {
      ok: true as const,
      alreadyPaid: true,
      orderId: String(payment.orderId),
      transactionId: payment.transactionId,
      payment: serializePayment(payment),
    }
  }

  if (payment.status === "refunded") {
    throw new HttpError(409, "Payment has already been refunded")
  }

  const order = await orderRepository.findById(payment.orderId)
  if (!order) {
    throw new HttpError(404, "Order not found")
  }

  const expectedMinor = Math.round(order.amount * 100)
  const expectedCurrency = order.currency.toLowerCase()
  const sessionMatches =
    !payment.stripeSessionId || payment.stripeSessionId === session.id
  const paidOk = session.paymentStatus === "paid"
  const amountOk = session.amountTotal === expectedMinor
  const currencyOk = session.currency === expectedCurrency

  if (!sessionMatches || !paidOk || !amountOk || !currencyOk) {
    if (session.status === "expired" || !amountOk || !currencyOk || !sessionMatches) {
      await PaymentModel.findOneAndUpdate(
        { _id: payment._id, status: "pending" },
        {
          $set: {
            status: "failed",
            gatewayResponse: {
              stripeStatus: session.status,
              paymentStatus: session.paymentStatus,
              mismatch: !sessionMatches
                ? "session_id"
                : !amountOk
                  ? "amount"
                  : !currencyOk
                    ? "currency"
                    : "expired",
            },
          },
        }
      ).exec()
      await orderRepository.transitionStatus(
        order._id,
        { status: "pending", note: "Stripe session verification failed" },
        "failed"
      )
    }

    throw new HttpError(
      400,
      !paidOk
        ? "Stripe payment has not been completed yet"
        : "Stripe payment details do not match this order"
    )
  }

  const { payment: finalPayment, alreadyPaid } = await markOrderPaidAtomic(
    payment,
    {
      stripePaymentIntentId: session.paymentIntentId,
      by: actorId,
      note: "Stripe payment verified",
      gatewayResponse: {
        sessionId: session.id,
        paymentIntentId: session.paymentIntentId,
        paymentStatus: session.paymentStatus,
      },
    }
  )

  return {
    ok: true as const,
    alreadyPaid,
    orderId: String(order._id),
    transactionId: finalPayment.transactionId,
    payment: serializePayment(finalPayment),
  }
}

export const paymentService = {
  /**
   * Initializes a hosted Stripe Checkout session using strictly server-derived
   * order amount, currency, and customer details.
   */
  async initStripeCheckout(buyer: AuthContextUser, orderId: string) {
    const order = await orderRepository.findById(orderId)
    if (!order) throw new HttpError(404, "Order not found")

    if (String(order.buyerId) !== buyer.id && buyer.role !== "admin") {
      throw new HttpError(403, "Only the buyer may pay for this order")
    }
    if (order.status === "cancelled" || order.status === "refunded") {
      throw new HttpError(409, "Cancelled or refunded orders cannot be paid")
    }
    if (order.paymentStatus === "paid") {
      throw new HttpError(409, "Order is already paid")
    }

    const existing = await paymentRepository.findByOrderId(order._id)
    if (existing?.status === "paid") {
      throw new HttpError(409, "Duplicate payment blocked: order is already paid")
    }
    if (existing?.status === "refunded") {
      throw new HttpError(409, "Order has already been refunded")
    }

    const buyerDoc = await userRepository.findById(order.buyerId)
    const tranId = generateTranId()

    const session = await activeGateway.createCheckoutSession({
      tranId,
      orderId: String(order._id),
      orderNumber: order.orderNumber,
      amount: order.amount,
      currency: order.currency,
      productName: order.listingSnapshot.title,
      productImage: order.listingSnapshot.image,
      customerEmail: buyerDoc?.email || buyer.email || "buyer@amerbazar.com",
      successUrl: `${env.clientUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}&orderId=${encodeURIComponent(String(order._id))}`,
      cancelUrl: `${env.clientUrl}/checkout/cancel?orderId=${encodeURIComponent(String(order._id))}`,
    })

    let payment: IPayment
    if (existing) {
      // Retry on pending/failed order with a fresh unique transaction ID and Stripe session.
      const updated = await PaymentModel.findByIdAndUpdate(
        existing._id,
        {
          $set: {
            transactionId: tranId,
            method: "stripe",
            status: "pending",
            amount: order.amount,
            currency: order.currency,
            orderNumber: order.orderNumber,
            buyerId: order.buyerId,
            sellerId: order.sellerId,
            stripeSessionId: session.id,
            stripePaymentIntentId: session.paymentIntentId,
            gatewayUrl: session.url,
            gatewayResponse: {
              sessionId: session.id,
              status: session.status,
            },
          },
        },
        { returnDocument: "after" }
      )
        .lean<IPayment>()
        .exec()
      payment = updated!
    } else {
      const created = await PaymentModel.create({
        orderId: order._id,
        orderNumber: order.orderNumber,
        buyerId: order.buyerId,
        sellerId: order.sellerId,
        transactionId: tranId,
        stripeSessionId: session.id,
        stripePaymentIntentId: session.paymentIntentId,
        gatewayUrl: session.url,
        amount: order.amount,
        currency: order.currency,
        method: "stripe",
        status: "pending",
        gatewayResponse: {
          sessionId: session.id,
          status: session.status,
        },
      })
      payment = created.toObject()
    }

    return {
      payment: serializePayment(payment),
      sessionId: session.id,
      checkoutUrl: session.url,
    }
  },

  /**
   * Verifies a Stripe Checkout session server-side after the buyer returns to
   * `/checkout/success?session_id=...`. Never trusts client-supplied amounts/status.
   */
  async verifyStripeSession(
    actor: AuthContextUser,
    input: { sessionId: string; orderId?: string }
  ) {
    const payment = await paymentRepository.findByStripeSessionId(
      input.sessionId
    )
    if (!payment) {
      throw new HttpError(404, "Payment session not found")
    }

    if (input.orderId && String(payment.orderId) !== input.orderId) {
      throw new HttpError(400, "Payment session does not match this order")
    }

    if (
      String(payment.buyerId ?? "") !== actor.id &&
      actor.role !== "admin"
    ) {
      throw new HttpError(403, "You do not have access to verify this payment")
    }

    if (payment.status === "paid") {
      return {
        ok: true as const,
        alreadyPaid: true,
        orderId: String(payment.orderId),
        transactionId: payment.transactionId,
        payment: serializePayment(payment),
      }
    }
    if (payment.status === "refunded") {
      throw new HttpError(409, "Payment has already been refunded")
    }

    const session = await activeGateway.retrieveCheckoutSession(input.sessionId)
    return reconcileSession(payment, session, actor.id)
  },

  /**
   * Processes verified Stripe webhook events idempotently.
   * Requires exact unmodified raw body + valid `stripe-signature` header.
   */
  async handleStripeWebhook(rawBody: Buffer | undefined, signatureHeader: string) {
    if (!rawBody) {
      throw new HttpError(400, "Missing raw request body for webhook verification")
    }
    const event = activeGateway.verifyWebhookEvent(rawBody, signatureHeader)
    const obj = event.data.object

    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      const sessionId = typeof obj.id === "string" ? obj.id : ""
      if (!sessionId) return { received: true, handled: false }

      const payment = await paymentRepository.findByStripeSessionId(sessionId)
      if (!payment) return { received: true, handled: false }

      if (payment.status === "paid" || payment.status === "refunded") {
        return { received: true, handled: true, alreadyProcessed: true }
      }

      const session = await activeGateway.retrieveCheckoutSession(sessionId)
      await reconcileSession(payment, session)
      return { received: true, handled: true }
    }

    if (
      event.type === "checkout.session.expired" ||
      event.type === "checkout.session.async_payment_failed"
    ) {
      const sessionId = typeof obj.id === "string" ? obj.id : ""
      if (!sessionId) return { received: true, handled: false }

      const payment = await paymentRepository.findByStripeSessionId(sessionId)
      if (!payment || payment.status !== "pending") {
        return { received: true, handled: true, skipped: true }
      }

      await PaymentModel.findOneAndUpdate(
        { _id: payment._id, status: "pending" },
        {
          $set: {
            status: "failed",
            gatewayResponse: { eventType: event.type, eventId: event.id },
          },
        }
      ).exec()
      await orderRepository.transitionStatus(
        payment.orderId,
        {
          status: "pending",
          note:
            event.type === "checkout.session.expired"
              ? "Stripe Checkout session expired"
              : "Stripe payment failed",
        },
        "failed"
      )
      return { received: true, handled: true }
    }

    return { received: true, handled: false }
  },

  /** Admin refund workflow via Stripe Refunds API. */
  async refund(
    adminId: string,
    paymentId: string,
    input: RefundPaymentBodyInput
  ) {
    const payment = await PaymentModel.findById(paymentId).lean<IPayment>().exec()
    if (!payment) throw new HttpError(404, "Payment record not found")
    if (payment.status === "refunded") {
      throw new HttpError(409, "Payment has already been refunded")
    }
    if (payment.status !== "paid") {
      throw new HttpError(409, "Only verified paid payments can be refunded")
    }

    let refundRefId = `REF-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`
    if (payment.method === "stripe" && payment.stripePaymentIntentId) {
      const gwRefund = await activeGateway.refundPaymentIntent({
        paymentIntentId: payment.stripePaymentIntentId,
        amount: payment.amount,
        reason: input.reason,
        idempotencyKey: `refund-${String(payment._id)}`,
      })
      refundRefId = gwRefund.id
    }

    const updated = await PaymentModel.findByIdAndUpdate(
      payment._id,
      {
        $set: {
          status: "refunded",
          refundedAt: new Date(),
          refundRefId,
          refundReason: input.reason,
        },
      },
      { returnDocument: "after" }
    )
      .lean<IPayment>()
      .exec()

    const order = await orderRepository.findById(payment.orderId)
    if (order) {
      await orderRepository.transitionStatus(
        order._id,
        {
          status: "refunded",
          by: adminId,
          note: `Refund processed (${refundRefId}): ${input.reason}`,
        },
        "refunded"
      )

      void notifyUser({
        userId: order.buyerId,
        type: "order_refunded",
        title: `Refund processed for ${order.orderNumber}`,
        message: `Your refund (${refundRefId}) of ${order.currency} ${order.amount.toLocaleString("en-US")} has been issued. Reason: ${input.reason}`,
        link: `/dashboard/user/orders/${String(order._id)}`,
        metadata: { orderId: String(order._id), refundRefId },
      })
      void notifyUser({
        userId: order.sellerId,
        type: "order_refunded",
        title: `Order refunded: ${order.orderNumber}`,
        message: `Order "${order.listingSnapshot.title}" was refunded by an admin. Reason: ${input.reason}`,
        link: `/dashboard/user/orders/${String(order._id)}`,
        metadata: { orderId: String(order._id), refundRefId },
      })
    }

    return serializePayment(updated!)
  },

  /** Generates a downloadable binary PDF 1.4 receipt for buyer, seller, or admin. */
  async generateReceiptPdf(actor: AuthContextUser, paymentId: string) {
    const payment = await PaymentModel.findById(paymentId).lean<IPayment>().exec()
    if (!payment) throw new HttpError(404, "Payment record not found")

    const order = await orderRepository.findById(payment.orderId)
    if (!order) throw new HttpError(404, "Order not found")

    const isBuyer = String(order.buyerId) === actor.id
    const isSeller = String(order.sellerId) === actor.id
    if (!isBuyer && !isSeller && actor.role !== "admin") {
      throw new HttpError(403, "You do not have access to this receipt")
    }

    const [buyerDoc, sellerDoc] = await Promise.all([
      userRepository.findById(order.buyerId),
      userRepository.findById(order.sellerId),
    ])

    const addr = order.shippingAddress
    const shippingLine = [
      addr.fullName,
      addr.street,
      addr.area,
      addr.city,
      addr.postalCode,
      addr.phone ? `Tel: ${addr.phone}` : "",
    ]
      .filter(Boolean)
      .join(", ")

    const pdf = buildPaymentReceiptPdf({
      receiptNumber: `RCP-${order.orderNumber}`,
      orderNumber: order.orderNumber,
      transactionId: payment.transactionId,
      stripeSessionId: payment.stripeSessionId,
      stripePaymentIntentId: payment.stripePaymentIntentId,
      method: payment.method,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      itemTitle: order.listingSnapshot.title,
      itemCondition: order.listingSnapshot.condition,
      buyerName: buyerDoc?.name ?? addr.fullName,
      buyerEmail: buyerDoc?.email ?? "-",
      sellerName: sellerDoc?.businessName || sellerDoc?.name || "Verified Seller",
      shippingAddress: shippingLine,
      issuedAt: new Date(),
      paidAt: payment.paidAt,
      refundedAt: payment.refundedAt,
      refundRefId: payment.refundRefId,
      refundReason: payment.refundReason,
    })

    const safeOrderNo = order.orderNumber.replace(/[^A-Za-z0-9-_]/g, "")
    return {
      filename: `amerbazar-receipt-${safeOrderNo || String(payment._id)}.pdf`,
      buffer: pdf,
    }
  },

  async initiate(buyer: AuthContextUser, input: InitiatePaymentBodyInput) {
    const order = await orderRepository.findById(input.orderId)
    if (!order) throw new HttpError(404, "Order not found")

    if (String(order.buyerId) !== buyer.id && buyer.role !== "admin") {
      throw new HttpError(403, "Only the buyer may pay for this order")
    }
    if (order.status === "cancelled" || order.status === "refunded") {
      throw new HttpError(409, "Cancelled or refunded orders cannot be paid")
    }
    if (order.paymentStatus === "paid") {
      throw new HttpError(409, "Order is already paid")
    }

    const existing = await paymentRepository.findByOrderId(order._id)
    if (existing) return serializePayment(existing)

    const transactionId = generateTranId(`AB-${input.method.toUpperCase()}`)
    const created = await PaymentModel.create({
      orderId: order._id,
      orderNumber: order.orderNumber,
      buyerId: order.buyerId,
      sellerId: order.sellerId,
      transactionId,
      amount: order.amount,
      currency: order.currency,
      method: input.method,
      status: "pending",
    })
    return serializePayment(created.toObject())
  },

  async listMyPayments(buyerId: string, query: ListPaymentsQueryInput) {
    const filter: Record<string, unknown> = {
      buyerId: toObjectId(buyerId, "buyerId"),
    }
    if (query.status) filter.status = query.status
    if (query.method) filter.method = query.method

    const skip = (query.page - 1) * query.limit
    const [items, total] = await Promise.all([
      PaymentModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean<IPayment[]>()
        .exec(),
      PaymentModel.countDocuments(filter).exec(),
    ])

    return {
      items: items.map(serializePayment),
      meta: buildPaginationMeta(query.page, query.limit, total),
    }
  },

  async getByOrder(actor: AuthContextUser, orderId: string) {
    const order = await orderRepository.findById(orderId)
    if (!order) throw new HttpError(404, "Order not found")

    const isBuyer = String(order.buyerId) === actor.id
    const isSeller = String(order.sellerId) === actor.id
    if (!isBuyer && !isSeller && actor.role !== "admin") {
      throw new HttpError(403, "You do not have access to this payment")
    }

    const payment = await paymentRepository.findByOrderId(order._id)
    if (!payment) throw new HttpError(404, "Payment record not found")
    return serializePayment(payment)
  },

  async listAdmin(query: ListPaymentsQueryInput) {
    const filter: Record<string, unknown> = {}
    if (query.status) filter.status = query.status
    if (query.method) filter.method = query.method

    const skip = (query.page - 1) * query.limit
    const [items, total] = await Promise.all([
      PaymentModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean<IPayment[]>()
        .exec(),
      PaymentModel.countDocuments(filter).exec(),
    ])

    return {
      items: items.map(serializePayment),
      meta: buildPaginationMeta(query.page, query.limit, total),
    }
  },

  async updateStatus(
    adminId: string,
    paymentId: string,
    input: UpdatePaymentStatusInput
  ) {
    const payment = await PaymentModel.findById(paymentId).lean<IPayment>().exec()
    if (!payment) throw new HttpError(404, "Payment record not found")
    if (payment.status === input.status) return serializePayment(payment)

    if (input.status === "paid") {
      const result = await markOrderPaidAtomic(payment, {
        by: adminId,
        note: "Payment marked paid by admin",
        gatewayResponse: input.gatewayResponse ?? payment.gatewayResponse,
      })
      return serializePayment(result.payment)
    }

    const updated = await paymentRepository.updateStatus(paymentId, input)
    if (!updated) throw new HttpError(404, "Payment record not found")

    const order = await orderRepository.findById(payment.orderId)
    if (order) {
      if (input.status === "failed") {
        await orderRepository.transitionStatus(
          order._id,
          { status: "pending", by: adminId, note: "Payment failed" },
          "failed"
        )
      } else if (input.status === "refunded") {
        await orderRepository.transitionStatus(
          order._id,
          { status: "refunded", by: adminId, note: "Payment refunded" },
          "refunded"
        )
      }
    }

    return serializePayment(updated)
  },
}
