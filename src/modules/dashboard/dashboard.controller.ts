import type { Request, Response } from "express"

import { HttpError } from "../../lib/http-error.js"
import { sendSuccess } from "../../lib/response.js"
import { dashboardService } from "./dashboard.service.js"

function requireActor(req: Request) {
  if (!req.user) throw new HttpError(401, "Authentication required")
  return req.user
}

export const dashboardController = {
  async buyerSummary(req: Request, res: Response) {
    const actor = requireActor(req)
    sendSuccess(res, await dashboardService.getBuyerSummary(actor.id))
  },

  async sellerSummary(req: Request, res: Response) {
    const actor = requireActor(req)
    sendSuccess(res, await dashboardService.getSellerSummary(actor.id))
  },

  async adminSummary(_req: Request, res: Response) {
    sendSuccess(res, await dashboardService.getAdminSummary())
  },
}
