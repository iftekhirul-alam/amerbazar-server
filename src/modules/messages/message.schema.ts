import { z } from "zod"

import { objectIdSchema } from "../../lib/object-id.js"

export const startConversationBodySchema = z.object({
  listingId: objectIdSchema,
  orderId: objectIdSchema.optional(),
  initialMessage: z.string().trim().min(1).max(1000).optional(),
})

export const sendMessageBodySchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(1000, "Message cannot exceed 1000 characters"),
})

export type StartConversationBodyInput = z.infer<
  typeof startConversationBodySchema
>
export type SendMessageBodyInput = z.infer<typeof sendMessageBodySchema>
