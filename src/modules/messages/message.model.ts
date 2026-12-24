import mongoose, { type Model, Schema, type Types } from "mongoose"

import { COLLECTIONS } from "../../config/constants.js"
import { baseSchemaOptions } from "../../lib/to-json.js"

export interface IMessage {
  _id: Types.ObjectId
  conversationId: Types.ObjectId
  senderId: Types.ObjectId
  body: string
  createdAt: Date
  updatedAt: Date
}

const messageSchema = new Schema<IMessage>(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    body: {
      type: String,
      required: [true, "Message text is required"],
      trim: true,
      minlength: 1,
      maxlength: 1000,
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTIONS.messages,
  }
)

messageSchema.index(
  { conversationId: 1, createdAt: 1 },
  { name: "messages_conversation_created_idx" }
)

export const MessageModel: Model<IMessage> =
  (mongoose.models.Message as Model<IMessage> | undefined) ??
  mongoose.model<IMessage>("Message", messageSchema)
