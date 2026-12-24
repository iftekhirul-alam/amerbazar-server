import type { Types } from "mongoose"

import { toObjectId } from "../../lib/object-id.js"
import { type IPayment, PaymentModel } from "./payment.model.js"
import {
  type CreatePaymentInput,
  createPaymentSchema,
  type UpdatePaymentStatusInput,
  updatePaymentStatusSchema,
} from "./payment.schema.js"

export const paymentRepository = {
  async create(input: CreatePaymentInput): Promise<IPayment> {
    const data = createPaymentSchema.parse(input)
    const doc = await PaymentModel.create({
      ...data,
      orderId: toObjectId(data.orderId, "orderId"),
      status: "pending",
    })
    return doc.toObject()
  },

  async findByOrderId(
    orderId: string | Types.ObjectId
  ): Promise<IPayment | null> {
    return PaymentModel.findOne({ orderId: toObjectId(orderId, "orderId") })
      .lean<IPayment>()
      .exec()
  },

  async findByTransactionId(transactionId: string): Promise<IPayment | null> {
    return PaymentModel.findOne({ transactionId: transactionId.trim() })
      .lean<IPayment>()
      .exec()
  },

  async findByStripeSessionId(sessionId: string): Promise<IPayment | null> {
    return PaymentModel.findOne({ stripeSessionId: sessionId.trim() })
      .lean<IPayment>()
      .exec()
  },

  async updateStatus(
    id: string | Types.ObjectId,
    input: UpdatePaymentStatusInput
  ): Promise<IPayment | null> {
    const data = updatePaymentStatusSchema.parse(input)
    const setFields: Record<string, unknown> = { status: data.status }

    if (data.gatewayResponse) {
      setFields.gatewayResponse = data.gatewayResponse
    }
    if (data.status === "paid") setFields.paidAt = new Date()
    if (data.status === "refunded") setFields.refundedAt = new Date()

    return PaymentModel.findByIdAndUpdate(
      toObjectId(id, "paymentId"),
      { $set: setFields },
      { returnDocument: "after", runValidators: true }
    )
      .lean<IPayment>()
      .exec()
  },

  async deleteById(id: string | Types.ObjectId): Promise<boolean> {
    const result = await PaymentModel.findByIdAndDelete(
      toObjectId(id, "paymentId")
    ).exec()
    return result !== null
  },
}
