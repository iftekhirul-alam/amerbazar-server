import { Router } from "express"

import { idParamSchema } from "../../lib/params.js"
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js"
import { validate } from "../../middlewares/validate.middleware.js"
import { asyncHandler } from "../../utils/async-handler.js"
import { sellerApplicationController } from "./seller-application.controller.js"
import {
  applySellerBodySchema,
  listSellerApplicationsQuerySchema,
  reviewSellerBodySchema,
} from "./seller-application.schema.js"

export const sellerApplicationRoutes = Router()

sellerApplicationRoutes.post(
  "/",
  requireAuth,
  validate(applySellerBodySchema),
  asyncHandler(sellerApplicationController.apply)
)
sellerApplicationRoutes.get(
  "/me",
  requireAuth,
  asyncHandler(sellerApplicationController.listMine)
)
sellerApplicationRoutes.get(
  "/",
  requireRole("admin"),
  validate(listSellerApplicationsQuerySchema, "query"),
  asyncHandler(sellerApplicationController.listAdmin)
)
sellerApplicationRoutes.patch(
  "/:id/review",
  requireRole("admin"),
  validate(idParamSchema, "params"),
  validate(reviewSellerBodySchema),
  asyncHandler(sellerApplicationController.review)
)
