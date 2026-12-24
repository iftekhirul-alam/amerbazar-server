import mongoose, { type Model, Schema, type Types } from "mongoose"

import {
  COLLECTIONS,
  NOTIFICATION_TYPES,
  type NotificationType,
} from "../../config/constants.js"
import { baseSchemaOptions } from "../../lib/to-json.js"

export type NotificationEmailStatus = "sent" | "skipped" | "failed" | "none"

export interface INotification {
  _id: Types.ObjectId
  userId: Types.ObjectId
  type: NotificationType
  title: string
  message: string
  link: string
  isRead: boolean
  readAt: Date | null
  emailStatus: NotificationEmailStatus
  metadata: Record<string, unknown>
  createdAt: Date
  updatedAt: Date
}

const notificationSchema = new Schema<INotification>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User reference is required"],
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    link: {
      type: String,
      trim: true,
      maxlength: 240,
      default: "",
    },
    isRead: {
      type: Boolean,
      default: false,
      required: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
    emailStatus: {
      type: String,
      enum: ["sent", "skipped", "failed", "none"],
      default: "none",
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTIONS.notifications,
  }
)

notificationSchema.index(
  { userId: 1, createdAt: -1 },
  { name: "notifications_user_created_idx" }
)
notificationSchema.index(
  { userId: 1, isRead: 1 },
  { name: "notifications_user_read_idx" }
)

export const NotificationModel: Model<INotification> =
  (mongoose.models.Notification as Model<INotification> | undefined) ??
  mongoose.model<INotification>("Notification", notificationSchema)
