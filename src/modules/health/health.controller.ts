import type { Request, Response } from "express"

import { getDbStatus } from "../../config/db.js"
import { env } from "../../config/env.js"

/** GET /api/health — liveness probe for uptime checks and deployment platforms. */
export function getHealth(_req: Request, res: Response) {
  res.status(200).json({
    data: {
      status: "ok",
      service: "amerbazar-server",
      environment: env.nodeEnv,
      database: getDbStatus(),
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  })
}
