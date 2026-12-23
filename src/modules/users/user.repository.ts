import type { Types } from "mongoose"

import type { SellerStatus, UserRole } from "../../config/constants.js"
import { toObjectId } from "../../lib/object-id.js"
import { type IUser, UserModel } from "./user.model.js"
import {
  type CreateUserInput,
  createUserSchema,
  type UpdateUserProfileInput,
  updateUserProfileSchema,
} from "./user.schema.js"

export const userRepository = {
  async create(input: CreateUserInput): Promise<IUser> {
    const data = createUserSchema.parse(input)
    const doc = await UserModel.create({
      ...data,
      image: data.image === "" ? null : (data.image ?? null),
    })
    return doc.toObject()
  },

  async findById(id: string | Types.ObjectId): Promise<IUser | null> {
    return UserModel.findById(toObjectId(id, "userId")).lean<IUser>().exec()
  },

  async findByEmail(email: string): Promise<IUser | null> {
    return UserModel.findOne({ email: email.trim().toLowerCase() })
      .lean<IUser>()
      .exec()
  },

  async updateProfile(
    id: string | Types.ObjectId,
    input: UpdateUserProfileInput
  ): Promise<IUser | null> {
    const data = updateUserProfileSchema.parse(input)
    const update: Record<string, unknown> = { ...data }
    if ("image" in data) {
      update.image = data.image === "" ? null : (data.image ?? null)
    }

    return UserModel.findByIdAndUpdate(
      toObjectId(id, "userId"),
      { $set: update },
      { returnDocument: "after", runValidators: true }
    )
      .lean<IUser>()
      .exec()
  },

  async updateRoleAndSellerStatus(
    id: string | Types.ObjectId,
    role: UserRole,
    sellerStatus: SellerStatus
  ): Promise<IUser | null> {
    return UserModel.findByIdAndUpdate(
      toObjectId(id, "userId"),
      { $set: { role, sellerStatus } },
      { returnDocument: "after", runValidators: true }
    )
      .lean<IUser>()
      .exec()
  },

  async setBanState(
    id: string | Types.ObjectId,
    isBanned: boolean,
    reason = "",
    bannedUntil: Date | null = null
  ): Promise<IUser | null> {
    return UserModel.findByIdAndUpdate(
      toObjectId(id, "userId"),
      {
        $set: {
          isBanned,
          banReason: isBanned ? reason : "",
          bannedUntil: isBanned ? bannedUntil : null,
        },
      },
      { returnDocument: "after", runValidators: true }
    )
      .lean<IUser>()
      .exec()
  },

  async addToWishlist(
    userId: string | Types.ObjectId,
    listingId: string | Types.ObjectId
  ): Promise<IUser | null> {
    return UserModel.findByIdAndUpdate(
      toObjectId(userId, "userId"),
      { $addToSet: { wishlist: toObjectId(listingId, "listingId") } },
      { returnDocument: "after" }
    )
      .lean<IUser>()
      .exec()
  },

  async removeFromWishlist(
    userId: string | Types.ObjectId,
    listingId: string | Types.ObjectId
  ): Promise<IUser | null> {
    return UserModel.findByIdAndUpdate(
      toObjectId(userId, "userId"),
      { $pull: { wishlist: toObjectId(listingId, "listingId") } },
      { returnDocument: "after" }
    )
      .lean<IUser>()
      .exec()
  },

  async updateRatingAggregate(
    sellerId: string | Types.ObjectId,
    ratingAverage: number,
    ratingCount: number
  ): Promise<IUser | null> {
    return UserModel.findByIdAndUpdate(
      toObjectId(sellerId, "sellerId"),
      {
        $set: {
          ratingAverage: Math.round(ratingAverage * 10) / 10,
          ratingCount,
        },
      },
      { returnDocument: "after", runValidators: true }
    )
      .lean<IUser>()
      .exec()
  },

  async deleteById(id: string | Types.ObjectId): Promise<boolean> {
    const result = await UserModel.findByIdAndDelete(
      toObjectId(id, "userId")
    ).exec()
    return result !== null
  },
}
