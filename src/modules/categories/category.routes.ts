import { Router } from "express"

import { idParamSchema, slugParamSchema } from "../../lib/params.js"
import { requireRole } from "../../middlewares/auth.middleware.js"
import { validate } from "../../middlewares/validate.middleware.js"
import { asyncHandler } from "../../utils/async-handler.js"
import { categoryController } from "./category.controller.js"
import {
  createCategorySchema,
  updateCategorySchema,
} from "./category.schema.js"

export const categoryRoutes = Router()

// Public reads
categoryRoutes.get("/", asyncHandler(categoryController.list))
categoryRoutes.get(
  "/:slug",
  validate(slugParamSchema, "params"),
  asyncHandler(categoryController.getBySlug)
)

// Admin management
categoryRoutes.post(
  "/",
  requireRole("admin"),
  validate(createCategorySchema),
  asyncHandler(categoryController.create)
)
categoryRoutes.patch(
  "/:id",
  requireRole("admin"),
  validate(idParamSchema, "params"),
  validate(updateCategorySchema),
  asyncHandler(categoryController.update)
)
categoryRoutes.delete(
  "/:id",
  requireRole("admin"),
  validate(idParamSchema, "params"),
  asyncHandler(categoryController.remove)
)
