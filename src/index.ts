import type { Express, Request, Response } from "express"

import { getAuth } from "./config/auth.js"
import { connectDB } from "./config/db.js"
import { env } from "./config/env.js"
import { createApp } from "./express-app.js"
import { createBetterAuthMiddleware } from "./middlewares/better-auth.middleware.js"

let appPromise: Promise<Express> | null = null

async function buildRuntimeApp(): Promise<Express> {
  if (!env.mongodbUri) {
    throw new Error("MONGODB_URI is required for the Vercel Function runtime.")
  }
  if (!env.betterAuthSecret) {
    throw new Error(
      "BETTER_AUTH_SECRET is required for the Vercel Function runtime."
    )
  }

  await connectDB()
  const auth = getAuth()

  return createApp({
    auth,
    authMiddleware: createBetterAuthMiddleware(auth),
  })
}

function getRuntimeApp(): Promise<Express> {
  if (!appPromise) {
    appPromise = buildRuntimeApp().catch((error: unknown) => {
      appPromise = null
      throw error
    })
  }
  return appPromise
}

/**
 * Vercel Function entrypoint (detected by the Express preset because this
 * file is named `src/index.ts` and imports Express types).
 *
 * The database connection, Better Auth instance, and Express app are created
 * once per warm function instance and reused across concurrent requests.
 * Failed cold starts are retried on the next request.
 *
 * The long-running HTTP server (`npm run dev` / `npm start`) lives in
 * `src/server.ts` and remains the entrypoint for local development and
 * container hosts such as Render.
 */
export default async function handler(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const app = await getRuntimeApp()
    app(req, res)
  } catch (error) {
    console.error(
      "[amerbazar-server] Vercel Function initialization failed:",
      error
    )

    if (!res.headersSent) {
      res.statusCode = 500
      res.setHeader("Content-Type", "application/json; charset=utf-8")
      res.end(
        JSON.stringify({
          error: {
            message:
              "Server initialization failed. Check the amerbazar-server environment variables and MongoDB network access.",
          },
        })
      )
    } else {
      res.end()
    }
  }
}
