import type {
  NextFunction,
  Request,
  RequestHandler,
  Response,
} from "express"

type AsyncRequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => void | Promise<unknown>

/**
 * Forward rejected promises from async route handlers to Express's error
 * middleware so errors are never left unhandled.
 */
export function asyncHandler(handler: AsyncRequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next)
  }
}
