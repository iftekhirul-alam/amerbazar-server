import type { Request, Response } from "express"

import { HttpError } from "../../lib/http-error.js"
import { sendPaginated, sendSuccess } from "../../lib/response.js"
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from "../../middlewares/validate.middleware.js"
import type {
  InitiatePaymentBodyInput,
  ListPaymentsQueryInput,
  UpdatePaymentStatusInput,
} from "./payment.schema.js"
import { paymentService } from "./payment.service.js"

function requireActor(req: Request) {
  if (!req.user) throw new HttpError(401, "Authentication required")
  return req.user
}

export const paymentController = {
  async initiate(req: Request, res: Response) {
    const buyer = requireActor(req)
    const body = getValidatedBody<InitiatePaymentBodyInput>(res)
    sendSuccess(res, await paymentService.initiate(buyer, body), 201)
  },

  async getByOrder(req: Request, res: Response) {
    const actor = requireActor(req)
    const { orderId } = getValidatedParams<{ orderId: string }>(res)
    sendSuccess(res, await paymentService.getByOrder(actor, orderId))
  },

  async listAdmin(_req: Request, res: Response) {
    const query = getValidatedQuery<ListPaymentsQueryInput>(res)
    const result = await paymentService.listAdmin(query)
    sendPaginated(res, result.items, result.meta)
  },

  async updateStatus(req: Request, res: Response) {
    const admin = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const body = getValidatedBody<UpdatePaymentStatusInput>(res)
    sendSuccess(res, await paymentService.updateStatus(admin.id, id, body))
  },
}
