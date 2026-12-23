import { Router } from "express"

import {
  idParamSchema,
  listingIdParamSchema,
  sellerIdParamSchema,
} from "../../lib/params"
import { requireAuth } from "../../middlewares/auth.middleware"
import { validate } from "../../middlewares/validate.middleware"
import { asyncHandler } from "../../utils/async-handler"
import { reviewController } from "./review.controller"
import { createReviewBodySchema } from "./review.schema"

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
