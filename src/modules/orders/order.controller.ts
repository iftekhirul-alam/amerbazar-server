import type { Request, Response } from "express"

import { HttpError } from "../../lib/http-error.js"
import { sendPaginated, sendSuccess } from "../../lib/response.js"
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from "../../middlewares/validate.middleware.js"
import type {
  ListOrdersQueryInput,
  PlaceOrderBodyInput,
} from "./order.schema.js"
import { orderService } from "./order.service.js"

function requireActor(req: Request) {
  if (!req.user) throw new HttpError(401, "Authentication required")
  return req.user
}

export const orderController = {
  async placeOrder(req: Request, res: Response) {
    const buyer = requireActor(req)
    const body = getValidatedBody<PlaceOrderBodyInput>(res)
    sendSuccess(res, await orderService.placeOrder(buyer, body), 201)
  },

  async getById(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    sendSuccess(res, await orderService.getById(actor, id))
  },

  async listBuyer(req: Request, res: Response) {
    const buyer = requireActor(req)
    const query = getValidatedQuery<ListOrdersQueryInput>(res)
    const result = await orderService.listForBuyer(buyer.id, query)
    sendPaginated(res, result.items, result.meta)
  },

  async listSeller(req: Request, res: Response) {
    const seller = requireActor(req)
    const query = getValidatedQuery<ListOrdersQueryInput>(res)
    const result = await orderService.listForSeller(seller.id, query)
    sendPaginated(res, result.items, result.meta)
  },

  async listAdmin(_req: Request, res: Response) {
    const query = getValidatedQuery<ListOrdersQueryInput>(res)
    const result = await orderService.listAdmin(query)
    sendPaginated(res, result.items, result.meta)
  },

  async markShipped(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const { note } = getValidatedBody<{ note?: string }>(res)
    sendSuccess(res, await orderService.markShipped(actor, id, note))
  },

  async markDelivered(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const { note } = getValidatedBody<{ note?: string }>(res)
    sendSuccess(res, await orderService.markDelivered(actor, id, note))
  },

  async cancel(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const { note } = getValidatedBody<{ note?: string }>(res)
    sendSuccess(res, await orderService.cancel(actor, id, note))
  },
}
