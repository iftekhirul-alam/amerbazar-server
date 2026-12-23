import type { CorsOptions } from "cors"

import { env } from "../config/env.js"
import { HttpError } from "../lib/http-error.js"

/**
 * CORS policy for the AmerBazar frontend. Only origins listed in
 * CLIENT_ORIGINS may make credentialed browser requests.
 */
export const corsOptions: CorsOptions = {
  origin(origin, callback) {
    // Requests without an Origin header (curl, health checks, server-to-server)
    // are not subject to browser CORS.
    if (!origin) {
      callback(null, true)
      return
    }

    const normalized = origin.replace(/\/+$/, "")
    if (env.clientOrigins.includes(normalized)) {
      callback(null, true)
      return
    }

    callback(new HttpError(403, "Origin is not allowed by CORS"))
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  exposedHeaders: ["set-auth-jwt"],
  maxAge: 86_400,
}
