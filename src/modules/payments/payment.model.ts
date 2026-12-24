import mongoose, { type Model, Schema, type Types } from "mongoose"

import {
  COLLECTIONS,
  DEFAULT_CURRENCY,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type PaymentMethod,
  type PaymentStatus,
} from "../../config/constants.js"
import { baseSchemaOptions } from "../../lib/to-json.js"

export interface IPayment {
  _id: Types.ObjectId
  orderId: Types.ObjectId
  orderNumber?: string
  buyerId?: Types.ObjectId | null
  sellerId?: Types.ObjectId | null
  transactionId: string
  stripeSessionId?: string
  stripePaymentIntentId?: string
  gatewayUrl?: string
  amount: number
  currency: CurrencyCode
  method: PaymentMethod
  status: PaymentStatus
  gatewayResponse: Record<string, unknown>
  refundRefId?: string
  refundReason?: string
  paidAt: Date | null
  refundedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const paymentSchema = new Schema<IPayment>(
  {
    orderId: {
      type: Schema.Types.ObjectId,
      ref: "Order",
      required: [true, "Order reference is required"],
    },
    orderNumber: {
      type: String,
      trim: true,
      default: "",
    },
    buyerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    transactionId: {
      type: String,
      required: [true, "Transaction ID is required"],
      trim: true,
      maxlength: [160, "Transaction ID cannot exceed 160 characters"],
    },
    stripeSessionId: { type: String, trim: true, default: "" },
    stripePaymentIntentId: { type: String, trim: true, default: "" },
    gatewayUrl: { type: String, trim: true, default: "" },
    amount: {
      type: Number,
      required: [true, "Payment amount is required"],
      min: [0, "Payment amount cannot be negative"],
    },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: DEFAULT_CURRENCY,
      required: true,
    },
    method: {
      type: String,
      enum: {
        values: PAYMENT_METHODS,
        message: "Unsupported payment method",
      },
      required: [true, "Payment method is required"],
    },
    status: {
      type: String,
      enum: {
        values: PAYMENT_STATUSES,
        message: "Invalid payment status",
      },
      default: "pending",
      required: true,
    },
    gatewayResponse: {
      type: Schema.Types.Mixed,
      default: {},
    },
    refundRefId: { type: String, trim: true, default: "" },
    refundReason: { type: String, trim: true, maxlength: 400, default: "" },
    paidAt: {
      type: Date,
      default: null,
    },
    refundedAt: {
      type: Date,
      default: null,
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTIONS.payments,
  }
)

// Indexes — unique orderId & transactionId prevent duplicate successful payments.
paymentSchema.index(
  { orderId: 1 },
  { unique: true, name: "payments_order_unique" }
)
paymentSchema.index(
  { transactionId: 1 },
  { unique: true, name: "payments_transaction_unique" }
)
paymentSchema.index(
  { stripeSessionId: 1 },
  {
    unique: true,
    partialFilterExpression: { stripeSessionId: { $gt: "" } },
    name: "payments_stripe_session_unique",
  }
)
paymentSchema.index(
  { buyerId: 1, createdAt: -1 },
  { name: "payments_buyer_created_idx" }
)
paymentSchema.index({ status: 1 }, { name: "payments_status_idx" })
paymentSchema.index({ createdAt: -1 }, { name: "payments_created_at_idx" })

export const PaymentModel: Model<IPayment> =
  (mongoose.models.Payment as Model<IPayment> | undefined) ??
  mongoose.model<IPayment>("Payment", paymentSchema)
