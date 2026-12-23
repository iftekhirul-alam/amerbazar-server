import { HttpError } from "../../lib/http-error.js"
import { listingRepository } from "../listings/listing.repository.js"
import type { ICategory } from "./category.model.js"
import { categoryRepository } from "./category.repository.js"
import type {
  CreateCategoryInput,
  UpdateCategoryInput,
} from "./category.schema.js"

function serializeCategory(category: ICategory) {
  return {
    id: String(category._id),
    name: category.name,
    slug: category.slug,
    description: category.description,
    image: category.image,
    isActive: category.isActive,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  }
}

export const categoryService = {
  async list(options: { includeInactive?: boolean } = {}) {
    const categories = await categoryRepository.list(options)
    return categories.map(serializeCategory)
  },

  async getBySlug(slug: string, options: { includeInactive?: boolean } = {}) {
    const category = await categoryRepository.findBySlug(slug)
    if (!category || (!category.isActive && !options.includeInactive)) {
      throw new HttpError(404, "Category not found")
    }
    return serializeCategory(category)
  },

  async create(input: CreateCategoryInput) {
    const created = await categoryRepository.create(input)
    return serializeCategory(created)
  },

  async update(id: string, input: UpdateCategoryInput) {
    const updated = await categoryRepository.update(id, input)
    if (!updated) throw new HttpError(404, "Category not found")
    return serializeCategory(updated)
  },

  async remove(id: string) {
    const existing = await categoryRepository.findById(id)
    if (!existing) throw new HttpError(404, "Category not found")

    const listingCount = await listingRepository.countByCategory(id)
    if (listingCount > 0) {
      throw new HttpError(
        409,
        `Cannot delete category while ${listingCount} listing(s) reference it`
      )
    }

    await categoryRepository.deleteById(id)
    return { id, deleted: true }
  },
}
