import type { ErrorRequestHandler } from "express"
import { ZodError } from "zod"

import { env } from "../config/env"
import { HttpError } from "../lib/http-error"

function isBodyParserError(
  error: unknown
): error is { status: number; type: string } {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof (error as { status?: unknown }).status === "number" &&
    "type" in error
  )
}

type ErrorPayload = {
  message: string
  issues?: { path: string; message: string }[]
}

/**
 * Central error handler. All failures leave the API as
 * `{ error: { message, issues? } }` so the frontend has one error contract.
 */
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  let status = 500
  let payload: ErrorPayload = { message: "Internal server error" }

  if (error instanceof HttpError) {
    status = error.status
    payload = {
      message: error.message,
      ...(error.details ? { issues: error.details as ErrorPayload["issues"] } : {}),
    }
  } else if (error instanceof ZodError) {
    status = 422
    payload = {
      message: "Validation failed",
      issues: error.issues.map((issue) => ({
        path: issue.path.map(String).join(".") || "body",
        message: issue.message,
      })),
    }
  } else if (isBodyParserError(error)) {
    status = error.status >= 400 && error.status < 500 ? error.status : 400
    payload = {
      message:
        error.type === "entity.parse.failed"
          ? "Invalid JSON payload"
          : "Invalid request payload",
    }
  }

  if (status >= 500) {
    console.error(`[amerbazar-server] ${env.nodeEnv} error:`, error)
  }

  res.status(status).json({ error: payload })
}
