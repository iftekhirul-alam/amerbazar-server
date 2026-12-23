import type { ErrorRequestHandler } from "express"
import mongoose from "mongoose"
import { ZodError } from "zod"

import { env } from "../config/env.js"
import { HttpError } from "../lib/http-error.js"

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

function isDuplicateKeyError(
  error: unknown
): error is { code: number; keyPattern?: Record<string, unknown> } {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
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
  } else if (error instanceof mongoose.Error.ValidationError) {
    status = 422
    payload = {
      message: "Validation failed",
      issues: Object.values(error.errors).map((err) => ({
        path: err.path || "document",
        message: err.message,
      })),
    }
  } else if (error instanceof mongoose.Error.CastError) {
    status = 400
    payload = {
      message: `Invalid ${error.path || "identifier"}`,
    }
  } else if (isDuplicateKeyError(error)) {
    status = 409
    const fields = Object.keys(error.keyPattern ?? {})
    payload = {
      message:
        fields.length > 0
          ? `A record with the same ${fields.join(", ")} already exists`
          : "Duplicate record conflict",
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
