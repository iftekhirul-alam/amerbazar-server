import { Router } from "express"

import {
  idParamSchema,
  listingIdParamSchema,
  sellerIdParamSchema,
} from "../../lib/params.js"
import { requireAuth } from "../../middlewares/auth.middleware.js"
import { validate } from "../../middlewares/validate.middleware.js"
import { asyncHandler } from "../../utils/async-handler.js"
import { reviewController } from "./review.controller.js"
import { createReviewBodySchema } from "./review.schema.js"

export const reviewRoutes = Router()

reviewRoutes.get(
  "/seller/:sellerId",
  validate(sellerIdParamSchema, "params"),
  asyncHandler(reviewController.listBySeller)
)
reviewRoutes.get(
  "/listing/:listingId",
  validate(listingIdParamSchema, "params"),
  asyncHandler(reviewController.listByListing)
)
reviewRoutes.post(
  "/",
  requireAuth,
  validate(createReviewBodySchema),
  asyncHandler(reviewController.create)
)
reviewRoutes.delete(
  "/:id",
  requireAuth,
  validate(idParamSchema, "params"),
  asyncHandler(reviewController.remove)
)
