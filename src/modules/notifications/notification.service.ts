import type { Types } from "mongoose"

import type { NotificationType } from "../../config/constants.js"
import { env } from "../../config/env.js"
import { HttpError } from "../../lib/http-error.js"
import { toObjectId } from "../../lib/object-id.js"
import { buildPaginationMeta } from "../../utils/pagination.js"
import { userRepository } from "../users/user.repository.js"
import { sendTransactionalEmail } from "./email.service.js"
import {
  type INotification,
  type NotificationEmailStatus,
  NotificationModel,
} from "./notification.model.js"
import type { ListNotificationsQueryInput } from "./notification.schema.js"

function serializeNotification(item: INotification) {
  return {
    id: String(item._id),
    userId: String(item.userId),
    type: item.type,
    title: item.title,
    message: item.message,
    link: item.link,
    isRead: item.isRead,
    readAt: item.readAt,
    emailStatus: item.emailStatus,
    metadata: item.metadata ?? {},
    createdAt: item.createdAt,
  }
}

export type NotifyUserInput = {
  userId: string | Types.ObjectId
  type: NotificationType
  title: string
  message: string
  link?: string
  sendEmail?: boolean
  emailSubject?: string
  ctaLabel?: string
  metadata?: Record<string, unknown>
}

/**
 * Persists an in-app notification and optionally dispatches a transactional
 * email. Never throws — notification/email issues must not roll back orders,
 * payments, or moderation updates.
 */
export async function notifyUser(input: NotifyUserInput): Promise<INotification | null> {
  try {
    let emailStatus: NotificationEmailStatus = "none"

    if (input.sendEmail !== false) {
      const recipient = await userRepository.findById(input.userId)
      if (recipient?.email) {
        const ctaUrl = input.link
          ? input.link.startsWith("http")
            ? input.link
            : `${env.clientUrl}${input.link.startsWith("/") ? "" : "/"}${input.link}`
          : undefined

        const emailResult = await sendTransactionalEmail({
          to: recipient.email,
          subject: input.emailSubject ?? `${input.title} — AmerBazar`,
          title: input.title,
          message: input.message,
          ctaLabel: input.ctaLabel ?? (input.link ? "Open in AmerBazar" : undefined),
          ctaUrl,
        })
        emailStatus = emailResult.status
      }
    }

    const doc = await NotificationModel.create({
      userId: toObjectId(input.userId, "userId"),
      type: input.type,
      title: input.title.slice(0, 120),
      message: input.message.slice(0, 500),
      link: (input.link ?? "").slice(0, 240),
      emailStatus,
      metadata: input.metadata ?? {},
    })
    return doc.toObject()
  } catch (error) {
    console.error("[amerbazar-server] notification error:", error)
    return null
  }
}

export const notificationService = {
  async listForUser(userId: string, query: ListNotificationsQueryInput) {
    const filter: Record<string, unknown> = {
      userId: toObjectId(userId, "userId"),
    }
    if (query.unreadOnly) {
      filter.isRead = false
    }

    const skip = (query.page - 1) * query.limit
    const [items, total, unreadCount] = await Promise.all([
      NotificationModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean<INotification[]>()
        .exec(),
      NotificationModel.countDocuments(filter).exec(),
      NotificationModel.countDocuments({
        userId: toObjectId(userId, "userId"),
        isRead: false,
      }).exec(),
    ])

    return {
      items: items.map(serializeNotification),
      meta: buildPaginationMeta(query.page, query.limit, total),
      unreadCount,
    }
  },

  async getUnreadCount(userId: string) {
    const count = await NotificationModel.countDocuments({
      userId: toObjectId(userId, "userId"),
      isRead: false,
    }).exec()
    return { unreadCount: count }
  },

  async markRead(userId: string, notificationId: string) {
    const updated = await NotificationModel.findOneAndUpdate(
      {
        _id: toObjectId(notificationId, "notificationId"),
        userId: toObjectId(userId, "userId"),
      },
      { $set: { isRead: true, readAt: new Date() } },
      { returnDocument: "after" }
    )
      .lean<INotification>()
      .exec()

    if (!updated) throw new HttpError(404, "Notification not found")
    return serializeNotification(updated)
  },

  async markAllRead(userId: string) {
    const result = await NotificationModel.updateMany(
      { userId: toObjectId(userId, "userId"), isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    ).exec()
    return { updatedCount: result.modifiedCount }
  },

  async remove(userId: string, notificationId: string) {
    const deleted = await NotificationModel.findOneAndDelete({
      _id: toObjectId(notificationId, "notificationId"),
      userId: toObjectId(userId, "userId"),
    }).exec()
    if (!deleted) throw new HttpError(404, "Notification not found")
    return { id: notificationId, deleted: true }
  },
}
