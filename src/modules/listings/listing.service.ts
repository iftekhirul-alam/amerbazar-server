import type { SortOrder } from "mongoose"

import { HttpError } from "../../lib/http-error.js"
import { toObjectId } from "../../lib/object-id.js"
import type { AuthContextUser } from "../../types/express.js"
import { buildPaginationMeta, escapeRegex } from "../../utils/pagination.js"
import { categoryRepository } from "../categories/category.repository.js"
import { notifyUser } from "../notifications/notification.service.js"
import { OrderModel } from "../orders/order.model.js"
import { type IListing, ListingModel } from "./listing.model.js"
import { listingRepository } from "./listing.repository.js"
import type {
  CreateListingInput,
  FeatureListingInput,
  ListingQueryInput,
  ModerateListingInput,
  UpdateListingInput,
} from "./listing.schema.js"

function serializeListing(item: IListing) {
  return {
    id: String(item._id),
    title: item.title,
    slug: item.slug,
    description: item.description,
    images: item.images,
    price: item.price,
    currency: item.currency,
    categoryId: String(item.categoryId),
    condition: item.condition,
    location: item.location,
    sellerId: String(item.sellerId),
    status: item.status,
    rejectionReason: item.rejectionReason,
    isFeatured: item.isFeatured,
    views: item.views,
    ratingAverage: item.ratingAverage,
    ratingCount: item.ratingCount,
    approvedAt: item.approvedAt,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }
}

export const listingService = {
  async listPublic(query: ListingQueryInput) {
    // Public callers can only ever view active listings.
    const result = await listingRepository.search({
      ...query,
      status: "active",
    })
    return {
      items: result.items.map(serializeListing),
      meta: result.meta,
    }
  },

  async listMine(sellerId: string, query: ListingQueryInput) {
    const filter: Record<string, unknown> = {
      sellerId: toObjectId(sellerId, "sellerId"),
    }
    if (query.status) filter.status = query.status
    if (query.categoryId) {
      filter.categoryId = toObjectId(query.categoryId, "categoryId")
    }
    if (query.q) {
      filter.title = new RegExp(escapeRegex(query.q), "i")
    }

    const skip = (query.page - 1) * query.limit
    const [items, total] = await Promise.all([
      ListingModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean<IListing[]>()
        .exec(),
      ListingModel.countDocuments(filter).exec(),
    ])

    return {
      items: items.map(serializeListing),
      meta: buildPaginationMeta(query.page, query.limit, total),
    }
  },

  async listAdmin(query: ListingQueryInput) {
    const filter: Record<string, unknown> = {}
    if (query.status) filter.status = query.status
    if (query.categoryId) {
      filter.categoryId = toObjectId(query.categoryId, "categoryId")
    }
    if (query.condition) filter.condition = query.condition
    if (query.featured !== undefined) filter.isFeatured = query.featured
    if (query.q) {
      filter.$text = { $search: query.q }
    }

    const sortMap: Record<ListingQueryInput["sort"], Record<string, SortOrder>> = {
      newest: { createdAt: -1 },
      "price-asc": { price: 1 },
      "price-desc": { price: -1 },
      popular: { views: -1 },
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
      items: items.map(serializeListing),
      meta: buildPaginationMeta(query.page, query.limit, total),
    }
  },

  async getBySlug(slug: string, viewer?: AuthContextUser) {
    const listing = await listingRepository.findBySlug(slug)
    if (!listing) throw new HttpError(404, "Listing not found")

    const isOwner = viewer?.id === String(listing.sellerId)
    const isAdmin = viewer?.role === "admin"

    if (listing.status !== "active" && !isOwner && !isAdmin) {
      throw new HttpError(404, "Listing not found")
    }

    if (listing.status === "active" && !isOwner && !isAdmin) {
      await listingRepository.incrementViews(listing._id)
      listing.views += 1
    }

    return serializeListing(listing)
  },

  async create(seller: AuthContextUser, input: CreateListingInput) {
    const category = await categoryRepository.findById(input.categoryId)
    if (!category || !category.isActive) {
      throw new HttpError(422, "Selected category does not exist or is inactive")
    }

    const initialStatus = seller.role === "admin" ? "active" : "pending"
    const created = await listingRepository.create(seller.id, input, {
      initialStatus,
    })
    return serializeListing(created)
  },

  async update(
    actor: AuthContextUser,
    listingId: string,
    input: UpdateListingInput
  ) {
    const existing = await listingRepository.findById(listingId)
    if (!existing) throw new HttpError(404, "Listing not found")

    const isOwner = String(existing.sellerId) === actor.id
    if (!isOwner && actor.role !== "admin") {
      throw new HttpError(403, "You do not have permission to edit this listing")
    }

    if (existing.status === "sold") {
      throw new HttpError(409, "Sold listings cannot be modified")
    }

    if (input.categoryId) {
      const category = await categoryRepository.findById(input.categoryId)
      if (!category || !category.isActive) {
        throw new HttpError(
          422,
          "Selected category does not exist or is inactive"
        )
      }
    }

    const updated = await listingRepository.update(listingId, input)
    if (!updated) throw new HttpError(404, "Listing not found")
    return serializeListing(updated)
  },

  async remove(actor: AuthContextUser, listingId: string) {
    const existing = await listingRepository.findById(listingId)
    if (!existing) throw new HttpError(404, "Listing not found")

    const isOwner = String(existing.sellerId) === actor.id
    if (!isOwner && actor.role !== "admin") {
      throw new HttpError(
        403,
        "You do not have permission to delete this listing"
      )
    }

    const orderCount = await OrderModel.countDocuments({
      listingId: toObjectId(listingId, "listingId"),
    }).exec()

    if (orderCount > 0) {
      throw new HttpError(
        409,
        "Listings with order history cannot be deleted"
      )
    }

    await listingRepository.deleteById(listingId)
    return { id: listingId, deleted: true }
  },

  async moderate(
    adminId: string,
    listingId: string,
    input: ModerateListingInput
  ) {
    const existing = await listingRepository.findById(listingId)
    if (!existing) throw new HttpError(404, "Listing not found")
    if (existing.status === "sold") {
      throw new HttpError(409, "Sold listings cannot be moderated")
    }

    const updated = await listingRepository.setApprovalStatus(
      listingId,
      input.status,
      adminId,
      input.rejectionReason ?? ""
    )
    if (!updated) throw new HttpError(404, "Listing not found")

    if (input.status === "active") {
      void notifyUser({
        userId: updated.sellerId,
        type: "listing_approved",
        title: `Listing approved: ${updated.title}`,
        message: `Your listing "${updated.title}" is now live on AmerBazar and visible to buyers.`,
        link: `/listings/${updated.slug}`,
        ctaLabel: "View Live Listing",
        metadata: { listingId: String(updated._id) },
      })
    } else if (input.status === "rejected") {
      void notifyUser({
        userId: updated.sellerId,
        type: "listing_rejected",
        title: `Listing needs updates: ${updated.title}`,
        message: `Your listing "${updated.title}" was rejected.${input.rejectionReason ? ` Reason: ${input.rejectionReason}` : ""}`,
        link: "/dashboard/seller/listings",
        metadata: { listingId: String(updated._id) },
      })
    }

    return serializeListing(updated)
  },

  async setFeatured(listingId: string, input: FeatureListingInput) {
    const updated = await ListingModel.findByIdAndUpdate(
      toObjectId(listingId, "listingId"),
      { $set: { isFeatured: input.isFeatured } },
      { returnDocument: "after" }
    )
      .lean<IListing>()
      .exec()

    if (!updated) throw new HttpError(404, "Listing not found")
    return serializeListing(updated)
  },
}
