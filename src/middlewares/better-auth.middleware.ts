import { fromNodeHeaders } from "better-auth/node"
import type { RequestHandler } from "express"
import { createLocalJWKSet, type JSONWebKeySet, jwtVerify } from "jose"
import { Types } from "mongoose"

import type { SellerStatus, UserRole } from "../config/constants.js"
import { getAuth, type AuthInstance } from "../config/auth.js"
import { env } from "../config/env.js"
import { UserModel } from "../modules/users/user.model.js"

let cachedJwksSet: ReturnType<typeof createLocalJWKSet> | null = null
let cachedJwksAt = 0
const JWKS_CACHE_MS = 5 * 60_000

export function clearJwksCache() {
  cachedJwksSet = null
  cachedJwksAt = 0
}

async function verifyBearerToken(
  auth: AuthInstance,
  token: string
): Promise<string | null> {
  try {
    if (!cachedJwksSet || Date.now() - cachedJwksAt > JWKS_CACHE_MS) {
      const jwks = (await auth.api.getJwks()) as JSONWebKeySet
      cachedJwksSet = createLocalJWKSet(jwks)
      cachedJwksAt = Date.now()
    }

    const { payload } = await jwtVerify(token, cachedJwksSet, {
      issuer: env.betterAuthUrl,
      audience: env.betterAuthUrl,
    })

    const candidate =
      typeof payload.sub === "string"
        ? payload.sub
        : typeof payload.id === "string"
          ? payload.id
          : null

    return candidate && Types.ObjectId.isValid(candidate) ? candidate : null
  } catch {
    // Key rotation retry once if cache might be stale
    try {
      const jwks = (await auth.api.getJwks()) as JSONWebKeySet
      cachedJwksSet = createLocalJWKSet(jwks)
      cachedJwksAt = Date.now()
      const { payload } = await jwtVerify(token, cachedJwksSet, {
        issuer: env.betterAuthUrl,
        audience: env.betterAuthUrl,
      })
      const candidate =
        typeof payload.sub === "string"
          ? payload.sub
          : typeof payload.id === "string"
            ? payload.id
            : null
      return candidate && Types.ObjectId.isValid(candidate) ? candidate : null
    } catch {
      return null
    }
  }
}

async function loadFreshUser(userId: string) {
  if (!Types.ObjectId.isValid(userId)) return null
  const doc = await UserModel.findById(userId)
    .select("role sellerStatus isBanned email name")
    .lean()
    .exec()

  if (!doc) return null

  const role: UserRole =
    doc.role === "admin" || doc.role === "seller" ? doc.role : "user"
  const sellerStatus: SellerStatus =
    doc.sellerStatus === "pending" ||
    doc.sellerStatus === "approved" ||
    doc.sellerStatus === "rejected"
      ? doc.sellerStatus
      : "none"

  return {
    id: String(doc._id),
    role,
    sellerStatus,
    isBanned: Boolean(doc.isBanned),
    email: doc.email,
    name: doc.name,
  }
}

/**
 * Resolves the authenticated user from either:
 * 1. `Authorization: Bearer <jwt>` verified against Better Auth JWKS (`jose`), or
 * 2. Better Auth session cookie (`auth.api.getSession`).
 *
 * Always re-reads `role`, `sellerStatus`, and `isBanned` from MongoDB so admin
 * bans, demotions, and seller approvals take effect immediately without stale JWTs.
 */
export function createBetterAuthMiddleware(authOverride?: AuthInstance): RequestHandler {
  return async (req, _res, next) => {
    try {
      const auth = authOverride ?? getAuth()
      let userId: string | null = null

      const authHeader = req.header("authorization")
      if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
        const token = authHeader.slice(7).trim()
        if (token) {
          userId = await verifyBearerToken(auth, token)
        }
      }

      if (!userId) {
        const session = await auth.api
          .getSession({ headers: fromNodeHeaders(req.headers) })
          .catch(() => null)
        if (session?.user?.id) {
          userId = session.user.id
        }
      }

      if (userId) {
        const fresh = await loadFreshUser(userId)
        if (fresh) {
          req.user = fresh
        }
      }

      next()
    } catch (error) {
      next(error)
    }
  }
}
