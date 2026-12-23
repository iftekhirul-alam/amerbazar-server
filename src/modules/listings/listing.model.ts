import mongoose, { type Model, Schema, type Types } from "mongoose"

import {
  COLLECTIONS,
  DEFAULT_CURRENCY,
  LIMITS,
  LISTING_CONDITIONS,
  LISTING_STATUSES,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type ListingCondition,
  type ListingStatus,
} from "../../config/constants.js"
import { baseSchemaOptions } from "../../lib/to-json.js"

export interface IListingReservation {
  buyerId: Types.ObjectId
  orderId: Types.ObjectId
  expiresAt: Date
}

export interface IListing {
  _id: Types.ObjectId
  title: string
  slug: string
  description: string
  images: string[]
  price: number
  currency: CurrencyCode
  categoryId: Types.ObjectId
  condition: ListingCondition
  location: string
  sellerId: Types.ObjectId
  status: ListingStatus
  rejectionReason: string
  isFeatured: boolean
  views: number
  ratingAverage: number
  ratingCount: number
  approvedAt: Date | null
  approvedBy: Types.ObjectId | null
  reservation: IListingReservation | null
  createdAt: Date
  updatedAt: Date
}

const reservationSchema = new Schema<IListingReservation>(
  {
    buyerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    expiresAt: { type: Date, required: true },
  },
  { _id: false }
)

const listingSchema = new Schema<IListing>(
  {
    title: {
      type: String,
      required: [true, "Listing title is required"],
      trim: true,
      minlength: [
        LIMITS.minListingTitleLength,
        `Title must be at least ${LIMITS.minListingTitleLength} characters`,
      ],
      maxlength: [
        LIMITS.maxListingTitleLength,
        `Title cannot exceed ${LIMITS.maxListingTitleLength} characters`,
      ],
    },
    slug: {
      type: String,
      required: [true, "Listing slug is required"],
      trim: true,
      lowercase: true,
      maxlength: [120, "Slug cannot exceed 120 characters"],
      match: [
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Slug may contain lowercase letters, numbers, and hyphens only",
      ],
    },
    description: {
      type: String,
      required: [true, "Description is required"],
      trim: true,
      minlength: [
        LIMITS.minListingDescriptionLength,
        `Description must be at least ${LIMITS.minListingDescriptionLength} characters`,
      ],
      maxlength: [
        LIMITS.maxListingDescriptionLength,
        `Description cannot exceed ${LIMITS.maxListingDescriptionLength} characters`,
      ],
    },
    images: {
      type: [String],
      required: [true, "At least one listing image is required"],
      validate: [
        {
          validator: (urls: string[]) =>
            urls.length >= LIMITS.minListingImages &&
            urls.length <= LIMITS.maxListingImages,
          message: `Listings must include between ${LIMITS.minListingImages} and ${LIMITS.maxListingImages} images`,
        },
        {
          validator: (urls: string[]) =>
            urls.every((url) => /^https:\/\/\S+$/i.test(url)),
          message: "All listing image URLs must start with https://",
        },
      ],
    },
    price: {
      type: Number,
      required: [true, "Price is required"],
      min: [0, "Price cannot be negative"],
      max: [
        LIMITS.maxListingPrice,
        `Price cannot exceed ${LIMITS.maxListingPrice}`,
      ],
    },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: DEFAULT_CURRENCY,
      required: true,
    },
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      required: [true, "Category is required"],
    },
    condition: {
      type: String,
      enum: {
        values: LISTING_CONDITIONS,
        message: "Invalid item condition",
      },
      required: [true, "Item condition is required"],
    },
    location: {
      type: String,
      required: [true, "Location is required"],
      trim: true,
      maxlength: [
        LIMITS.maxLocationLength,
        `Location cannot exceed ${LIMITS.maxLocationLength} characters`,
      ],
    },
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Seller is required"],
    },
    status: {
      type: String,
      enum: {
        values: LISTING_STATUSES,
        message: "Invalid listing status",
      },
      default: "pending",
      required: true,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: [400, "Rejection reason cannot exceed 400 characters"],
      default: "",
    },
    isFeatured: {
      type: Boolean,
      default: false,
      required: true,
    },
    views: {
      type: Number,
      default: 0,
      min: 0,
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
    approvedAt: {
      type: Date,
      default: null,
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reservation: {
      type: reservationSchema,
      default: null,
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTIONS.listings,
  }
)

// Indexes
listingSchema.index({ slug: 1 }, { unique: true, name: "listings_slug_unique" })
listingSchema.index(
  { status: 1, createdAt: -1 },
  { name: "listings_status_created_idx" }
)
listingSchema.index({ status: 1, price: 1 }, { name: "listings_status_price_idx" })
listingSchema.index(
  { categoryId: 1, status: 1 },
  { name: "listings_category_status_idx" }
)
listingSchema.index(
  { sellerId: 1, status: 1 },
  { name: "listings_seller_status_idx" }
)
listingSchema.index(
  { isFeatured: -1, status: 1 },
  { name: "listings_featured_status_idx" }
)
listingSchema.index({ status: 1, views: -1 }, { name: "listings_status_views_idx" })
listingSchema.index(
  { title: "text", description: "text", location: "text" },
  {
    name: "listings_text_search_idx",
    weights: { title: 10, location: 4, description: 2 },
  }
)

export const ListingModel: Model<IListing> =
  (mongoose.models.Listing as Model<IListing> | undefined) ??
  mongoose.model<IListing>("Listing", listingSchema)
