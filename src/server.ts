import { createApp } from "./app"
import { env } from "./config/env"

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

function shutdown(signal: string) {
  console.log(`[amerbazar-server] ${signal} received, shutting down...`)

  server.close((error) => {
    if (error) {
      console.error("[amerbazar-server] error while shutting down:", error)
      process.exit(1)
    }
    process.exit(0)
  })

  // Force exit if connections do not close in time.
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on("SIGINT", () => shutdown("SIGINT"))
process.on("SIGTERM", () => shutdown("SIGTERM"))
