import type { Request, Response } from "express"

import { HttpError } from "../../lib/http-error.js"
import { sendSuccess } from "../../lib/response.js"
import {
  getValidatedParams,
  getValidatedQuery,
} from "../../middlewares/validate.middleware.js"
import type { ListNotificationsQueryInput } from "./notification.schema.js"
import { notificationService } from "./notification.service.js"

function requireActor(req: Request) {
  if (!req.user) throw new HttpError(401, "Authentication required")
  return req.user
}

export const notificationController = {
  async list(req: Request, res: Response) {
    const actor = requireActor(req)
    const query = getValidatedQuery<ListNotificationsQueryInput>(res)
    const result = await notificationService.listForUser(actor.id, query)
    res.status(200).json({
      data: result.items,
      meta: result.meta,
      unreadCount: result.unreadCount,
    })
  },

  async unreadCount(req: Request, res: Response) {
    const actor = requireActor(req)
    sendSuccess(res, await notificationService.getUnreadCount(actor.id))
  },

  async markRead(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    sendSuccess(res, await notificationService.markRead(actor.id, id))
  },

  async markAllRead(req: Request, res: Response) {
    const actor = requireActor(req)
    sendSuccess(res, await notificationService.markAllRead(actor.id))
  },

  async remove(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    sendSuccess(res, await notificationService.remove(actor.id, id))
  },
}
