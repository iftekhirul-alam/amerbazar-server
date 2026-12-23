import { z } from "zod"

import {
  DEFAULT_CURRENCY,
  LISTING_CONDITIONS,
  ORDER_STATUSES,
  SUPPORTED_CURRENCIES,
} from "../../config/constants.js"
import { objectIdSchema } from "../../lib/object-id.js"
import { httpsUrlSchema } from "../../lib/validation.js"

export const shippingAddressSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(6).max(30),
  street: z.string().trim().min(4).max(200),
  city: z.string().trim().min(2).max(80),
  area: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().max(20).optional(),
})

export const createOrderSchema = z.object({
  buyerId: objectIdSchema,
  sellerId: objectIdSchema,
  listingId: objectIdSchema,
  listingSnapshot: z.object({
    title: z.string().trim().min(3).max(120),
    image: httpsUrlSchema,
    price: z.number().min(0),
    condition: z.enum(LISTING_CONDITIONS),
  }),
  amount: z.number().min(0),
  currency: z.enum(SUPPORTED_CURRENCIES).default(DEFAULT_CURRENCY),
  shippingAddress: shippingAddressSchema,
  orderNumber: z.string().trim().min(4).max(40).optional(),
})

export const transitionOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  by: objectIdSchema.optional(),
  note: z.string().trim().max(300).optional(),
})

import { ORDER_PAYMENT_STATUSES } from "../../config/constants.js"
import { paginationSchema } from "../../lib/validation.js"

export const placeOrderBodySchema = z.object({
  listingId: objectIdSchema,
  shippingAddress: shippingAddressSchema,
})

export const listOrdersQuerySchema = paginationSchema.extend({
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z.enum(ORDER_PAYMENT_STATUSES).optional(),
})

export const orderActionNoteSchema = z.object({
  note: z.string().trim().max(300).optional(),
})

export type CreateOrderInput = z.infer<typeof createOrderSchema>
export type PlaceOrderBodyInput = z.infer<typeof placeOrderBodySchema>
export type ListOrdersQueryInput = z.infer<typeof listOrdersQuerySchema>
export type TransitionOrderStatusInput = z.infer<
  typeof transitionOrderStatusSchema
>
