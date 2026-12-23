import crypto from "node:crypto"

import type { SortOrder, Types } from "mongoose"

import type { ListingStatus } from "../../config/constants.js"
import { toObjectId } from "../../lib/object-id.js"
import { slugifyText } from "../../lib/validation.js"
import { type IListing, ListingModel } from "./listing.model.js"
import {
  type CreateListingInput,
  createListingSchema,
  type ListingQueryInput,
  listingQuerySchema,
  type UpdateListingInput,
  updateListingSchema,
} from "./listing.schema.js"

function buildListingSlug(title: string, explicit?: string): string {
  if (explicit) return explicit
  const base = slugifyText(title) || "item"
  const suffix = crypto.randomBytes(3).toString("hex")
  return `${base.slice(0, 108)}-${suffix}`
}

export const listingRepository = {
  async create(
    sellerId: string | Types.ObjectId,
    input: CreateListingInput,
    options: { initialStatus?: ListingStatus } = {}
  ): Promise<IListing> {
    const data = createListingSchema.parse(input)
    const doc = await ListingModel.create({
      ...data,
      slug: buildListingSlug(data.title, data.slug),
      categoryId: toObjectId(data.categoryId, "categoryId"),
      sellerId: toObjectId(sellerId, "sellerId"),
      status: options.initialStatus ?? "pending",
    })
    return doc.toObject()
  },

  async findById(id: string | Types.ObjectId): Promise<IListing | null> {
    return ListingModel.findById(toObjectId(id, "listingId"))
      .lean<IListing>()
      .exec()
  },

  async findBySlug(slug: string): Promise<IListing | null> {
    return ListingModel.findOne({ slug: slug.trim().toLowerCase() })
      .lean<IListing>()
      .exec()
  },

  async countByCategory(categoryId: string | Types.ObjectId): Promise<number> {
    return ListingModel.countDocuments({
      categoryId: toObjectId(categoryId, "categoryId"),
    }).exec()
  },

  async search(rawQuery: Partial<ListingQueryInput>) {
    const query = listingQuerySchema.parse(rawQuery)
    const filter: Record<string, unknown> = {
      status: query.status ?? "active",
    }

    if (query.categoryId) {
      filter.categoryId = toObjectId(query.categoryId, "categoryId")
    }
    if (query.condition) filter.condition = query.condition
    if (query.location) {
      filter.location = new RegExp(
        query.location.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      )
    }
    if (query.featured !== undefined) filter.isFeatured = query.featured
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      const priceFilter: Record<string, number> = {}
      if (query.minPrice !== undefined) priceFilter.$gte = query.minPrice
      if (query.maxPrice !== undefined) priceFilter.$lte = query.maxPrice
      filter.price = priceFilter
    }
    if (query.q) {
      filter.$text = { $search: query.q }
    }

    const sortMap: Record<ListingQueryInput["sort"], Record<string, SortOrder>> = {
      newest: { createdAt: -1 },
      "price-asc": { price: 1, createdAt: -1 },
      "price-desc": { price: -1, createdAt: -1 },
      popular: { views: -1, createdAt: -1 },
    }

    const skip = (query.page - 1) * query.limit
    const [items, total] = await Promise.all([
      ListingModel.find(filter)
        .sort(sortMap[query.sort])
        .skip(skip)
        .limit(query.limit)
        .lean<IListing[]>()
        .exec(),
      ListingModel.countDocuments(filter).exec(),
    ])

    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  },

  async update(
    id: string | Types.ObjectId,
    input: UpdateListingInput
  ): Promise<IListing | null> {
    const data = updateListingSchema.parse(input)
    const update: Record<string, unknown> = { ...data }
    if (data.categoryId) {
      update.categoryId = toObjectId(data.categoryId, "categoryId")
    }
    return ListingModel.findByIdAndUpdate(
      toObjectId(id, "listingId"),
      { $set: update },
      { returnDocument: "after", runValidators: true }
    )
      .lean<IListing>()
      .exec()
  },

  async setApprovalStatus(
    id: string | Types.ObjectId,
    status: ListingStatus,
    adminId: string | Types.ObjectId | null,
    rejectionReason = ""
  ): Promise<IListing | null> {
    const update: Record<string, unknown> = {
      status,
      rejectionReason: status === "rejected" ? rejectionReason : "",
    }
    if (status === "active" && adminId) {
      update.approvedAt = new Date()
      update.approvedBy = toObjectId(adminId, "adminId")
    }
    return ListingModel.findByIdAndUpdate(
      toObjectId(id, "listingId"),
      { $set: update },
      { returnDocument: "after", runValidators: true }
    )
      .lean<IListing>()
      .exec()
  },

  /**
   * Atomically reserves an active, unreserved (or expired-reservation) listing
   * to prevent double-purchase during concurrent checkouts.
   */
  async reserveListing(
    listingId: string | Types.ObjectId,
    buyerId: string | Types.ObjectId,
    orderId: string | Types.ObjectId,
    ttlMs = 30 * 60_000
  ): Promise<IListing | null> {
    const now = new Date()
    const expiresAt = new Date(now.getTime() + ttlMs)

    return ListingModel.findOneAndUpdate(
      {
        _id: toObjectId(listingId, "listingId"),
        status: "active",
        $or: [
          { reservation: null },
          { "reservation.expiresAt": { $lte: now } },
        ],
      },
      {
        $set: {
          reservation: {
            buyerId: toObjectId(buyerId, "buyerId"),
            orderId: toObjectId(orderId, "orderId"),
            expiresAt,
          },
        },
      },
      { returnDocument: "after" }
    )
      .lean<IListing>()
      .exec()
  },

  async releaseReservation(
    listingId: string | Types.ObjectId,
    orderId?: string | Types.ObjectId
  ): Promise<IListing | null> {
    const filter: Record<string, unknown> = {
      _id: toObjectId(listingId, "listingId"),
    }
    if (orderId) {
      filter["reservation.orderId"] = toObjectId(orderId, "orderId")
    }
    return ListingModel.findOneAndUpdate(
      filter,
      { $set: { reservation: null } },
      { returnDocument: "after" }
    )
      .lean<IListing>()
      .exec()
  },

  async incrementViews(id: string | Types.ObjectId): Promise<void> {
    await ListingModel.updateOne(
      { _id: toObjectId(id, "listingId") },
      { $inc: { views: 1 } }
    ).exec()
  },

  async updateRatingAggregate(
    listingId: string | Types.ObjectId,
    ratingAverage: number,
    ratingCount: number
  ): Promise<IListing | null> {
    return ListingModel.findByIdAndUpdate(
      toObjectId(listingId, "listingId"),
      {
        $set: {
          ratingAverage: Math.round(ratingAverage * 10) / 10,
          ratingCount,
        },
      },
      { returnDocument: "after", runValidators: true }
    )
      .lean<IListing>()
      .exec()
  },

  async deleteById(id: string | Types.ObjectId): Promise<boolean> {
    const result = await ListingModel.findByIdAndDelete(
      toObjectId(id, "listingId")
    ).exec()
    return result !== null
  },
}
