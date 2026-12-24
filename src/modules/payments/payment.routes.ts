import { Router } from "express"

import { idParamSchema, orderIdParamSchema } from "../../lib/params.js"
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js"
import { validate } from "../../middlewares/validate.middleware.js"
import { asyncHandler } from "../../utils/async-handler.js"
import { paymentController } from "./payment.controller.js"
import {
  initiatePaymentBodySchema,
  listPaymentsQuerySchema,
  refundPaymentBodySchema,
  stripeCheckoutBodySchema,
  stripeVerifyBodySchema,
  updatePaymentStatusSchema,
} from "./payment.schema.js"

export const paymentRoutes = Router()

// Stripe Checkout initialization, return verification, and signed webhook
paymentRoutes.post(
  "/stripe/checkout",
  requireAuth,
  validate(stripeCheckoutBodySchema),
  asyncHandler(paymentController.initStripeCheckout)
)
paymentRoutes.post(
  "/stripe/verify",
  requireAuth,
  validate(stripeVerifyBodySchema),
  asyncHandler(paymentController.verifyStripeSession)
)
paymentRoutes.post(
  "/stripe/webhook",
  asyncHandler(paymentController.stripeWebhook)
)

// Buyer payment history & generic initiation
paymentRoutes.get(
  "/me",
  requireAuth,
  validate(listPaymentsQuerySchema, "query"),
  asyncHandler(paymentController.listMe)
)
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
  "/:id/receipt",
  requireAuth,
  validate(idParamSchema, "params"),
  asyncHandler(paymentController.downloadReceipt)
)

// Admin management & refunds
paymentRoutes.get(
  "/",
  requireRole("admin"),
  validate(listPaymentsQuerySchema, "query"),
  asyncHandler(paymentController.listAdmin)
)
paymentRoutes.post(
  "/:id/refund",
  requireRole("admin"),
  validate(idParamSchema, "params"),
  validate(refundPaymentBodySchema),
  asyncHandler(paymentController.refund)
)
paymentRoutes.patch(
  "/:id/status",
  requireRole("admin"),
  validate(idParamSchema, "params"),
  validate(updatePaymentStatusSchema),
  asyncHandler(paymentController.updateStatus)
)
