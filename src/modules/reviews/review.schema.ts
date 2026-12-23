import { z } from "zod"

import { LIMITS } from "../../config/constants"
import { objectIdSchema } from "../../lib/object-id"

export const createReviewSchema = z.object({
  orderId: objectIdSchema,
  reviewerId: objectIdSchema,
  sellerId: objectIdSchema,
  listingId: objectIdSchema,
  rating: z
    .number()
    .int()
    .min(LIMITS.minReviewRating)
    .max(LIMITS.maxReviewRating),
  title: z.string().trim().max(LIMITS.maxReviewTitleLength).optional(),
  comment: z
    .string()
    .trim()
    .min(LIMITS.minReviewCommentLength)
    .max(LIMITS.maxReviewCommentLength),
})

export const createReviewBodySchema = z.object({
  orderId: objectIdSchema,
  rating: z
    .number()
    .int()
    .min(LIMITS.minReviewRating)
    .max(LIMITS.maxReviewRating),
  title: z.string().trim().max(LIMITS.maxReviewTitleLength).optional(),
  comment: z
    .string()
    .trim()
    .min(LIMITS.minReviewCommentLength)
    .max(LIMITS.maxReviewCommentLength),
})

export type CreateReviewInput = z.infer<typeof createReviewSchema>
export type CreateReviewBodyInput = z.infer<typeof createReviewBodySchema>
