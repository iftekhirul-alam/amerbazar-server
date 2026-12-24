import { HttpError } from "../../lib/http-error.js"
import type { AuthContextUser } from "../../types/express.js"
import { buildPaginationMeta } from "../../utils/pagination.js"
import { notifyUser } from "../notifications/notification.service.js"
import { userRepository } from "../users/user.repository.js"
import {
  type ISellerApplication,
  SellerApplicationModel,
} from "./seller-application.model.js"
import { sellerApplicationRepository } from "./seller-application.repository.js"
import type {
  ApplySellerBodyInput,
  ListSellerApplicationsQueryInput,
  ReviewSellerBodyInput,
} from "./seller-application.schema.js"

function serializeApplication(app: ISellerApplication, includeDocument = false) {
  return {
    id: String(app._id),
    userId: String(app.userId),
    businessName: app.businessName,
    businessDescription: app.businessDescription,
    ...(includeDocument ? { nidOrDocument: app.nidOrDocument } : {}),
    status: app.status,
    reviewedBy: app.reviewedBy ? String(app.reviewedBy) : null,
    reviewedAt: app.reviewedAt,
    rejectionReason: app.rejectionReason,
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
  }
}

export const sellerApplicationService = {
  async apply(applicant: AuthContextUser, input: ApplySellerBodyInput) {
    if (applicant.role === "seller" && applicant.sellerStatus === "approved") {
      throw new HttpError(409, "Account is already an approved seller")
    }
    if (applicant.role === "admin") {
      throw new HttpError(400, "Admin accounts cannot apply to be sellers")
    }

    const created = await sellerApplicationRepository.create({
      userId: applicant.id,
      businessName: input.businessName,
      businessDescription: input.businessDescription,
      nidOrDocument: input.nidOrDocument,
    })

    await userRepository.updateRoleAndSellerStatus(
      applicant.id,
      applicant.role,
      "pending"
    )

    return serializeApplication(created, true)
  },

  async listMine(userId: string) {
    const items = await sellerApplicationRepository.listByUser(userId)
    return items.map((app) => serializeApplication(app, true))
  },

  async listAdmin(query: ListSellerApplicationsQueryInput) {
    const filter: Record<string, unknown> = {}
    if (query.status) filter.status = query.status

    const skip = (query.page - 1) * query.limit
    const [items, total] = await Promise.all([
      SellerApplicationModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean<ISellerApplication[]>()
        .exec(),
      SellerApplicationModel.countDocuments(filter).exec(),
    ])

    return {
      items: items.map((app) => serializeApplication(app, true)),
      meta: buildPaginationMeta(query.page, query.limit, total),
    }
  },

  async review(
    adminId: string,
    applicationId: string,
    input: ReviewSellerBodyInput
  ) {
    const existing = await sellerApplicationRepository.findById(applicationId)
    if (!existing) throw new HttpError(404, "Seller application not found")
    if (existing.status !== "pending") {
      throw new HttpError(409, "Only pending applications can be reviewed")
    }

    const reviewed = await sellerApplicationRepository.review(applicationId, {
      status: input.status,
      reviewedBy: adminId,
      rejectionReason: input.rejectionReason,
    })
    if (!reviewed) throw new HttpError(404, "Seller application not found")

    if (input.status === "approved") {
      await userRepository.updateRoleAndSellerStatus(
        existing.userId,
        "seller",
        "approved"
      )
      await userRepository.updateProfile(existing.userId, {
        businessName: existing.businessName,
        businessDescription: existing.businessDescription,
      })
      void notifyUser({
        userId: existing.userId,
        type: "seller_approved",
        title: "Seller application approved!",
        message: `Congratulations! "${existing.businessName}" is now approved on AmerBazar. You can start creating listings from your Seller Hub.`,
        link: "/dashboard/seller/listings",
        ctaLabel: "Go to Seller Hub",
        metadata: { applicationId: String(reviewed._id) },
      })
    } else {
      const applicant = await userRepository.findById(existing.userId)
      await userRepository.updateRoleAndSellerStatus(
        existing.userId,
        applicant?.role === "seller" ? "seller" : "user",
        "rejected"
      )
      void notifyUser({
        userId: existing.userId,
        type: "seller_rejected",
        title: "Seller application update",
        message: `Your seller application for "${existing.businessName}" was not approved.${input.rejectionReason ? ` Reason: ${input.rejectionReason}` : ""}`,
        link: "/become-a-seller",
        metadata: { applicationId: String(reviewed._id) },
      })
    }

    return serializeApplication(reviewed, true)
  },
}
