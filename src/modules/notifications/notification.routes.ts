import { Router } from "express"

import { idParamSchema } from "../../lib/params.js"
import { requireAuth } from "../../middlewares/auth.middleware.js"
import { validate } from "../../middlewares/validate.middleware.js"
import { asyncHandler } from "../../utils/async-handler.js"
import { notificationController } from "./notification.controller.js"
import { listNotificationsQuerySchema } from "./notification.schema.js"

export const notificationRoutes = Router()

notificationRoutes.use(requireAuth)

notificationRoutes.get(
  "/",
  validate(listNotificationsQuerySchema, "query"),
  asyncHandler(notificationController.list)
)
notificationRoutes.get(
  "/unread-count",
  asyncHandler(notificationController.unreadCount)
)
notificationRoutes.patch(
  "/read-all",
  asyncHandler(notificationController.markAllRead)
)
notificationRoutes.patch(
  "/:id/read",
  validate(idParamSchema, "params"),
  asyncHandler(notificationController.markRead)
)
notificationRoutes.delete(
  "/:id",
  validate(idParamSchema, "params"),
  asyncHandler(notificationController.remove)
)
