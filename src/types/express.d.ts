import type { Request } from "express"

import type { SellerStatus, UserRole } from "../config/constants.js"

export interface AuthContextUser {
  id: string
  role: UserRole
  sellerStatus: SellerStatus
  isBanned: boolean
  email?: string
  name?: string
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthContextUser
      /** Raw unmodified request body captured for webhook HMAC verification. */
      rawBody?: Buffer
    }
  }
}

export function getAuthUser(req: Request): AuthContextUser | undefined {
  return req.user
}
