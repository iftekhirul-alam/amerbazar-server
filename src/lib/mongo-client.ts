import { MongoClient } from "mongodb"

import { env } from "@/lib/env"

/**
 * Better Auth talks to MongoDB through the native driver while the rest of the
 * app uses Mongoose. Both read the same database, but each keeps its own client.
 * Cache this one on `globalThis` so hot reloads do not leak connections.
 */
const globalForMongo = globalThis as typeof globalThis & {
  __amerbazarMongoClient?: MongoClient
}

export const mongoClient =
  globalForMongo.__amerbazarMongoClient ?? new MongoClient(env.MONGODB_URI)

if (process.env.NODE_ENV !== "production") {
  globalForMongo.__amerbazarMongoClient = mongoClient
}
