import { z } from "zod"

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(60)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Use lowercase letters, numbers and single dashes"
  )

/** An empty string means "no image yet"; otherwise it must be an absolute URL. */
export const imageUrlSchema = z.union([z.url(), z.literal("")])

export const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Provide a valid object id")
