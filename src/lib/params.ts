import { z } from "zod"

import { objectIdSchema } from "../lib/object-id.js"

export const idParamSchema = z.object({
  id: objectIdSchema,
})

export const slugParamSchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(120),
})

export const orderIdParamSchema = z.object({
  orderId: objectIdSchema,
})

export const listingIdParamSchema = z.object({
  listingId: objectIdSchema,
})

export const sellerIdParamSchema = z.object({
  sellerId: objectIdSchema,
})
