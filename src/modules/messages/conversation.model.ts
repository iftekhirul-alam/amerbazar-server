import mongoose, { type Model, Schema, type Types } from "mongoose"

import { COLLECTIONS } from "../../config/constants.js"
import { baseSchemaOptions } from "../../lib/to-json.js"

export interface IConversation {
  _id: Types.ObjectId
  listingId: Types.ObjectId
  orderId: Types.ObjectId | null
  buyerId: Types.ObjectId
  sellerId: Types.ObjectId
  lastMessageText: string
  lastMessageAt: Date | null
  lastSenderId: Types.ObjectId | null
  buyerUnreadCount: number
  sellerUnreadCount: number
  createdAt: Date
  updatedAt: Date
}

const conversationSchema = new Schema<IConversation>(
  {
    listingId: {
      type: Schema.Types.ObjectId,
      ref: "Listing",
      required: true,
    },
    orderId: {
      type: Schema.Types.ObjectId,
      ref: "Order",
      default: null,
    },
    buyerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    lastMessageText: {
      type: String,
      trim: true,
      maxlength: 240,
      default: "",
    },
    lastMessageAt: {
      type: Date,
      default: null,
    },
    lastSenderId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    buyerUnreadCount: { type: Number, default: 0, min: 0 },
    sellerUnreadCount: { type: Number, default: 0, min: 0 },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTIONS.conversations,
  }
)

conversationSchema.index(
  { listingId: 1, buyerId: 1, sellerId: 1 },
  { unique: true, name: "conversations_unique_thread" }
)
conversationSchema.index(
  { buyerId: 1, lastMessageAt: -1 },
  { name: "conversations_buyer_recent_idx" }
)
conversationSchema.index(
  { sellerId: 1, lastMessageAt: -1 },
  { name: "conversations_seller_recent_idx" }
)

export const ConversationModel: Model<IConversation> =
  (mongoose.models.Conversation as Model<IConversation> | undefined) ??
  mongoose.model<IConversation>("Conversation", conversationSchema)
