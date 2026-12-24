import { toNodeHandler } from "better-auth/node"
import cors from "cors"
import express, { type Express, type Request, type RequestHandler } from "express"
import * as helmetModule from "helmet"

import type { AuthInstance } from "./config/auth.js"
import { corsOptions } from "./middlewares/cors.middleware.js"
import { errorHandler } from "./middlewares/error.middleware.js"
import { notFoundHandler } from "./middlewares/not-found.middleware.js"
import { apiRouter } from "./routes/index.js"

type HelmetFactory = (options?: Record<string, unknown>) => RequestHandler

// `helmet` ships CJS and ESM builds whose default-export typings differ across
// resolvers. Vercel's Node builder type-checked it as a non-callable namespace
// with a plain default import, so resolve the callable factory defensively.
const helmet = (
  (helmetModule as unknown as { default?: HelmetFactory }).default ??
  helmetModule
) as unknown as HelmetFactory

export type AppOptions = {
  /**
   * Better Auth instance mounted at `/api/auth/*splat` (Express 5 syntax)
   * BEFORE body parsers so request streams are never pre-consumed.
   */
  auth?: AuthInstance
  /**
   * Optional auth resolver injected before `/api` routes (Better Auth JWT/session
   * middleware in runtime, or controlled actor in unit/integration tests).
   */
  authMiddleware?: RequestHandler
}

export function createApp(options: AppOptions = {}): Express {
  const app = express()

  app.disable("x-powered-by")
  app.set("trust proxy", 1)

  // Security headers and CORS for the AmerBazar frontend.
  app.use(helmet())
  app.use(cors(corsOptions))

  // Mount Better Auth BEFORE express.json() (required by Better Auth docs).
  if (options.auth) {
    app.all("/api/auth/*splat", toNodeHandler(options.auth))
  }

  // Request body parsing with a safe size limit.
  // Preserve unmodified raw bytes exclusively for Stripe webhook HMAC verification.
  app.use(
    express.json({
      limit: "1mb",
      verify(req, _res, buf) {
        const expressReq = req as Request
        if (expressReq.originalUrl.startsWith("/api/payments/stripe/webhook")) {
          expressReq.rawBody = Buffer.from(buf)
        }
      },
    })
  )
  app.use(express.urlencoded({ extended: true, limit: "1mb" }))

  if (options.authMiddleware) {
    app.use("/api", options.authMiddleware)
  }

  // API routes.
  app.use("/api", apiRouter)

  // 404 + central error handling (must be last).
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
