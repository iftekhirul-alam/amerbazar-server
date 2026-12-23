import { Router } from "express"

import { categoryRoutes } from "../modules/categories/category.routes"
import { dashboardRoutes } from "../modules/dashboard/dashboard.routes"
import { healthRoutes } from "../modules/health/health.routes"
import { listingRoutes } from "../modules/listings/listing.routes"
import { orderRoutes } from "../modules/orders/order.routes"
import { paymentRoutes } from "../modules/payments/payment.routes"
import { reviewRoutes } from "../modules/reviews/review.routes"
import { sellerApplicationRoutes } from "../modules/seller-applications/seller-application.routes"
import { userRoutes } from "../modules/users/user.routes"

export const apiRouter = Router()

apiRouter.use("/health", healthRoutes)
apiRouter.use("/users", userRoutes)
apiRouter.use("/categories", categoryRoutes)
apiRouter.use("/listings", listingRoutes)
apiRouter.use("/orders", orderRoutes)
apiRouter.use("/payments", paymentRoutes)
apiRouter.use("/reviews", reviewRoutes)
apiRouter.use("/seller-applications", sellerApplicationRoutes)
apiRouter.use("/dashboard", dashboardRoutes)
