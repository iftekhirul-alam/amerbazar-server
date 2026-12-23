import type { RequestHandler, Response } from "express"
import type { z } from "zod"

type ValidateTarget = "body" | "query" | "params"

type ValidatedStore = Partial<Record<ValidateTarget, unknown>>

function getStore(res: Response): ValidatedStore {
  const locals = res.locals as { validated?: ValidatedStore }
  if (!locals.validated) {
    locals.validated = {}
  }
  return locals.validated
}

/**
 * Validates `req.body`, `req.query`, or `req.params` with Zod.
 * Parsed results are stored on `res.locals.validated` so Express 5's
 * read-only `req.query` getter is never mutated directly.
 */
export function validate<T extends z.ZodType>(
  schema: T,
  target: ValidateTarget = "body"
): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[target])
    if (!parsed.success) {
      next(parsed.error)
      return
    }
    getStore(res)[target] = parsed.data
    next()
  }
}

export function getValidatedBody<T>(res: Response): T {
  return getStore(res).body as T
}

export function getValidatedQuery<T>(res: Response): T {
  return getStore(res).query as T
}

export function getValidatedParams<T>(res: Response): T {
  return getStore(res).params as T
}
