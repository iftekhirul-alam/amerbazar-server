import { z } from "zod"

import {
  DEFAULT_CURRENCY,
  LIMITS,
  LISTING_CONDITIONS,
  LISTING_STATUSES,
  SUPPORTED_CURRENCIES,
} from "../../config/constants.js"
import { objectIdSchema } from "../../lib/object-id.js"
import { httpsUrlSchema, paginationSchema } from "../../lib/validation.js"

export const createListingSchema = z.object({
  title: z
    .string()
    .trim()
    .min(LIMITS.minListingTitleLength)
    .max(LIMITS.maxListingTitleLength),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(120)
    .optional(),
  description: z
    .string()
    .trim()
    .min(LIMITS.minListingDescriptionLength)
    .max(LIMITS.maxListingDescriptionLength),
  images: z
    .array(httpsUrlSchema)
    .min(LIMITS.minListingImages)
    .max(LIMITS.maxListingImages),
  price: z.number().min(0).max(LIMITS.maxListingPrice),
  currency: z.enum(SUPPORTED_CURRENCIES).default(DEFAULT_CURRENCY),
  categoryId: objectIdSchema,
  condition: z.enum(LISTING_CONDITIONS),
  location: z.string().trim().min(2).max(LIMITS.maxLocationLength),
})

export const updateListingSchema = createListingSchema
  .omit({ slug: true })
  .partial()

export const listingQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(120).optional(),
  categoryId: objectIdSchema.optional(),
  condition: z.enum(LISTING_CONDITIONS).optional(),
  status: z.enum(LISTING_STATUSES).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  location: z.string().trim().max(LIMITS.maxLocationLength).optional(),
  featured: z.coerce.boolean().optional(),
  sort: z
    .enum(["newest", "price-asc", "price-desc", "popular"])
    .default("newest"),
})

export const moderateListingSchema = z.object({
  status: z.enum(["active", "rejected"] as const),
  rejectionReason: z.string().trim().max(400).optional(),
})

export const featureListingSchema = z.object({
  isFeatured: z.boolean(),
})

export type CreateListingInput = z.infer<typeof createListingSchema>
export type UpdateListingInput = z.infer<typeof updateListingSchema>
export type ListingQueryInput = z.infer<typeof listingQuerySchema>
export type ModerateListingInput = z.infer<typeof moderateListingSchema>
export type FeatureListingInput = z.infer<typeof featureListingSchema>
