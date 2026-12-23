import mongoose, { type Model, Schema, type Types } from "mongoose"

import {
  COLLECTIONS,
  LIMITS,
  SELLER_STATUSES,
  USER_ROLES,
  type SellerStatus,
  type UserRole,
} from "../../config/constants.js"
import { baseSchemaOptions } from "../../lib/to-json.js"

export interface IUser {
  _id: Types.ObjectId
  name: string
  email: string
  emailVerified: boolean
  image: string | null
  phone?: string
  address?: string
  role: UserRole
  sellerStatus: SellerStatus
  businessName?: string
  businessDescription?: string
  isBanned: boolean
  banReason?: string
  bannedUntil?: Date | null
  wishlist: Types.ObjectId[]
  ratingAverage: number
  ratingCount: number
  createdAt: Date
  updatedAt: Date
}

/**
 * Note on passwords:
 * Credentials are hashed and stored by Better Auth inside its `account`
 * collection (never as a plaintext or duplicate field on `users`).
 */
const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
      maxlength: [80, "Name cannot exceed 80 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      trim: true,
      lowercase: true,
      maxlength: [160, "Email cannot exceed 160 characters"],
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Invalid email address"],
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    image: {
      type: String,
      trim: true,
      default: null,
      validate: {
        validator: (value: string | null) =>
          value === null || value === "" || /^https:\/\/\S+$/i.test(value),
        message: "Profile image URL must start with https://",
      },
    },
    phone: {
      type: String,
      trim: true,
      maxlength: [30, "Phone number cannot exceed 30 characters"],
      default: "",
    },
    address: {
      type: String,
      trim: true,
      maxlength: [240, "Address cannot exceed 240 characters"],
      default: "",
    },
    role: {
      type: String,
      enum: {
        values: USER_ROLES,
        message: "Invalid user role",
      },
      default: "user",
      required: true,
    },
    sellerStatus: {
      type: String,
      enum: {
        values: SELLER_STATUSES,
        message: "Invalid seller status",
      },
      default: "none",
      required: true,
    },
    businessName: {
      type: String,
      trim: true,
      maxlength: [100, "Business name cannot exceed 100 characters"],
      default: "",
    },
    businessDescription: {
      type: String,
      trim: true,
      maxlength: [
        LIMITS.maxBusinessDescriptionLength,
        `Business description cannot exceed ${LIMITS.maxBusinessDescriptionLength} characters`,
      ],
      default: "",
    },
    isBanned: {
      type: Boolean,
      default: false,
      required: true,
    },
    banReason: {
      type: String,
      trim: true,
      maxlength: [300, "Ban reason cannot exceed 300 characters"],
      default: "",
    },
    bannedUntil: {
      type: Date,
      default: null,
    },
    wishlist: {
      type: [Schema.Types.ObjectId],
      ref: "Listing",
      default: [],
    },
    ratingAverage: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    ratingCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTIONS.users,
  }
)

// Indexes
userSchema.index({ email: 1 }, { unique: true, name: "users_email_unique" })
userSchema.index({ role: 1 }, { name: "users_role_idx" })
userSchema.index(
  { role: 1, sellerStatus: 1 },
  { name: "users_role_seller_status_idx" }
)
userSchema.index({ createdAt: -1 }, { name: "users_created_at_idx" })

export const UserModel: Model<IUser> =
  (mongoose.models.User as Model<IUser> | undefined) ??
  mongoose.model<IUser>("User", userSchema)
