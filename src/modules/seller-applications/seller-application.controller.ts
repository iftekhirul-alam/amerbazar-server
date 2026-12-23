import type { Request, Response } from "express"

import { HttpError } from "../../lib/http-error.js"
import { sendPaginated, sendSuccess } from "../../lib/response.js"
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from "../../middlewares/validate.middleware.js"
import type {
  ApplySellerBodyInput,
  ListSellerApplicationsQueryInput,
  ReviewSellerBodyInput,
} from "./seller-application.schema.js"
import { sellerApplicationService } from "./seller-application.service.js"

function requireActor(req: Request) {
  if (!req.user) throw new HttpError(401, "Authentication required")
  return req.user
}

export const sellerApplicationController = {
  async apply(req: Request, res: Response) {
    const applicant = requireActor(req)
    const body = getValidatedBody<ApplySellerBodyInput>(res)
    sendSuccess(res, await sellerApplicationService.apply(applicant, body), 201)
  },

  async listMine(req: Request, res: Response) {
    const applicant = requireActor(req)
    sendSuccess(res, await sellerApplicationService.listMine(applicant.id))
  },

  async listAdmin(_req: Request, res: Response) {
    const query = getValidatedQuery<ListSellerApplicationsQueryInput>(res)
    const result = await sellerApplicationService.listAdmin(query)
    sendPaginated(res, result.items, result.meta)
  },

  async review(req: Request, res: Response) {
    const admin = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const body = getValidatedBody<ReviewSellerBodyInput>(res)
    sendSuccess(
      res,
      await sellerApplicationService.review(admin.id, id, body)
    )
  },
}
