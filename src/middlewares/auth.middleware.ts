import type { RequestHandler } from "express"

import type { UserRole } from "../config/constants.js"
import { HttpError } from "../lib/http-error.js"

/**
 * Ensures a request has an authenticated, non-banned user attached to `req.user`.
 * Better Auth / JWT verification will populate `req.user` in the auth phase;
 * until then, protected routes fail closed with 401 Unauthorized.
 */
export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.user) {
    next(new HttpError(401, "Authentication required"))
    return
  }

  if (req.user.isBanned) {
    next(new HttpError(403, "Your account has been suspended"))
    return
  }

  next()
}

export function requireRole(...allowed: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new HttpError(401, "Authentication required"))
      return
    }

    if (req.user.isBanned) {
      next(new HttpError(403, "Your account has been suspended"))
      return
    }

    if (!allowed.includes(req.user.role)) {
      next(new HttpError(403, "Insufficient permissions"))
      return
    }

    next()
  }
}

/**
 * Allows approved sellers (or admins) to create/manage marketplace listings.
 */
export const requireApprovedSeller: RequestHandler = (req, _res, next) => {
  if (!req.user) {
    next(new HttpError(401, "Authentication required"))
    return
  }

  if (req.user.isBanned) {
    next(new HttpError(403, "Your account has been suspended"))
    return
  }

  if (req.user.role === "admin") {
    next()
    return
  }

  if (req.user.role !== "seller" || req.user.sellerStatus !== "approved") {
    next(
      new HttpError(
        403,
        "Only approved sellers may perform this action"
      )
    )
    return
  }

  next()
}
