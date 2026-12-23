import { HttpError } from "../../lib/http-error.js"
import type { AuthContextUser } from "../../types/express.js"
import { listingRepository } from "../listings/listing.repository.js"
import { orderRepository } from "../orders/order.repository.js"
import { userRepository } from "../users/user.repository.js"
import { type IReview, ReviewModel } from "./review.model.js"
import { reviewRepository } from "./review.repository.js"
import type { CreateReviewBodyInput } from "./review.schema.js"

function serializeReview(review: IReview) {
  return {
    id: String(review._id),
    orderId: String(review.orderId),
    reviewerId: String(review.reviewerId),
    sellerId: String(review.sellerId),
    listingId: String(review.listingId),
    rating: review.rating,
    title: review.title,
    comment: review.comment,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  }
}

async function syncAggregates(sellerId: string, listingId: string) {
  const [sellerAgg, listingAgg] = await Promise.all([
    reviewRepository.aggregateForSeller(sellerId),
    reviewRepository.aggregateForListing(listingId),
  ])
  await Promise.all([
    userRepository.updateRatingAggregate(
      sellerId,
      sellerAgg.ratingAverage,
      sellerAgg.ratingCount
    ),
    listingRepository.updateRatingAggregate(
      listingId,
      listingAgg.ratingAverage,
      listingAgg.ratingCount
    ),
  ])
}

export const reviewService = {
  async create(buyer: AuthContextUser, input: CreateReviewBodyInput) {
    const order = await orderRepository.findById(input.orderId)
    if (!order) throw new HttpError(404, "Order not found")

    if (String(order.buyerId) !== buyer.id) {
      throw new HttpError(403, "Only the buyer of this order may submit a review")
    }
    if (order.status !== "delivered") {
      throw new HttpError(409, "Reviews can only be submitted after delivery")
    }

    const review = await reviewRepository.create({
      orderId: String(order._id),
      reviewerId: buyer.id,
      sellerId: String(order.sellerId),
      listingId: String(order.listingId),
      rating: input.rating,
      title: input.title,
      comment: input.comment,
    })

    await syncAggregates(String(order.sellerId), String(order.listingId))
    return serializeReview(review)
  },

  async listBySeller(sellerId: string) {
    const items = await reviewRepository.listBySeller(sellerId)
    return items.map(serializeReview)
  },

  async listByListing(listingId: string) {
    const items = await reviewRepository.listByListing(listingId)
    return items.map(serializeReview)
  },

  async remove(actor: AuthContextUser, reviewId: string) {
    const existing = await ReviewModel.findById(reviewId).lean<IReview>().exec()
    if (!existing) throw new HttpError(404, "Review not found")

    if (String(existing.reviewerId) !== actor.id && actor.role !== "admin") {
      throw new HttpError(403, "You do not have permission to delete this review")
    }

    await reviewRepository.deleteById(reviewId)
    await syncAggregates(String(existing.sellerId), String(existing.listingId))
    return { id: reviewId, deleted: true }
  },
}
