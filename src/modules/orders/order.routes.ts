import { Router } from "express"

import { idParamSchema } from "../../lib/params.js"
import {
  requireApprovedSeller,
  requireAuth,
  requireRole,
} from "../../middlewares/auth.middleware.js"
import { validate } from "../../middlewares/validate.middleware.js"
import { asyncHandler } from "../../utils/async-handler.js"
import { orderController } from "./order.controller.js"
import {
  listOrdersQuerySchema,
  orderActionNoteSchema,
  placeOrderBodySchema,
} from "./order.schema.js"

export const orderRoutes = Router()

orderRoutes.post(
  "/",
  requireAuth,
  validate(placeOrderBodySchema),
  asyncHandler(orderController.placeOrder)
)

// Static routes before /:id
orderRoutes.get(
  "/me",
  requireAuth,
  validate(listOrdersQuerySchema, "query"),
  asyncHandler(orderController.listBuyer)
)
orderRoutes.get(
  "/sales",
  requireApprovedSeller,
  validate(listOrdersQuerySchema, "query"),
  asyncHandler(orderController.listSeller)
)
orderRoutes.get(
  "/admin",
  requireRole("admin"),
  validate(listOrdersQuerySchema, "query"),
  asyncHandler(orderController.listAdmin)
)

orderRoutes.get(
  "/:id",
  requireAuth,
  validate(idParamSchema, "params"),
  asyncHandler(orderController.getById)
)
orderRoutes.patch(
  "/:id/ship",
  requireAuth,
  validate(idParamSchema, "params"),
  validate(orderActionNoteSchema),
  asyncHandler(orderController.markShipped)
)
orderRoutes.patch(
  "/:id/deliver",
  requireAuth,
  validate(idParamSchema, "params"),
  validate(orderActionNoteSchema),
  asyncHandler(orderController.markDelivered)
)
orderRoutes.patch(
  "/:id/cancel",
  requireAuth,
  validate(idParamSchema, "params"),
  validate(orderActionNoteSchema),
  asyncHandler(orderController.cancel)
)
