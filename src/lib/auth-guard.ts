import { ObjectId } from "mongodb"

import { fail } from "@/lib/api"
import { auth } from "@/lib/auth"
import { env } from "@/lib/env"
import { mongoClient } from "@/lib/mongo-client"
import type { AppRole } from "@/lib/roles"

type GuardUser = {
  id: string
  name: string
  email: string
  role?: string | null
  image?: string | null
  banned?: boolean | null
}

type StoredUserDoc = {
  _id: ObjectId
  id?: string
  name: string
  email: string
  role?: string | null
  image?: string | null
  banned?: boolean | null
}

/** Turn the stored comma-separated role string into known roles. */
export function parseRoles(role: string | null | undefined): AppRole[] {
  const stored = (role ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)

  const known: AppRole[] = ["user", "seller", "admin"]
  return known.filter((value) => stored.includes(value))
}

function extractBearerJwt(request: Request): string | null {
  const header = request.headers.get("authorization")
  if (!header?.toLowerCase().startsWith("bearer ")) {
    return null
  }

  const token = header.slice(7).trim()
  return /^[^.]+\.[^.]+\.[^.]+$/.test(token) ? token : null
}

async function resolveJwtUser(token: string): Promise<GuardUser | null> {
  try {
    const verified = await auth.api.verifyJWT({ body: { token } })
    const sub = verified?.payload?.sub
    if (!sub) {
      return null
    }

    const filter = /^[a-f\d]{24}$/i.test(sub)
      ? { _id: new ObjectId(sub) }
      : { id: sub }

    const doc = await mongoClient
      .db(env.MONGODB_DB)
      .collection<StoredUserDoc>("user")
      .findOne(filter)

    if (!doc) {
      return null
    }

    return {
      id: sub,
      name: doc.name,
      email: doc.email,
      role: doc.role ?? "user",
      image: doc.image ?? null,
      banned: Boolean(doc.banned),
    }
  } catch {
    return null
  }
}

/**
 * Gate for authenticated endpoints. Supports both short-lived signed JWTs
 * (`Authorization: Bearer <jwt>`, verified via Better Auth's JWKS) and
 * Better Auth session cookies, always checking the live user record for bans
 * and current roles.
 */
export async function requireRole(request: Request, allowed: AppRole[]) {
  const jwtToken = extractBearerJwt(request)
  let user: GuardUser | null = null

  if (jwtToken) {
    user = await resolveJwtUser(jwtToken)
    if (!user) {
      return { response: fail(401, "Invalid or expired JWT token") }
    }
  } else {
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session) {
      return { response: fail(401, "You must be signed in") }
    }
    user = session.user
  }

  if (user.banned) {
    return { response: fail(403, "This account has been suspended") }
  }

  const roles = parseRoles(user.role)

  if (!roles.some((role) => allowed.includes(role))) {
    return { response: fail(403, "You do not have access to this resource") }
  }

  return { session: { user } }
}

export async function requireAdmin(request: Request) {
  return requireRole(request, ["admin"])
}

export async function requireSellerOrAdmin(request: Request) {
  return requireRole(request, ["seller", "admin"])
}
