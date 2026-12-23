import { Router } from "express"

import { idParamSchema, orderIdParamSchema } from "../../lib/params.js"
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js"
import { validate } from "../../middlewares/validate.middleware.js"
import { asyncHandler } from "../../utils/async-handler.js"
import { paymentController } from "./payment.controller.js"
import {
  initiatePaymentBodySchema,
  listPaymentsQuerySchema,
  updatePaymentStatusSchema,
} from "./payment.schema.js"

export const paymentRoutes = Router()

paymentRoutes.post(
  "/initiate",
  requireAuth,
  validate(initiatePaymentBodySchema),
  asyncHandler(paymentController.initiate)
)
paymentRoutes.get(
  "/order/:orderId",
  requireAuth,
  validate(orderIdParamSchema, "params"),
  asyncHandler(paymentController.getByOrder)
)
paymentRoutes.get(
  "/",
  requireRole("admin"),
  validate(listPaymentsQuerySchema, "query"),
  asyncHandler(paymentController.listAdmin)
)
paymentRoutes.patch(
  "/:id/status",
  requireRole("admin"),
  validate(idParamSchema, "params"),
  validate(updatePaymentStatusSchema),
  asyncHandler(paymentController.updateStatus)
)
