import { z } from "zod"

import {
  DEFAULT_CURRENCY,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  SUPPORTED_CURRENCIES,
} from "../../config/constants"
import { objectIdSchema } from "../../lib/object-id"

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

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>
export type UpdatePaymentStatusInput = z.infer<typeof updatePaymentStatusSchema>
