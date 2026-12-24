import mongoose from "mongoose"

import { env } from "./env.js"

let connectPromise: Promise<typeof mongoose> | null = null

// If the database connection drops (for example, an idle Vercel Function is
// resumed after its MongoDB socket was closed), forget the resolved promise so
// the next request opens a fresh connection instead of reusing a dead one.
mongoose.connection.on("disconnected", () => {
  connectPromise = null
})

export type DbHealthStatus =
  | "connected"
  | "connecting"
  | "disconnecting"
  | "disconnected"

/**
 * Connect Mongoose to MongoDB (idempotent, reuses in-flight connection promise).
 * Throws immediately if MONGODB_URI is not configured.
 */
export async function connectDB(uriOverride?: string): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose
  }

  if (connectPromise) {
    return connectPromise
  }

  const uri = uriOverride ?? env.mongodbUri
  if (!uri) {
    throw new Error(
      "MONGODB_URI is required to connect to MongoDB. Set it in .env.local or in the deployment environment variables."
    )
  }

  mongoose.set("strictQuery", true)

  connectPromise = mongoose
    .connect(uri, {
      dbName: env.mongodbDb,
      serverSelectionTimeoutMS: 10_000,
      maxPoolSize: 10,
      autoIndex: !env.isProduction,
    })
    .then((instance) => {
      console.log(
        `[amerbazar-server] connected to MongoDB database "${instance.connection.name}"`
      )
      return instance
    })
    .catch((error) => {
      connectPromise = null
      throw error
    })

  return connectPromise
}

export async function disconnectDB(): Promise<void> {
  connectPromise = null
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect()
    console.log("[amerbazar-server] disconnected from MongoDB")
  }
}

export function getDbStatus(): DbHealthStatus {
  switch (mongoose.connection.readyState) {
    case 1:
      return "connected"
    case 2:
      return "connecting"
    case 3:
      return "disconnecting"
    default:
      return "disconnected"
  }
}

/** Exposes the underlying native MongoClient (used by Better Auth adapter). */
export function getMongoClient() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error("MongoDB must be connected before accessing MongoClient.")
  }
  return mongoose.connection.getClient()
}
