import { z } from "zod"

import {
  DEFAULT_CURRENCY,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  SUPPORTED_CURRENCIES,
} from "../../config/constants.js"
import { objectIdSchema } from "../../lib/object-id.js"
import { paginationSchema } from "../../lib/validation.js"

export const createPaymentSchema = z.object({
  orderId: objectIdSchema,
  transactionId: z.string().trim().min(3).max(160),
  amount: z.number().min(0),
  currency: z.enum(SUPPORTED_CURRENCIES).default(DEFAULT_CURRENCY),
  method: z.enum(PAYMENT_METHODS),
})

export const updatePaymentStatusSchema = z.object({
  status: z.enum(PAYMENT_STATUSES),
  gatewayResponse: z.record(z.string(), z.unknown()).optional(),
})

export const initiatePaymentBodySchema = z.object({
  orderId: objectIdSchema,
  method: z.enum(PAYMENT_METHODS),
})

export const stripeCheckoutBodySchema = z.object({
  orderId: objectIdSchema,
})

export const stripeVerifyBodySchema = z.object({
  sessionId: z.string().trim().min(5).max(200),
  orderId: objectIdSchema.optional(),
})

export const refundPaymentBodySchema = z.object({
  reason: z.string().trim().min(5).max(400),
})

export const listPaymentsQuerySchema = paginationSchema.extend({
  status: z.enum(PAYMENT_STATUSES).optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
})

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>
export type InitiatePaymentBodyInput = z.infer<typeof initiatePaymentBodySchema>
export type StripeCheckoutBodyInput = z.infer<typeof stripeCheckoutBodySchema>
export type StripeVerifyBodyInput = z.infer<typeof stripeVerifyBodySchema>
export type RefundPaymentBodyInput = z.infer<typeof refundPaymentBodySchema>
export type ListPaymentsQueryInput = z.infer<typeof listPaymentsQuerySchema>
export type UpdatePaymentStatusInput = z.infer<typeof updatePaymentStatusSchema>
