import { Router, type NextFunction, type Request, type Response } from "express"

import { HttpError } from "../../lib/http-error.js"
import { validate } from "../../middlewares/validate.middleware.js"
import { asyncHandler } from "../../utils/async-handler.js"
import { assistantController } from "./assistant.controller.js"
import { assistantChatBodySchema } from "./assistant.schema.js"

const RATE_WINDOW_MS = 60_000
const RATE_MAX_REQUESTS = 20
const buckets = new Map<string, { count: number; resetAt: number }>()

function rateLimitAssistant(req: Request, _res: Response, next: NextFunction) {
  const key = req.user?.id || req.ip || "anonymous"
  const now = Date.now()
  const entry = buckets.get(key)

  if (!entry || now >= entry.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS })
    next()
    return
  }

  if (entry.count >= RATE_MAX_REQUESTS) {
    next(
      new HttpError(
        429,
        "Too many assistant requests. Please wait a moment and try again."
      )
    )
    return
  }

  entry.count += 1
  next()
}

export const assistantRoutes = Router()

assistantRoutes.post(
  "/chat",
  rateLimitAssistant,
  validate(assistantChatBodySchema),
  asyncHandler(assistantController.chat)
)
