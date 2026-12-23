import mongoose, { type Model, Schema, type Types } from "mongoose"

import {
  COLLECTIONS,
  LIMITS,
  SELLER_APPLICATION_STATUSES,
  type SellerApplicationStatus,
} from "../../config/constants.js"
import { baseSchemaOptions } from "../../lib/to-json.js"

export interface ISellerApplication {
  _id: Types.ObjectId
  userId: Types.ObjectId
  businessName: string
  businessDescription: string
  nidOrDocument: string
  status: SellerApplicationStatus
  reviewedBy: Types.ObjectId | null
  reviewedAt: Date | null
  rejectionReason: string
  createdAt: Date
  updatedAt: Date
}

/**
 * Note on `nidOrDocument`:
 * Identity documents must be stored in private storage (never public ImgBB)
 * and accessed only via admin-authorized signed URLs or authenticated streams.
 */
const sellerApplicationSchema = new Schema<ISellerApplication>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Applicant userId is required"],
    },
    businessName: {
      type: String,
      required: [true, "Business name is required"],
      trim: true,
      minlength: [2, "Business name must be at least 2 characters"],
      maxlength: [100, "Business name cannot exceed 100 characters"],
    },
    businessDescription: {
      type: String,
      required: [true, "Business description is required"],
      trim: true,
      minlength: [10, "Business description must be at least 10 characters"],
      maxlength: [
        LIMITS.maxBusinessDescriptionLength,
        `Business description cannot exceed ${LIMITS.maxBusinessDescriptionLength} characters`,
      ],
    },
    nidOrDocument: {
      type: String,
      trim: true,
      default: "",
      maxlength: [500, "Document reference cannot exceed 500 characters"],
    },
    status: {
      type: String,
      enum: {
        values: SELLER_APPLICATION_STATUSES,
        message: "Invalid seller application status",
      },
      default: "pending",
      required: true,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: [400, "Rejection reason cannot exceed 400 characters"],
      default: "",
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTIONS.sellerApplications,
  }
)

// Indexes — block duplicate open ("pending") applications per user.
sellerApplicationSchema.index(
  { userId: 1, createdAt: -1 },
  { name: "seller_apps_user_created_idx" }
)
sellerApplicationSchema.index(
  { status: 1, createdAt: -1 },
  { name: "seller_apps_status_created_idx" }
)
sellerApplicationSchema.index(
  { userId: 1 },
  {
    unique: true,
    name: "seller_apps_one_pending_per_user",
    partialFilterExpression: { status: "pending" },
  }
)

export const SellerApplicationModel: Model<ISellerApplication> =
  (mongoose.models.SellerApplication as Model<ISellerApplication> | undefined) ??
  mongoose.model<ISellerApplication>(
    "SellerApplication",
    sellerApplicationSchema
  )
