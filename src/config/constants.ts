/**
 * Canonical domain constants & MongoDB collection registry for AmerBazar.
 *
 * Collection-count reconciliation:
 * The original specification mentioned "8 MongoDB collections" while listing
 * 7 business collections (skipping #7). To eliminate ambiguity:
 *   - 7 core business collections are implemented in this database layer:
 *     `users`, `categories`, `listings`, `orders`, `payments`, `reviews`,
 *     and `sellerApplications`.
 *   - `notifications` is reserved as the planned 8th business collection
 *     for in-app notifications (implemented in the notifications phase).
 *   - Better Auth manages its own infrastructure collections (`session`,
 *     `account`, `verification`, `jwks`) separately from business collections.
 */
export const COLLECTIONS = {
  users: "users",
  categories: "categories",
  listings: "listings",
  orders: "orders",
  payments: "payments",
  reviews: "reviews",
  sellerApplications: "sellerApplications",
  notifications: "notifications",
  conversations: "conversations",
  messages: "messages",
} as const

export const PLANNED_COLLECTIONS = {} as const

export const NOTIFICATION_TYPES = [
  "order_placed",
  "payment_paid",
  "order_shipped",
  "order_delivered",
  "order_cancelled",
  "order_refunded",
  "listing_approved",
  "listing_rejected",
  "seller_approved",
  "seller_rejected",
  "new_message",
] as const
export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

export const AUTH_INFRA_COLLECTIONS = [
  "session",
  "account",
  "verification",
  "jwks",
] as const

export const USER_ROLES = ["user", "seller", "admin"] as const
export type UserRole = (typeof USER_ROLES)[number]

export const SELLER_STATUSES = [
  "none",
  "pending",
  "approved",
  "rejected",
] as const
export type SellerStatus = (typeof SELLER_STATUSES)[number]

export const LISTING_CONDITIONS = [
  "new",
  "like-new",
  "used",
  "refurbished",
] as const
export type ListingCondition = (typeof LISTING_CONDITIONS)[number]

/**
 * Canonical listing statuses:
 * - `pending`: awaiting admin review
 * - `active`: approved by admin and publicly visible
 * - `rejected`: declined by admin (with optional rejectionReason)
 * - `sold`: purchased and no longer available
 */
export const LISTING_STATUSES = [
  "pending",
  "active",
  "rejected",
  "sold",
] as const
export type ListingStatus = (typeof LISTING_STATUSES)[number]

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const ORDER_PAYMENT_STATUSES = [
  "unpaid",
  "paid",
  "failed",
  "refunded",
] as const
export type OrderPaymentStatus = (typeof ORDER_PAYMENT_STATUSES)[number]

export const PAYMENT_STATUSES = [
  "pending",
  "paid",
  "failed",
  "refunded",
] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

export const PAYMENT_METHODS = [
  "stripe",
  "sslcommerz",
  "card",
  "bkash",
  "nagad",
] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const SELLER_APPLICATION_STATUSES = [
  "pending",
  "approved",
  "rejected",
] as const
export type SellerApplicationStatus =
  (typeof SELLER_APPLICATION_STATUSES)[number]

export const DEFAULT_CURRENCY = "BDT" as const
export const SUPPORTED_CURRENCIES = ["BDT", "USD"] as const
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number]

export const LIMITS = {
  maxListingImages: 5,
  minListingImages: 1,
  maxListingPrice: 1_000_000,
  minListingTitleLength: 3,
  maxListingTitleLength: 100,
  minListingDescriptionLength: 20,
  maxListingDescriptionLength: 3000,
  maxCategoryNameLength: 60,
  maxCategoryDescriptionLength: 400,
  maxLocationLength: 80,
  minReviewRating: 1,
  maxReviewRating: 5,
  maxReviewTitleLength: 80,
  minReviewCommentLength: 5,
  maxReviewCommentLength: 1000,
  maxBusinessDescriptionLength: 1000,
  defaultPageSize: 12,
  maxPageSize: 50,
} as const
