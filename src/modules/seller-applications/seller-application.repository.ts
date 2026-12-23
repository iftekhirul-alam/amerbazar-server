import type { Types } from "mongoose"

import type { SellerApplicationStatus } from "../../config/constants.js"
import { toObjectId } from "../../lib/object-id.js"
import {
  type ISellerApplication,
  SellerApplicationModel,
} from "./seller-application.model.js"
import {
  type CreateSellerApplicationInput,
  createSellerApplicationSchema,
  type ReviewSellerApplicationInput,
  reviewSellerApplicationSchema,
} from "./seller-application.schema.js"

export const sellerApplicationRepository = {
  async create(
    input: CreateSellerApplicationInput
  ): Promise<ISellerApplication> {
    const data = createSellerApplicationSchema.parse(input)
    const doc = await SellerApplicationModel.create({
      ...data,
      userId: toObjectId(data.userId, "userId"),
      nidOrDocument: data.nidOrDocument ?? "",
      status: "pending",
    })
    return doc.toObject()
  },

  async findById(
    id: string | Types.ObjectId
  ): Promise<ISellerApplication | null> {
    return SellerApplicationModel.findById(toObjectId(id, "applicationId"))
      .lean<ISellerApplication>()
      .exec()
  },

  async listByUser(
    userId: string | Types.ObjectId
  ): Promise<ISellerApplication[]> {
    return SellerApplicationModel.find({
      userId: toObjectId(userId, "userId"),
    })
      .sort({ createdAt: -1 })
      .lean<ISellerApplication[]>()
      .exec()
  },

  async list(status?: SellerApplicationStatus): Promise<ISellerApplication[]> {
    const filter = status ? { status } : {}
    return SellerApplicationModel.find(filter)
      .sort({ createdAt: -1 })
      .lean<ISellerApplication[]>()
      .exec()
  },

  async review(
    id: string | Types.ObjectId,
    input: ReviewSellerApplicationInput
  ): Promise<ISellerApplication | null> {
    const data = reviewSellerApplicationSchema.parse(input)
    return SellerApplicationModel.findByIdAndUpdate(
      toObjectId(id, "applicationId"),
      {
        $set: {
          status: data.status,
          reviewedBy: toObjectId(data.reviewedBy, "reviewedBy"),
          reviewedAt: new Date(),
          rejectionReason:
            data.status === "rejected" ? (data.rejectionReason ?? "") : "",
        },
      },
      { returnDocument: "after", runValidators: true }
    )
      .lean<ISellerApplication>()
      .exec()
  },

  async deleteById(id: string | Types.ObjectId): Promise<boolean> {
    const result = await SellerApplicationModel.findByIdAndDelete(
      toObjectId(id, "applicationId")
    ).exec()
    return result !== null
  },
}
