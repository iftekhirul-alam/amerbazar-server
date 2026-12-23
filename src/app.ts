import cors from "cors"
import express, { type Express } from "express"
import helmet from "helmet"

import { corsOptions } from "./middlewares/cors.middleware"
import { errorHandler } from "./middlewares/error.middleware"
import { notFoundHandler } from "./middlewares/not-found.middleware"
import { apiRouter } from "./routes"

export function createApp(): Express {
  const app = express()

  app.disable("x-powered-by")
  app.set("trust proxy", 1)

  // Security headers and CORS for the AmerBazar frontend.
  app.use(helmet())
  app.use(cors(corsOptions))

  // Request body parsing with a safe size limit.
  app.use(express.json({ limit: "1mb" }))
  app.use(express.urlencoded({ extended: true, limit: "1mb" }))

  // API routes.
  app.use("/api", apiRouter)

  // 404 + central error handling (must be last).
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
