import mongoose, { type Model, Schema, type Types } from "mongoose"

import { COLLECTIONS, LIMITS } from "../../config/constants.js"
import { baseSchemaOptions } from "../../lib/to-json.js"

export interface IReview {
  _id: Types.ObjectId
  orderId: Types.ObjectId
  reviewerId: Types.ObjectId
  sellerId: Types.ObjectId
  listingId: Types.ObjectId
  rating: number
  title: string
  comment: string
  createdAt: Date
  updatedAt: Date
}

const reviewSchema = new Schema<IReview>(
  {
    orderId: {
      type: Schema.Types.ObjectId,
      ref: "Order",
      required: [true, "Order reference is required"],
    },
    reviewerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Reviewer is required"],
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
    rating: {
      type: Number,
      required: [true, "Rating is required"],
      min: [LIMITS.minReviewRating, "Rating must be at least 1"],
      max: [LIMITS.maxReviewRating, "Rating cannot exceed 5"],
      validate: {
        validator: Number.isInteger,
        message: "Rating must be a whole number between 1 and 5",
      },
    },
    title: {
      type: String,
      trim: true,
      maxlength: [
        LIMITS.maxReviewTitleLength,
        `Review title cannot exceed ${LIMITS.maxReviewTitleLength} characters`,
      ],
      default: "",
    },
    comment: {
      type: String,
      required: [true, "Review comment is required"],
      trim: true,
      minlength: [
        LIMITS.minReviewCommentLength,
        `Comment must be at least ${LIMITS.minReviewCommentLength} characters`,
      ],
      maxlength: [
        LIMITS.maxReviewCommentLength,
        `Comment cannot exceed ${LIMITS.maxReviewCommentLength} characters`,
      ],
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTIONS.reviews,
  }
)

// Indexes — strictly one review per delivered order.
reviewSchema.index(
  { orderId: 1 },
  { unique: true, name: "reviews_order_unique" }
)
reviewSchema.index(
  { sellerId: 1, createdAt: -1 },
  { name: "reviews_seller_created_idx" }
)
reviewSchema.index(
  { listingId: 1, createdAt: -1 },
  { name: "reviews_listing_created_idx" }
)
reviewSchema.index(
  { reviewerId: 1, createdAt: -1 },
  { name: "reviews_reviewer_created_idx" }
)

export const ReviewModel: Model<IReview> =
  (mongoose.models.Review as Model<IReview> | undefined) ??
  mongoose.model<IReview>("Review", reviewSchema)
