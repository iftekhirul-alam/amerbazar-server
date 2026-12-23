import crypto from "node:crypto"

import type { Types } from "mongoose"

import type { OrderPaymentStatus } from "../../config/constants.js"
import { HttpError } from "../../lib/http-error.js"
import { toObjectId } from "../../lib/object-id.js"
import { type IOrder, OrderModel } from "./order.model.js"
import {
  type CreateOrderInput,
  createOrderSchema,
  type TransitionOrderStatusInput,
  transitionOrderStatusSchema,
} from "./order.schema.js"

function generateOrderNumber(): string {
  const year = new Date().getUTCFullYear()
  const code = crypto.randomBytes(3).toString("hex").toUpperCase()
  return `AB-${year}-${code}`
}

export const orderRepository = {
  async create(input: CreateOrderInput): Promise<IOrder> {
    const data = createOrderSchema.parse(input)
    if (data.buyerId === data.sellerId) {
      throw new HttpError(400, "Buyers cannot purchase their own listing")
    }

    const doc = await OrderModel.create({
      orderNumber: data.orderNumber ?? generateOrderNumber(),
      buyerId: toObjectId(data.buyerId, "buyerId"),
      sellerId: toObjectId(data.sellerId, "sellerId"),
      listingId: toObjectId(data.listingId, "listingId"),
      listingSnapshot: data.listingSnapshot,
      amount: data.amount,
      currency: data.currency,
      status: "pending",
      paymentStatus: "unpaid",
      shippingAddress: data.shippingAddress,
      timeline: [
        {
          status: "pending",
          at: new Date(),
          by: toObjectId(data.buyerId, "buyerId"),
          note: "Order created",
        },
      ],
    })
    return doc.toObject()
  },

  async findById(id: string | Types.ObjectId): Promise<IOrder | null> {
    return OrderModel.findById(toObjectId(id, "orderId")).lean<IOrder>().exec()
  },

  async findByOrderNumber(orderNumber: string): Promise<IOrder | null> {
    return OrderModel.findOne({ orderNumber: orderNumber.trim().toUpperCase() })
      .lean<IOrder>()
      .exec()
  },

  async listByBuyer(buyerId: string | Types.ObjectId): Promise<IOrder[]> {
    return OrderModel.find({ buyerId: toObjectId(buyerId, "buyerId") })
      .sort({ createdAt: -1 })
      .lean<IOrder[]>()
      .exec()
  },

  async listBySeller(sellerId: string | Types.ObjectId): Promise<IOrder[]> {
    return OrderModel.find({ sellerId: toObjectId(sellerId, "sellerId") })
      .sort({ createdAt: -1 })
      .lean<IOrder[]>()
      .exec()
  },

  async transitionStatus(
    id: string | Types.ObjectId,
    input: TransitionOrderStatusInput,
    paymentStatus?: OrderPaymentStatus
  ): Promise<IOrder | null> {
    const data = transitionOrderStatusSchema.parse(input)
    const setFields: Record<string, unknown> = { status: data.status }

    if (paymentStatus) setFields.paymentStatus = paymentStatus
    if (data.status === "cancelled") setFields.cancelledAt = new Date()
    if (data.status === "refunded") setFields.refundedAt = new Date()

    return OrderModel.findByIdAndUpdate(
      toObjectId(id, "orderId"),
      {
        $set: setFields,
        $push: {
          timeline: {
            status: data.status,
            at: new Date(),
            by: data.by ? toObjectId(data.by, "by") : null,
            note: data.note ?? "",
          },
        },
      },
      { returnDocument: "after", runValidators: true }
    )
      .lean<IOrder>()
      .exec()
  },

  async deleteById(id: string | Types.ObjectId): Promise<boolean> {
    const result = await OrderModel.findByIdAndDelete(
      toObjectId(id, "orderId")
    ).exec()
    return result !== null
  },
}
