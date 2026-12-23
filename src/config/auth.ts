import { APIError, createAuthMiddleware } from "better-auth/api"
import { mongodbAdapter } from "better-auth/adapters/mongodb"
import { betterAuth } from "better-auth"
import { jwt } from "better-auth/plugins"
import { Types } from "mongoose"

import { COLLECTIONS } from "./constants.js"
import { getMongoClient } from "./db.js"
import { env } from "./env.js"
import { SellerApplicationModel } from "../modules/seller-applications/seller-application.model.js"

export const PASSWORD_MIN_LENGTH = 6
export const PASSWORD_COMPLEXITY_RULE = /^(?=.*[a-z])(?=.*[A-Z]).{6,}$/

export function validatePasswordComplexity(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  }
  if (!PASSWORD_COMPLEXITY_RULE.test(password)) {
    return "Password must include at least one uppercase and one lowercase letter."
  }
  return null
}

function buildAuthInstance() {
  const client = getMongoClient()
  const db = client.db(env.mongodbDb)
  const secret = env.betterAuthSecret

  if (!secret) {
    throw new Error(
      "BETTER_AUTH_SECRET (min 32 chars) is required when authentication is enabled."
    )
  }

  const googleEnabled = Boolean(env.googleClientId && env.googleClientSecret)

  return betterAuth({
    database: mongodbAdapter(db, { client }),
    secret,
    baseURL: env.betterAuthUrl,
    basePath: "/api/auth",
    trustedOrigins: [...env.clientOrigins, env.betterAuthUrl],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    ...(googleEnabled
      ? {
          socialProviders: {
            google: {
              clientId: env.googleClientId!,
              clientSecret: env.googleClientSecret!,
            },
          },
        }
      : {}),
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // refresh daily
    },
    advanced: {
      useSecureCookies: env.isProduction,
      cookiePrefix: "amerbazar",
    },
    user: {
      modelName: COLLECTIONS.users,
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "user",
          input: true,
        },
        sellerStatus: {
          type: "string",
          required: false,
          defaultValue: "none",
          input: false,
        },
        phone: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        address: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        businessName: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        businessDescription: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        isBanned: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
        banReason: {
          type: "string",
          required: false,
          defaultValue: "",
          input: false,
        },
        ratingAverage: {
          type: "number",
          required: false,
          defaultValue: 0,
          input: false,
        },
        ratingCount: {
          type: "number",
          required: false,
          defaultValue: 0,
          input: false,
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-up/email") {
          const body = ctx.body as { password?: unknown } | undefined
          const password = typeof body?.password === "string" ? body.password : ""
          const error = validatePasswordComplexity(password)
          if (error) {
            throw new APIError("BAD_REQUEST", { message: error })
          }
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // Never let clients self-assign `admin` or pre-approve as a seller.
          before: async (user) => {
            const requestedRole =
              typeof user.role === "string" ? user.role.trim().toLowerCase() : "user"
            const isSellerSignup = requestedRole === "seller"

            return {
              data: {
                ...user,
                role: isSellerSignup ? "seller" : "user",
                sellerStatus: isSellerSignup ? "pending" : "none",
                isBanned: false,
                banReason: "",
                ratingAverage: 0,
                ratingCount: 0,
                wishlist: [],
              },
            }
          },
          // Auto-create a pending SellerApplication for seller signups.
          after: async (user) => {
            if (user.role !== "seller" || !Types.ObjectId.isValid(user.id)) {
              return
            }
            const rawBusinessName =
              typeof (user as Record<string, unknown>).businessName === "string"
                ? ((user as Record<string, unknown>).businessName as string).trim()
                : ""
            const rawBusinessDescription =
              typeof (user as Record<string, unknown>).businessDescription === "string"
                ? (
                    (user as Record<string, unknown>).businessDescription as string
                  ).trim()
                : ""

            await SellerApplicationModel.create({
              userId: new Types.ObjectId(user.id),
              businessName: rawBusinessName.length >= 2 ? rawBusinessName : user.name,
              businessDescription:
                rawBusinessDescription.length >= 10
                  ? rawBusinessDescription
                  : "Seller account created during registration; awaiting admin review.",
              nidOrDocument: "",
              status: "pending",
            }).catch((err: unknown) => {
              console.error(
                "[amerbazar-server] failed to auto-create seller application:",
                err
              )
            })
          },
        },
      },
    },
    plugins: [
      jwt({
        jwt: {
          expirationTime: env.jwtExpiresIn,
          issuer: env.betterAuthUrl,
          audience: env.betterAuthUrl,
          definePayload: ({ user }) => {
            const record = user as Record<string, unknown>
            return {
              id: user.id,
              email: user.email,
              name: user.name,
              role:
                typeof record.role === "string" ? record.role : "user",
              sellerStatus:
                typeof record.sellerStatus === "string"
                  ? record.sellerStatus
                  : "none",
              isBanned: Boolean(record.isBanned),
            }
          },
        },
      }),
    ],
  })
}

export type AuthInstance = ReturnType<typeof buildAuthInstance>

let authSingleton: AuthInstance | null = null

export function getAuth(): AuthInstance {
  if (!authSingleton) {
    authSingleton = buildAuthInstance()
  }
  return authSingleton
}

/** Resets singleton (used strictly in automated test teardown). */
export function resetAuthForTests() {
  authSingleton = null
}
