import { z } from "zod"

import { LIMITS, SELLER_APPLICATION_STATUSES } from "../../config/constants.js"
import { objectIdSchema } from "../../lib/object-id.js"

export const createSellerApplicationSchema = z.object({
  userId: objectIdSchema,
  businessName: z.string().trim().min(2).max(100),
  businessDescription: z
    .string()
    .trim()
    .min(10)
    .max(LIMITS.maxBusinessDescriptionLength),
  nidOrDocument: z.string().trim().max(500).optional(),
})

export const reviewSellerApplicationSchema = z.object({
  status: z.enum(["approved", "rejected"] as const),
  reviewedBy: objectIdSchema,
  rejectionReason: z.string().trim().max(400).optional(),
})

export const listSellerApplicationsSchema = z.object({
  status: z.enum(SELLER_APPLICATION_STATUSES).optional(),
})

import { paginationSchema } from "../../lib/validation.js"

export const applySellerBodySchema = z.object({
  businessName: z.string().trim().min(2).max(100),
  businessDescription: z
    .string()
    .trim()
    .min(10)
    .max(LIMITS.maxBusinessDescriptionLength),
  nidOrDocument: z.string().trim().max(500).optional(),
})

export const reviewSellerBodySchema = z.object({
  status: z.enum(["approved", "rejected"] as const),
  rejectionReason: z.string().trim().max(400).optional(),
})

export const listSellerApplicationsQuerySchema = paginationSchema.extend({
  status: z.enum(SELLER_APPLICATION_STATUSES).optional(),
})

export type CreateSellerApplicationInput = z.infer<
  typeof createSellerApplicationSchema
>
export type ApplySellerBodyInput = z.infer<typeof applySellerBodySchema>
export type ReviewSellerBodyInput = z.infer<typeof reviewSellerBodySchema>
export type ListSellerApplicationsQueryInput = z.infer<
  typeof listSellerApplicationsQuerySchema
>
export type ReviewSellerApplicationInput = z.infer<
  typeof reviewSellerApplicationSchema
>
