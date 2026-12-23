import { Router } from "express"

import { idParamSchema, slugParamSchema } from "../../lib/params.js"
import {
  requireApprovedSeller,
  requireAuth,
  requireRole,
} from "../../middlewares/auth.middleware.js"
import { validate } from "../../middlewares/validate.middleware.js"
import { asyncHandler } from "../../utils/async-handler.js"
import { listingController } from "./listing.controller.js"
import {
  createListingSchema,
  featureListingSchema,
  listingQuerySchema,
  moderateListingSchema,
  updateListingSchema,
} from "./listing.schema.js"

export const listingRoutes = Router()

// Static routes before /:slug
listingRoutes.get(
  "/me",
  requireAuth,
  validate(listingQuerySchema, "query"),
  asyncHandler(listingController.listMine)
)
listingRoutes.get(
  "/admin",
  requireRole("admin"),
  validate(listingQuerySchema, "query"),
  asyncHandler(listingController.listAdmin)
)

// Public catalog
listingRoutes.get(
  "/",
  validate(listingQuerySchema, "query"),
  asyncHandler(listingController.listPublic)
)
listingRoutes.get(
  "/:slug",
  validate(slugParamSchema, "params"),
  asyncHandler(listingController.getBySlug)
)

// Seller / owner CRUD
listingRoutes.post(
  "/",
  requireApprovedSeller,
  validate(createListingSchema),
  asyncHandler(listingController.create)
)
listingRoutes.patch(
  "/:id",
  requireAuth,
  validate(idParamSchema, "params"),
  validate(updateListingSchema),
  asyncHandler(listingController.update)
)
listingRoutes.delete(
  "/:id",
  requireAuth,
  validate(idParamSchema, "params"),
  asyncHandler(listingController.remove)
)

// Admin moderation
listingRoutes.patch(
  "/:id/moderate",
  requireRole("admin"),
  validate(idParamSchema, "params"),
  validate(moderateListingSchema),
  asyncHandler(listingController.moderate)
)
listingRoutes.patch(
  "/:id/feature",
  requireRole("admin"),
  validate(idParamSchema, "params"),
  validate(featureListingSchema),
  asyncHandler(listingController.setFeatured)
)
