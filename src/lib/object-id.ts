import { Types } from "mongoose"
import { z } from "zod"

import { HttpError } from "./http-error.js"

export const objectIdSchema = z
  .string()
  .trim()
  .refine((value) => Types.ObjectId.isValid(value), "Invalid identifier")

export function toObjectId(value: string | Types.ObjectId, field = "id"): Types.ObjectId {
  if (value instanceof Types.ObjectId) {
    return value
  }
  if (!Types.ObjectId.isValid(value)) {
    throw new HttpError(400, `Invalid ${field}`)
  }
  return new Types.ObjectId(value)
}

export function isValidObjectId(value: unknown): value is string {
  return typeof value === "string" && Types.ObjectId.isValid(value)
}
