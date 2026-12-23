import { Router } from "express"

import {
  requireApprovedSeller,
  requireAuth,
  requireRole,
} from "../../middlewares/auth.middleware"
import { asyncHandler } from "../../utils/async-handler"
import { dashboardController } from "./dashboard.controller"

export const dashboardRoutes = Router()

dashboardRoutes.get(
  "/buyer/summary",
  requireAuth,
  asyncHandler(dashboardController.buyerSummary)
)
dashboardRoutes.get(
  "/seller/summary",
  requireApprovedSeller,
  asyncHandler(dashboardController.sellerSummary)
)
dashboardRoutes.get(
  "/admin/summary",
  requireRole("admin"),
  asyncHandler(dashboardController.adminSummary)
)
