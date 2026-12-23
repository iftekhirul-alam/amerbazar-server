import type { SchemaOptions } from "mongoose"

/**
 * Shared Mongoose schema options:
 * - adds `createdAt`/`updatedAt` timestamps
 * - removes `__v`
 * - `toJSON` maps `_id` to string `id` for API responses while `toObject`
 *   preserves `_id: ObjectId` to stay consistent with `.lean()` repository reads
 */
export const baseSchemaOptions: SchemaOptions = {
  timestamps: true,
  versionKey: false,
  toJSON: {
    virtuals: false,
    transform(_doc, ret: Record<string, unknown>) {
      if (ret._id !== undefined) {
        ret.id = String(ret._id)
        delete ret._id
      }
      delete ret.__v
      return ret
    },
  },
}
