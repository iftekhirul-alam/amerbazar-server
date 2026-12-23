import { createApp } from "./app"
import { connectDB, disconnectDB } from "./config/db"
import { env } from "./config/env"

async function start() {
  if (env.mongodbUri) {
    await connectDB()
  } else {
    console.warn(
      "[amerbazar-server] MONGODB_URI not set — starting without database connection"
    )
  }

  const app = createApp()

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
