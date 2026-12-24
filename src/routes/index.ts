import { Router } from "express"

import { assistantRoutes } from "../modules/assistant/assistant.routes.js"
import { categoryRoutes } from "../modules/categories/category.routes.js"
import { dashboardRoutes } from "../modules/dashboard/dashboard.routes.js"
import { healthRoutes } from "../modules/health/health.routes.js"
import { listingRoutes } from "../modules/listings/listing.routes.js"
import { messageRoutes } from "../modules/messages/message.routes.js"
import { notificationRoutes } from "../modules/notifications/notification.routes.js"
import { orderRoutes } from "../modules/orders/order.routes.js"
import { paymentRoutes } from "../modules/payments/payment.routes.js"
import { reviewRoutes } from "../modules/reviews/review.routes.js"
import { sellerApplicationRoutes } from "../modules/seller-applications/seller-application.routes.js"
import { userRoutes } from "../modules/users/user.routes.js"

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
apiRouter.use("/assistant", assistantRoutes)
apiRouter.use("/notifications", notificationRoutes)
apiRouter.use("/messages", messageRoutes)
