import { Router } from "express"

import { idParamSchema, listingIdParamSchema } from "../../lib/params.js"
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js"
import { validate } from "../../middlewares/validate.middleware.js"
import { asyncHandler } from "../../utils/async-handler.js"
import { userController } from "./user.controller.js"
import {
  listUsersQuerySchema,
  toggleWishlistSchema,
  updateUserBanSchema,
  updateUserProfileSchema,
  updateUserRoleSchema,
} from "./user.schema.js"

export const userRoutes = Router()

// Authenticated self routes
userRoutes.get("/me", requireAuth, asyncHandler(userController.getMe))
userRoutes.patch(
  "/me",
  requireAuth,
  validate(updateUserProfileSchema),
  asyncHandler(userController.updateMe)
)
userRoutes.get(
  "/me/wishlist",
  requireAuth,
  asyncHandler(userController.getWishlist)
)
userRoutes.post(
  "/me/wishlist",
  requireAuth,
  validate(toggleWishlistSchema),
  asyncHandler(userController.addToWishlist)
)
userRoutes.delete(
  "/me/wishlist/:listingId",
  requireAuth,
  validate(listingIdParamSchema, "params"),
  asyncHandler(userController.removeFromWishlist)
)

// Admin management routes
userRoutes.get(
  "/",
  requireRole("admin"),
  validate(listUsersQuerySchema, "query"),
  asyncHandler(userController.listAdmin)
)
userRoutes.patch(
  "/:id/ban",
  requireRole("admin"),
  validate(idParamSchema, "params"),
  validate(updateUserBanSchema),
  asyncHandler(userController.updateBan)
)
userRoutes.patch(
  "/:id/role",
  requireRole("admin"),
  validate(idParamSchema, "params"),
  validate(updateUserRoleSchema),
  asyncHandler(userController.updateRole)
)

// Public seller/member profile
userRoutes.get(
  "/:id",
  validate(idParamSchema, "params"),
  asyncHandler(userController.getPublicProfile)
)
