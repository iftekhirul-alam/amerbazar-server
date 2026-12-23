import mongoose, { type Model, Schema, type Types } from "mongoose"

import {
  COLLECTIONS,
  DEFAULT_CURRENCY,
  LISTING_CONDITIONS,
  ORDER_PAYMENT_STATUSES,
  ORDER_STATUSES,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type ListingCondition,
  type OrderPaymentStatus,
  type OrderStatus,
} from "../../config/constants.js"
import { baseSchemaOptions } from "../../lib/to-json.js"

export interface IListingSnapshot {
  title: string
  image: string
  price: number
  condition: ListingCondition
}

export interface IShippingAddress {
  fullName: string
  phone: string
  street: string
  city: string
  area?: string
  postalCode?: string
}

export interface IOrderTimelineEntry {
  status: OrderStatus
  at: Date
  by?: Types.ObjectId | null
  note?: string
}

export interface IOrder {
  _id: Types.ObjectId
  orderNumber: string
  buyerId: Types.ObjectId
  sellerId: Types.ObjectId
  listingId: Types.ObjectId
  listingSnapshot: IListingSnapshot
  amount: number
  currency: CurrencyCode
  status: OrderStatus
  paymentStatus: OrderPaymentStatus
  shippingAddress: IShippingAddress
  timeline: IOrderTimelineEntry[]
  cancelledAt: Date | null
  refundedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const listingSnapshotSchema = new Schema<IListingSnapshot>(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    image: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    condition: { type: String, enum: LISTING_CONDITIONS, required: true },
  },
  { _id: false }
)

const shippingAddressSchema = new Schema<IShippingAddress>(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    street: { type: String, required: true, trim: true, maxlength: 200 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    area: { type: String, trim: true, maxlength: 80, default: "" },
    postalCode: { type: String, trim: true, maxlength: 20, default: "" },
  },
  { _id: false }
)

const timelineEntrySchema = new Schema<IOrderTimelineEntry>(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    at: { type: Date, required: true, default: Date.now },
    by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    note: { type: String, trim: true, maxlength: 300, default: "" },
  },
  { _id: false }
)

const orderSchema = new Schema<IOrder>(
  {
    orderNumber: {
      type: String,
      required: [true, "Order number is required"],
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    buyerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Buyer is required"],
    },
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Seller is required"],
    },
    listingId: {
      type: Schema.Types.ObjectId,
      ref: "Listing",
      required: [true, "Listing is required"],
    },
    listingSnapshot: {
      type: listingSnapshotSchema,
      required: true,
    },
    amount: {
      type: Number,
      required: [true, "Order amount is required"],
      min: [0, "Order amount cannot be negative"],
    },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: DEFAULT_CURRENCY,
      required: true,
    },
    status: {
      type: String,
      enum: {
        values: ORDER_STATUSES,
        message: "Invalid order status",
      },
      default: "pending",
      required: true,
    },
    paymentStatus: {
      type: String,
      enum: {
        values: ORDER_PAYMENT_STATUSES,
        message: "Invalid order payment status",
      },
      default: "unpaid",
      required: true,
    },
    shippingAddress: {
      type: shippingAddressSchema,
      required: true,
    },
    timeline: {
      type: [timelineEntrySchema],
      default: [],
    },
    cancelledAt: {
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
    collection: COLLECTIONS.orders,
  }
)

// Indexes
orderSchema.index(
  { orderNumber: 1 },
  { unique: true, name: "orders_number_unique" }
)
orderSchema.index(
  { buyerId: 1, createdAt: -1 },
  { name: "orders_buyer_created_idx" }
)
orderSchema.index(
  { sellerId: 1, createdAt: -1 },
  { name: "orders_seller_created_idx" }
)
orderSchema.index({ listingId: 1 }, { name: "orders_listing_idx" })
orderSchema.index(
  { status: 1, paymentStatus: 1 },
  { name: "orders_status_payment_idx" }
)
orderSchema.index({ createdAt: -1 }, { name: "orders_created_at_idx" })
// Prevent two active (non-cancelled/non-refunded) orders on the same listing.
orderSchema.index(
  { listingId: 1 },
  {
    unique: true,
    name: "orders_active_listing_unique",
    partialFilterExpression: {
      status: { $in: ["pending", "confirmed", "shipped", "delivered"] },
    },
  }
)

export const OrderModel: Model<IOrder> =
  (mongoose.models.Order as Model<IOrder> | undefined) ??
  mongoose.model<IOrder>("Order", orderSchema)
