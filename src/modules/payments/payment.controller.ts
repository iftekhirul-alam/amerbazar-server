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
  RefundPaymentBodyInput,
  StripeCheckoutBodyInput,
  StripeVerifyBodyInput,
  UpdatePaymentStatusInput,
} from "./payment.schema.js"
import { paymentService } from "./payment.service.js"

function requireActor(req: Request) {
  if (!req.user) throw new HttpError(401, "Authentication required")
  return req.user
}

export const paymentController = {
  async initStripeCheckout(req: Request, res: Response) {
    const buyer = requireActor(req)
    const { orderId } = getValidatedBody<StripeCheckoutBodyInput>(res)
    sendSuccess(
      res,
      await paymentService.initStripeCheckout(buyer, orderId),
      201
    )
  },

  async verifyStripeSession(req: Request, res: Response) {
    const actor = requireActor(req)
    const body = getValidatedBody<StripeVerifyBodyInput>(res)
    sendSuccess(res, await paymentService.verifyStripeSession(actor, body))
  },

  async stripeWebhook(req: Request, res: Response) {
    const signature = req.header("stripe-signature") ?? ""
    sendSuccess(
      res,
      await paymentService.handleStripeWebhook(req.rawBody, signature)
    )
  },

  async refund(req: Request, res: Response) {
    const admin = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const body = getValidatedBody<RefundPaymentBodyInput>(res)
    sendSuccess(res, await paymentService.refund(admin.id, id, body))
  },

  async initiate(req: Request, res: Response) {
    const buyer = requireActor(req)
    const body = getValidatedBody<InitiatePaymentBodyInput>(res)
    sendSuccess(res, await paymentService.initiate(buyer, body), 201)
  },

  async listMe(req: Request, res: Response) {
    const buyer = requireActor(req)
    const query = getValidatedQuery<ListPaymentsQueryInput>(res)
    const result = await paymentService.listMyPayments(buyer.id, query)
    sendPaginated(res, result.items, result.meta)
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

  async downloadReceipt(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const { filename, buffer } = await paymentService.generateReceiptPdf(
      actor,
      id
    )
    res.setHeader("Content-Type", "application/pdf")
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`)
    res.setHeader("Content-Length", String(buffer.length))
    res.setHeader("Cache-Control", "no-store")
    res.status(200).send(buffer)
  },
}
