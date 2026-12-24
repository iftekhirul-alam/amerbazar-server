import { Router } from "express"

import { idParamSchema } from "../../lib/params.js"
import { requireAuth } from "../../middlewares/auth.middleware.js"
import { validate } from "../../middlewares/validate.middleware.js"
import { asyncHandler } from "../../utils/async-handler.js"
import { messageController } from "./message.controller.js"
import {
  sendMessageBodySchema,
  startConversationBodySchema,
} from "./message.schema.js"

export const messageRoutes = Router()

messageRoutes.use(requireAuth)

messageRoutes.get(
  "/unread-count",
  asyncHandler(messageController.unreadCount)
)
messageRoutes.get(
  "/conversations",
  asyncHandler(messageController.listConversations)
)
messageRoutes.post(
  "/conversations",
  validate(startConversationBodySchema),
  asyncHandler(messageController.startConversation)
)
messageRoutes.get(
  "/conversations/:id",
  validate(idParamSchema, "params"),
  asyncHandler(messageController.getConversation)
)
messageRoutes.post(
  "/conversations/:id/messages",
  validate(idParamSchema, "params"),
  validate(sendMessageBodySchema),
  asyncHandler(messageController.sendMessage)
)
messageRoutes.patch(
  "/conversations/:id/read",
  validate(idParamSchema, "params"),
  asyncHandler(messageController.markRead)
)
