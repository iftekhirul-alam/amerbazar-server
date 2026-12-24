import { z } from "zod"

export const assistantMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(1500),
})

export const assistantChatBodySchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(1000, "Message cannot exceed 1000 characters"),
  history: z.array(assistantMessageSchema).max(10).optional().default([]),
})

export type AssistantMessageInput = z.infer<typeof assistantMessageSchema>
export type AssistantChatBodyInput = z.infer<typeof assistantChatBodySchema>
