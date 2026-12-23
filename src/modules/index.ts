import { CategoryModel } from "./categories/category.model"
import { ListingModel } from "./listings/listing.model"
import { OrderModel } from "./orders/order.model"
import { PaymentModel } from "./payments/payment.model"
import { ReviewModel } from "./reviews/review.model"
import { SellerApplicationModel } from "./seller-applications/seller-application.model"
import { UserModel } from "./users/user.model"

export const domainModels = [
  UserModel,
  CategoryModel,
  ListingModel,
  OrderModel,
  PaymentModel,
  ReviewModel,
  SellerApplicationModel,
] as const

/**
 * Ensures all 7 core business collections and their declared indexes exist.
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
  ListingModel,
  OrderModel,
  PaymentModel,
  ReviewModel,
  SellerApplicationModel,
  UserModel,
}
