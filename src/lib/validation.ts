import { z } from "zod"

export const httpsUrlSchema = z
  .string()
  .trim()
  .url("Must be a valid URL")
  .refine(
    (value) => value.startsWith("https://"),
    "URL must use the https:// protocol"
  )

export const optionalHttpsUrlSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || /^https:\/\/\S+$/i.test(value),
    "URL must be empty or start with https://"
  )

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
})

export function slugifyText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
}
