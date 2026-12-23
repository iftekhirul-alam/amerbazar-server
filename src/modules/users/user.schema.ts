import { z } from "zod"

import {
  LIMITS,
  SELLER_STATUSES,
  USER_ROLES,
} from "../../config/constants.js"
import { objectIdSchema } from "../../lib/object-id.js"
import { optionalHttpsUrlSchema } from "../../lib/validation.js"

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(160),
  emailVerified: z.boolean().optional(),
  image: optionalHttpsUrlSchema.nullable().optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(240).optional(),
  role: z.enum(USER_ROLES).optional(),
  sellerStatus: z.enum(SELLER_STATUSES).optional(),
  businessName: z.string().trim().max(100).optional(),
  businessDescription: z
    .string()
    .trim()
    .max(LIMITS.maxBusinessDescriptionLength)
    .optional(),
})

export const updateUserProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  image: optionalHttpsUrlSchema.nullable().optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(240).optional(),
  businessName: z.string().trim().max(100).optional(),
  businessDescription: z
    .string()
    .trim()
    .max(LIMITS.maxBusinessDescriptionLength)
    .optional(),
})

export const toggleWishlistSchema = z.object({
  listingId: objectIdSchema,
})

import { paginationSchema } from "../../lib/validation.js"

export const listUsersQuerySchema = paginationSchema.extend({
  role: z.enum(USER_ROLES).optional(),
  sellerStatus: z.enum(SELLER_STATUSES).optional(),
  isBanned: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  q: z.string().trim().max(120).optional(),
})

export const updateUserBanSchema = z.object({
  isBanned: z.boolean(),
  banReason: z.string().trim().max(300).optional(),
  bannedUntil: z.iso.datetime().nullable().optional(),
})

export const updateUserRoleSchema = z.object({
  role: z.enum(USER_ROLES),
  sellerStatus: z.enum(SELLER_STATUSES),
})

export type CreateUserInput = z.infer<typeof createUserSchema>
export type UpdateUserProfileInput = z.infer<typeof updateUserProfileSchema>
export type ListUsersQueryInput = z.infer<typeof listUsersQuerySchema>
export type UpdateUserBanInput = z.infer<typeof updateUserBanSchema>
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>
