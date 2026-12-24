import { CategoryModel } from "./categories/category.model.js"
import { ListingModel } from "./listings/listing.model.js"
import { ConversationModel } from "./messages/conversation.model.js"
import { MessageModel } from "./messages/message.model.js"
import { NotificationModel } from "./notifications/notification.model.js"
import { OrderModel } from "./orders/order.model.js"
import { PaymentModel } from "./payments/payment.model.js"
import { ReviewModel } from "./reviews/review.model.js"
import { SellerApplicationModel } from "./seller-applications/seller-application.model.js"
import { UserModel } from "./users/user.model.js"

export const domainModels = [
  UserModel,
  CategoryModel,
  ListingModel,
  OrderModel,
  PaymentModel,
  ReviewModel,
  SellerApplicationModel,
  NotificationModel,
  ConversationModel,
  MessageModel,
] as const

/**
 * Ensures all business collections and their declared indexes exist.
 * Safe to run repeatedly in production or verification scripts.
 */
export async function syncAllIndexes(): Promise<string[]> {
  const synced: string[] = []
  for (const model of domainModels) {
    await model.createCollection().catch(() => {
      // Collection may already exist — proceed to syncIndexes.
    })
    await model.syncIndexes()
    synced.push(model.collection.collectionName)
  }
  return synced
}

export {
  CategoryModel,
  ConversationModel,
  ListingModel,
  MessageModel,
  NotificationModel,
  OrderModel,
  PaymentModel,
  ReviewModel,
  SellerApplicationModel,
  UserModel,
}
