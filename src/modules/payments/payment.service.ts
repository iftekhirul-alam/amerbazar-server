import crypto from "node:crypto"

import { HttpError } from "../../lib/http-error.js"
import type { AuthContextUser } from "../../types/express.js"
import { buildPaginationMeta } from "../../utils/pagination.js"
import { listingRepository } from "../listings/listing.repository.js"
import { orderRepository } from "../orders/order.repository.js"
import { type IPayment, PaymentModel } from "./payment.model.js"
import { paymentRepository } from "./payment.repository.js"
import type {
  InitiatePaymentBodyInput,
  ListPaymentsQueryInput,
  UpdatePaymentStatusInput,
} from "./payment.schema.js"

function serializePayment(payment: IPayment) {
  return {
    id: String(payment._id),
    orderId: String(payment.orderId),
    transactionId: payment.transactionId,
    amount: payment.amount,
    currency: payment.currency,
    method: payment.method,
    status: payment.status,
    paidAt: payment.paidAt,
    refundedAt: payment.refundedAt,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  }
}

export const paymentService = {
  /**
   * Creates (or returns existing pending) payment record using server-derived
   * order amount. Gateway checkout session hooks plug in during the payments phase.
   */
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
    if (existing) {
      return serializePayment(existing)
    }

    const transactionId = `ab-${input.method}-${crypto.randomBytes(6).toString("hex")}`
    const created = await paymentRepository.create({
      orderId: String(order._id),
      transactionId,
      amount: order.amount,
      currency: order.currency,
      method: input.method,
    })
    return serializePayment(created)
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

  /**
   * Idempotent admin/webhook status transition. Marking a payment `paid`
   * confirms the order and marks the listing `sold` atomically.
   */
  async updateStatus(
    adminId: string,
    paymentId: string,
    input: UpdatePaymentStatusInput
  ) {
    const payment = await PaymentModel.findById(paymentId).lean<IPayment>().exec()
    if (!payment) throw new HttpError(404, "Payment record not found")

    if (payment.status === input.status) {
      return serializePayment(payment)
    }

    const updated = await paymentRepository.updateStatus(paymentId, input)
    if (!updated) throw new HttpError(404, "Payment record not found")

    const order = await orderRepository.findById(payment.orderId)
    if (order) {
      if (input.status === "paid") {
        await orderRepository.transitionStatus(
          order._id,
          { status: "confirmed", by: adminId, note: "Payment verified" },
          "paid"
        )
        await listingRepository.setApprovalStatus(order.listingId, "sold", null)
        await listingRepository.releaseReservation(order.listingId, order._id)
      } else if (input.status === "failed") {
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
