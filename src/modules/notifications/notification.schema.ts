import { z } from "zod"

import { paginationSchema } from "../../lib/validation.js"

export const listNotificationsQuerySchema = paginationSchema.extend({
  unreadOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
})

export type ListNotificationsQueryInput = z.infer<
  typeof listNotificationsQuerySchema
>
