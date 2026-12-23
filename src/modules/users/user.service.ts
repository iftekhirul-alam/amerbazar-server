import { HttpError } from "../../lib/http-error.js"
import { toObjectId } from "../../lib/object-id.js"
import { buildPaginationMeta, escapeRegex } from "../../utils/pagination.js"
import { ListingModel } from "../listings/listing.model.js"
import { type IUser, UserModel } from "./user.model.js"
import { userRepository } from "./user.repository.js"
import type {
  ListUsersQueryInput,
  UpdateUserBanInput,
  UpdateUserProfileInput,
  UpdateUserRoleInput,
} from "./user.schema.js"

function serializeUser(user: IUser) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    profileImage: user.image ?? null,
    phone: user.phone ?? "",
    address: user.address ?? "",
    role: user.role,
    sellerStatus: user.sellerStatus,
    businessName: user.businessName ?? "",
    businessDescription: user.businessDescription ?? "",
    isBanned: user.isBanned,
    banReason: user.banReason ?? "",
    bannedUntil: user.bannedUntil ?? null,
    wishlist: (user.wishlist ?? []).map((id) => String(id)),
    ratingAverage: user.ratingAverage,
    ratingCount: user.ratingCount,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  }
}

export const userService = {
  async getMe(userId: string) {
    const user = await userRepository.findById(userId)
    if (!user) throw new HttpError(404, "User not found")
    return serializeUser(user)
  },

  async updateMe(userId: string, input: UpdateUserProfileInput) {
    const updated = await userRepository.updateProfile(userId, input)
    if (!updated) throw new HttpError(404, "User not found")
    return serializeUser(updated)
  },

  async getPublicProfile(userId: string) {
    const user = await userRepository.findById(userId)
    if (!user || user.isBanned) throw new HttpError(404, "User not found")
    return {
      id: String(user._id),
      name: user.name,
      profileImage: user.image ?? null,
      role: user.role,
      sellerStatus: user.sellerStatus,
      businessName: user.businessName ?? "",
      businessDescription: user.businessDescription ?? "",
      ratingAverage: user.ratingAverage,
      ratingCount: user.ratingCount,
      memberSince: user.createdAt,
    }
  },

  async getWishlist(userId: string) {
    const user = await userRepository.findById(userId)
    if (!user) throw new HttpError(404, "User not found")
    if (user.wishlist.length === 0) return []

    const listings = await ListingModel.find({
      _id: { $in: user.wishlist },
      status: "active",
    })
      .sort({ createdAt: -1 })
      .lean()
      .exec()

    return listings.map((item) => ({
      id: String(item._id),
      title: item.title,
      slug: item.slug,
      price: item.price,
      currency: item.currency,
      condition: item.condition,
      location: item.location,
      images: item.images,
      status: item.status,
      categoryId: String(item.categoryId),
      sellerId: String(item.sellerId),
      createdAt: item.createdAt,
    }))
  },

  async addToWishlist(userId: string, listingId: string) {
    const exists = await ListingModel.exists({
      _id: toObjectId(listingId, "listingId"),
      status: "active",
    })
    if (!exists) {
      throw new HttpError(404, "Active listing not found")
    }
    const updated = await userRepository.addToWishlist(userId, listingId)
    if (!updated) throw new HttpError(404, "User not found")
    return { wishlist: updated.wishlist.map((id) => String(id)) }
  },

  async removeFromWishlist(userId: string, listingId: string) {
    const updated = await userRepository.removeFromWishlist(userId, listingId)
    if (!updated) throw new HttpError(404, "User not found")
    return { wishlist: updated.wishlist.map((id) => String(id)) }
  },

  async listAdmin(query: ListUsersQueryInput) {
    const filter: Record<string, unknown> = {}
    if (query.role) filter.role = query.role
    if (query.sellerStatus) filter.sellerStatus = query.sellerStatus
    if (query.isBanned !== undefined) filter.isBanned = query.isBanned
    if (query.q) {
      const rx = new RegExp(escapeRegex(query.q), "i")
      filter.$or = [{ name: rx }, { email: rx }, { businessName: rx }]
    }

    const skip = (query.page - 1) * query.limit
    const [items, total] = await Promise.all([
      UserModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean<IUser[]>()
        .exec(),
      UserModel.countDocuments(filter).exec(),
    ])

    return {
      items: items.map(serializeUser),
      meta: buildPaginationMeta(query.page, query.limit, total),
    }
  },

  async updateBan(
    adminId: string,
    targetUserId: string,
    input: UpdateUserBanInput
  ) {
    if (adminId === targetUserId && input.isBanned) {
      throw new HttpError(400, "Admins cannot ban their own account")
    }
    const updated = await userRepository.setBanState(
      targetUserId,
      input.isBanned,
      input.banReason ?? "",
      input.bannedUntil ? new Date(input.bannedUntil) : null
    )
    if (!updated) throw new HttpError(404, "User not found")
    return serializeUser(updated)
  },

  async updateRole(
    adminId: string,
    targetUserId: string,
    input: UpdateUserRoleInput
  ) {
    if (adminId === targetUserId && input.role !== "admin") {
      throw new HttpError(400, "Admins cannot remove their own admin role")
    }
    const updated = await userRepository.updateRoleAndSellerStatus(
      targetUserId,
      input.role,
      input.sellerStatus
    )
    if (!updated) throw new HttpError(404, "User not found")
    return serializeUser(updated)
  },
}
