import mongoose, { type Model, Schema, type Types } from "mongoose"

import { COLLECTIONS, LIMITS } from "../../config/constants.js"
import { baseSchemaOptions } from "../../lib/to-json.js"

export interface ICategory {
  _id: Types.ObjectId
  name: string
  slug: string
  description: string
  image: string
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}

const categorySchema = new Schema<ICategory>(
  {
    name: {
      type: String,
      required: [true, "Category name is required"],
      trim: true,
      minlength: [2, "Category name must be at least 2 characters"],
      maxlength: [
        LIMITS.maxCategoryNameLength,
        `Category name cannot exceed ${LIMITS.maxCategoryNameLength} characters`,
      ],
    },
    slug: {
      type: String,
      required: [true, "Category slug is required"],
      trim: true,
      lowercase: true,
      maxlength: [80, "Slug cannot exceed 80 characters"],
      match: [
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Slug may contain lowercase letters, numbers, and hyphens only",
      ],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [
        LIMITS.maxCategoryDescriptionLength,
        `Description cannot exceed ${LIMITS.maxCategoryDescriptionLength} characters`,
      ],
      default: "",
    },
    image: {
      type: String,
      trim: true,
      default: "",
      validate: {
        validator: (value: string) =>
          value === "" || /^https:\/\/\S+$/i.test(value),
        message: "Category image URL must start with https://",
      },
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTIONS.categories,
  }
)

// Indexes
categorySchema.index(
  { slug: 1 },
  { unique: true, name: "categories_slug_unique" }
)
categorySchema.index(
  { isActive: 1, name: 1 },
  { name: "categories_active_name_idx" }
)

export const CategoryModel: Model<ICategory> =
  (mongoose.models.Category as Model<ICategory> | undefined) ??
  mongoose.model<ICategory>("Category", categorySchema)
