import type { Types } from "mongoose"

import { toObjectId } from "../../lib/object-id.js"
import { slugifyText } from "../../lib/validation.js"
import { CategoryModel, type ICategory } from "./category.model.js"
import {
  type CreateCategoryInput,
  createCategorySchema,
  type UpdateCategoryInput,
  updateCategorySchema,
} from "./category.schema.js"

export const categoryRepository = {
  async create(input: CreateCategoryInput): Promise<ICategory> {
    const data = createCategorySchema.parse(input)
    const slug = data.slug ?? slugifyText(data.name)
    const doc = await CategoryModel.create({ ...data, slug })
    return doc.toObject()
  },

  async findById(id: string | Types.ObjectId): Promise<ICategory | null> {
    return CategoryModel.findById(toObjectId(id, "categoryId"))
      .lean<ICategory>()
      .exec()
  },

  async findBySlug(slug: string): Promise<ICategory | null> {
    return CategoryModel.findOne({ slug: slug.trim().toLowerCase() })
      .lean<ICategory>()
      .exec()
  },

  async list(options: { includeInactive?: boolean } = {}): Promise<ICategory[]> {
    const filter = options.includeInactive ? {} : { isActive: true }
    return CategoryModel.find(filter).sort({ name: 1 }).lean<ICategory[]>().exec()
  },

  async update(
    id: string | Types.ObjectId,
    input: UpdateCategoryInput
  ): Promise<ICategory | null> {
    const data = updateCategorySchema.parse(input)
    return CategoryModel.findByIdAndUpdate(
      toObjectId(id, "categoryId"),
      { $set: data },
      { returnDocument: "after", runValidators: true }
    )
      .lean<ICategory>()
      .exec()
  },

  async deleteById(id: string | Types.ObjectId): Promise<boolean> {
    const result = await CategoryModel.findByIdAndDelete(
      toObjectId(id, "categoryId")
    ).exec()
    return result !== null
  },
}
