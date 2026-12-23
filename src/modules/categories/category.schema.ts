import { z } from "zod"

import { LIMITS } from "../../config/constants.js"
import { optionalHttpsUrlSchema } from "../../lib/validation.js"

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(LIMITS.maxCategoryNameLength),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(80)
    .optional(),
  description: z
    .string()
    .trim()
    .max(LIMITS.maxCategoryDescriptionLength)
    .optional(),
  image: optionalHttpsUrlSchema.optional(),
  isActive: z.boolean().optional(),
})

export const updateCategorySchema = createCategorySchema.partial()

export type CreateCategoryInput = z.infer<typeof createCategorySchema>
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>
