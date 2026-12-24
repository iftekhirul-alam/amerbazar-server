import type { Request, Response } from "express"

import { HttpError } from "../../lib/http-error.js"
import { sendSuccess } from "../../lib/response.js"
import {
  getValidatedBody,
  getValidatedParams,
} from "../../middlewares/validate.middleware.js"
import type {
  SendMessageBodyInput,
  StartConversationBodyInput,
} from "./message.schema.js"
import { messageService } from "./message.service.js"

function requireActor(req: Request) {
  if (!req.user) throw new HttpError(401, "Authentication required")
  return req.user
}

export const messageController = {
  async listConversations(req: Request, res: Response) {
    const actor = requireActor(req)
    sendSuccess(res, await messageService.listConversations(actor))
  },

  async startConversation(req: Request, res: Response) {
    const actor = requireActor(req)
    const body = getValidatedBody<StartConversationBodyInput>(res)
    sendSuccess(
      res,
      await messageService.startOrGetConversation(actor, body),
      201
    )
  },

  async getConversation(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    sendSuccess(res, await messageService.getConversationDetail(actor, id))
  },

  async sendMessage(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const body = getValidatedBody<SendMessageBodyInput>(res)
    sendSuccess(res, await messageService.sendMessage(actor, id, body), 201)
  },

  async markRead(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    sendSuccess(res, await messageService.markRead(actor, id))
  },

  async unreadCount(req: Request, res: Response) {
    const actor = requireActor(req)
    sendSuccess(res, await messageService.getUnreadCount(actor))
  },
}
