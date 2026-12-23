import type { Request, Response } from "express"

import { HttpError } from "../../lib/http-error.js"
import { sendSuccess } from "../../lib/response.js"
import {
  getValidatedBody,
  getValidatedParams,
} from "../../middlewares/validate.middleware.js"
import type { CreateReviewBodyInput } from "./review.schema.js"
import { reviewService } from "./review.service.js"

function requireActor(req: Request) {
  if (!req.user) throw new HttpError(401, "Authentication required")
  return req.user
}

export const reviewController = {
  async create(req: Request, res: Response) {
    const buyer = requireActor(req)
    const body = getValidatedBody<CreateReviewBodyInput>(res)
    sendSuccess(res, await reviewService.create(buyer, body), 201)
  },

  async listBySeller(_req: Request, res: Response) {
    const { sellerId } = getValidatedParams<{ sellerId: string }>(res)
    sendSuccess(res, await reviewService.listBySeller(sellerId))
  },

  async listByListing(_req: Request, res: Response) {
    const { listingId } = getValidatedParams<{ listingId: string }>(res)
    sendSuccess(res, await reviewService.listByListing(listingId))
  },

  async remove(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    sendSuccess(res, await reviewService.remove(actor, id))
  },
}
