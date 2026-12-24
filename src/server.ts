import { createApp } from "./express-app.js"
import { getAuth, type AuthInstance } from "./config/auth.js"
import { connectDB, disconnectDB } from "./config/db.js"
import { env } from "./config/env.js"
import { createBetterAuthMiddleware } from "./middlewares/better-auth.middleware.js"

async function start() {
  let auth: AuthInstance | undefined

  if (env.mongodbUri) {
    await connectDB()
    if (env.betterAuthSecret) {
      auth = getAuth()
      console.log("[amerbazar-server] Better Auth initialized with MongoDB + JWT")
    } else {
      console.warn(
        "[amerbazar-server] BETTER_AUTH_SECRET not set — auth routes disabled"
      )
    }
  } else {
    console.warn(
      "[amerbazar-server] MONGODB_URI not set — starting without database/auth"
    )
  }

  const app = createApp({
    auth,
    authMiddleware: auth ? createBetterAuthMiddleware(auth) : undefined,
  })

  const server = app.listen(env.port, () => {
    console.log(
      `[amerbazar-server] listening on http://localhost:${env.port} (${env.nodeEnv})`
    )
  })

  server.on("error", (error) => {
    console.error("[amerbazar-server] failed to start server:", error)
    process.exit(1)
  })

  let shuttingDown = false
  function shutdown(signal: string) {
    if (shuttingDown) return
    shuttingDown = true
    console.log(`[amerbazar-server] ${signal} received, shutting down...`)

    const forceTimer = setTimeout(() => process.exit(1), 10_000)
    forceTimer.unref()

    server.close((error) => {
      if (error) {
        console.error("[amerbazar-server] error while closing server:", error)
      }
      disconnectDB()
        .catch((dbError) => {
          console.error(
            "[amerbazar-server] error while disconnecting MongoDB:",
            dbError
          )
        })
        .finally(() => {
          clearTimeout(forceTimer)
          process.exit(error ? 1 : 0)
        })
    })
  }

  process.on("SIGINT", () => shutdown("SIGINT"))
  process.on("SIGTERM", () => shutdown("SIGTERM"))
}

start().catch((error) => {
  console.error("[amerbazar-server] fatal startup error:", error)
  process.exit(1)
})
