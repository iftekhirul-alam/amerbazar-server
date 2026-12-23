import type { Types } from "mongoose"

import { HttpError } from "../../lib/http-error.js"
import { toObjectId } from "../../lib/object-id.js"
import { type IReview, ReviewModel } from "./review.model.js"
import { type CreateReviewInput, createReviewSchema } from "./review.schema.js"

export const reviewRepository = {
  async create(input: CreateReviewInput): Promise<IReview> {
    const data = createReviewSchema.parse(input)
    if (data.reviewerId === data.sellerId) {
      throw new HttpError(400, "Sellers cannot review their own listing")
    }

    const doc = await ReviewModel.create({
      orderId: toObjectId(data.orderId, "orderId"),
      reviewerId: toObjectId(data.reviewerId, "reviewerId"),
      sellerId: toObjectId(data.sellerId, "sellerId"),
      listingId: toObjectId(data.listingId, "listingId"),
      rating: data.rating,
      title: data.title ?? "",
      comment: data.comment,
    })
    return doc.toObject()
  },

  async findByOrderId(
    orderId: string | Types.ObjectId
  ): Promise<IReview | null> {
    return ReviewModel.findOne({ orderId: toObjectId(orderId, "orderId") })
      .lean<IReview>()
      .exec()
  },

  async listBySeller(sellerId: string | Types.ObjectId): Promise<IReview[]> {
    return ReviewModel.find({ sellerId: toObjectId(sellerId, "sellerId") })
      .sort({ createdAt: -1 })
      .lean<IReview[]>()
      .exec()
  },

  async listByListing(listingId: string | Types.ObjectId): Promise<IReview[]> {
    return ReviewModel.find({ listingId: toObjectId(listingId, "listingId") })
      .sort({ createdAt: -1 })
      .lean<IReview[]>()
      .exec()
  },

  async aggregateForSeller(
    sellerId: string | Types.ObjectId
  ): Promise<{ ratingAverage: number; ratingCount: number }> {
    const rows = await ReviewModel.aggregate<{
      _id: null
      ratingAverage: number
      ratingCount: number
    }>([
      { $match: { sellerId: toObjectId(sellerId, "sellerId") } },
      {
        $group: {
          _id: null,
          ratingAverage: { $avg: "$rating" },
          ratingCount: { $sum: 1 },
        },
      },
    ]).exec()

    const first = rows[0]
    return first
      ? {
          ratingAverage: Math.round(first.ratingAverage * 10) / 10,
          ratingCount: first.ratingCount,
        }
      : { ratingAverage: 0, ratingCount: 0 }
  },

  async aggregateForListing(
    listingId: string | Types.ObjectId
  ): Promise<{ ratingAverage: number; ratingCount: number }> {
    const rows = await ReviewModel.aggregate<{
      _id: null
      ratingAverage: number
      ratingCount: number
    }>([
      { $match: { listingId: toObjectId(listingId, "listingId") } },
      {
        $group: {
          _id: null,
          ratingAverage: { $avg: "$rating" },
          ratingCount: { $sum: 1 },
        },
      },
    ]).exec()

    const first = rows[0]
    return first
      ? {
          ratingAverage: Math.round(first.ratingAverage * 10) / 10,
          ratingCount: first.ratingCount,
        }
      : { ratingAverage: 0, ratingCount: 0 }
  },

  async deleteById(id: string | Types.ObjectId): Promise<boolean> {
    const result = await ReviewModel.findByIdAndDelete(
      toObjectId(id, "reviewId")
    ).exec()
    return result !== null
  },
}
