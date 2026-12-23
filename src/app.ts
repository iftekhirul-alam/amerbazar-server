import cors from "cors"
import express, { type Express, type RequestHandler } from "express"
import helmet from "helmet"

import { corsOptions } from "./middlewares/cors.middleware"
import { errorHandler } from "./middlewares/error.middleware"
import { notFoundHandler } from "./middlewares/not-found.middleware"
import { apiRouter } from "./routes"

export type AppOptions = {
  /**
   * Optional auth resolver injected before `/api` routes.
   * Better Auth / JWT middleware plugs in here in the auth phase, and
   * automated integration tests may inject a controlled test actor.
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

  // Request body parsing with a safe size limit.
  app.use(express.json({ limit: "1mb" }))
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
