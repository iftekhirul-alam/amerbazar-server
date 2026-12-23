import { toObjectId } from "../../lib/object-id.js"
import { CategoryModel } from "../categories/category.model.js"
import { ListingModel } from "../listings/listing.model.js"
import { OrderModel } from "../orders/order.model.js"
import { PaymentModel } from "../payments/payment.model.js"
import { ReviewModel } from "../reviews/review.model.js"
import { SellerApplicationModel } from "../seller-applications/seller-application.model.js"
import { UserModel } from "../users/user.model.js"

function toCountMap(rows: { _id: string; count: number }[]) {
  const map: Record<string, number> = {}
  for (const row of rows) {
    map[String(row._id)] = row.count
  }
  return map
}

export const dashboardService = {
  async getBuyerSummary(userId: string) {
    const buyerObjectId = toObjectId(userId, "userId")

    const [user, orderStats, spendStats, recentOrders, reviewCount] =
      await Promise.all([
        UserModel.findById(buyerObjectId).select("wishlist").lean().exec(),
        OrderModel.aggregate<{ _id: string; count: number }>([
          { $match: { buyerId: buyerObjectId } },
          { $group: { _id: "$status", count: { $sum: 1 } } },
        ]).exec(),
        OrderModel.aggregate<{ _id: null; totalSpent: number }>([
          { $match: { buyerId: buyerObjectId, paymentStatus: "paid" } },
          { $group: { _id: null, totalSpent: { $sum: "$amount" } } },
        ]).exec(),
        OrderModel.find({ buyerId: buyerObjectId })
          .sort({ createdAt: -1 })
          .limit(5)
          .select("orderNumber listingSnapshot amount currency status paymentStatus createdAt")
          .lean()
          .exec(),
        ReviewModel.countDocuments({ reviewerId: buyerObjectId }).exec(),
      ])

    const byStatus = toCountMap(orderStats)
    const totalOrders = Object.values(byStatus).reduce((a, b) => a + b, 0)

    return {
      totals: {
        orders: totalOrders,
        activeOrders:
          (byStatus.pending ?? 0) +
          (byStatus.confirmed ?? 0) +
          (byStatus.shipped ?? 0),
        deliveredOrders: byStatus.delivered ?? 0,
        wishlistCount: user?.wishlist?.length ?? 0,
        reviewsWritten: reviewCount,
        totalSpent: spendStats[0]?.totalSpent ?? 0,
      },
      ordersByStatus: byStatus,
      recentOrders: recentOrders.map((order) => ({
        id: String(order._id),
        orderNumber: order.orderNumber,
        listingTitle: order.listingSnapshot.title,
        listingImage: order.listingSnapshot.image,
        amount: order.amount,
        currency: order.currency,
        status: order.status,
        paymentStatus: order.paymentStatus,
        createdAt: order.createdAt,
      })),
    }
  },

  async getSellerSummary(sellerId: string) {
    const sellerObjectId = toObjectId(sellerId, "sellerId")

    const [
      seller,
      listingStats,
      viewStats,
      orderStats,
      revenueStats,
      monthlyRevenue,
      recentOrders,
    ] = await Promise.all([
      UserModel.findById(sellerObjectId)
        .select("ratingAverage ratingCount sellerStatus businessName")
        .lean()
        .exec(),
      ListingModel.aggregate<{ _id: string; count: number }>([
        { $match: { sellerId: sellerObjectId } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]).exec(),
      ListingModel.aggregate<{ _id: null; totalViews: number }>([
        { $match: { sellerId: sellerObjectId } },
        { $group: { _id: null, totalViews: { $sum: "$views" } } },
      ]).exec(),
      OrderModel.aggregate<{ _id: string; count: number }>([
        { $match: { sellerId: sellerObjectId } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]).exec(),
      OrderModel.aggregate<{ _id: null; totalRevenue: number }>([
        { $match: { sellerId: sellerObjectId, paymentStatus: "paid" } },
        { $group: { _id: null, totalRevenue: { $sum: "$amount" } } },
      ]).exec(),
      OrderModel.aggregate<{
        _id: { year: number; month: number }
        revenue: number
        orders: number
      }>([
        { $match: { sellerId: sellerObjectId, paymentStatus: "paid" } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            revenue: { $sum: "$amount" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
        { $limit: 12 },
      ]).exec(),
      OrderModel.find({ sellerId: sellerObjectId })
        .sort({ createdAt: -1 })
        .limit(5)
        .select("orderNumber listingSnapshot amount currency status paymentStatus createdAt")
        .lean()
        .exec(),
    ])

    const listingsByStatus = toCountMap(listingStats)
    const ordersByStatus = toCountMap(orderStats)

    return {
      totals: {
        listings: Object.values(listingsByStatus).reduce((a, b) => a + b, 0),
        activeListings: listingsByStatus.active ?? 0,
        pendingListings: listingsByStatus.pending ?? 0,
        soldListings: listingsByStatus.sold ?? 0,
        totalViews: viewStats[0]?.totalViews ?? 0,
        orders: Object.values(ordersByStatus).reduce((a, b) => a + b, 0),
        totalRevenue: revenueStats[0]?.totalRevenue ?? 0,
        ratingAverage: seller?.ratingAverage ?? 0,
        ratingCount: seller?.ratingCount ?? 0,
      },
      listingsByStatus,
      ordersByStatus,
      monthlyRevenue: monthlyRevenue.map((row) => ({
        month: `${row._id.year}-${String(row._id.month).padStart(2, "0")}`,
        revenue: row.revenue,
        orders: row.orders,
      })),
      recentOrders: recentOrders.map((order) => ({
        id: String(order._id),
        orderNumber: order.orderNumber,
        listingTitle: order.listingSnapshot.title,
        amount: order.amount,
        currency: order.currency,
        status: order.status,
        paymentStatus: order.paymentStatus,
        createdAt: order.createdAt,
      })),
    }
  },

  async getAdminSummary() {
    const [
      userRoles,
      pendingApplications,
      listingStats,
      categoryCount,
      orderStats,
      paymentTotals,
      monthlyVolume,
      reviewCount,
    ] = await Promise.all([
      UserModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: "$role", count: { $sum: 1 } } },
      ]).exec(),
      SellerApplicationModel.countDocuments({ status: "pending" }).exec(),
      ListingModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]).exec(),
      CategoryModel.countDocuments({ isActive: true }).exec(),
      OrderModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]).exec(),
      PaymentModel.aggregate<{
        _id: string
        count: number
        amount: number
      }>([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            amount: { $sum: "$amount" },
          },
        },
      ]).exec(),
      OrderModel.aggregate<{
        _id: { year: number; month: number }
        volume: number
        orders: number
      }>([
        { $match: { paymentStatus: "paid" } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            volume: { $sum: "$amount" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
        { $limit: 12 },
      ]).exec(),
      ReviewModel.countDocuments().exec(),
    ])

    const usersByRole = toCountMap(userRoles)
    const listingsByStatus = toCountMap(listingStats)
    const ordersByStatus = toCountMap(orderStats)
    const paidSummary = paymentTotals.find((row) => row._id === "paid")

    return {
      totals: {
        users: Object.values(usersByRole).reduce((a, b) => a + b, 0),
        buyers: usersByRole.user ?? 0,
        sellers: usersByRole.seller ?? 0,
        admins: usersByRole.admin ?? 0,
        pendingSellerApplications: pendingApplications,
        activeCategories: categoryCount,
        listings: Object.values(listingsByStatus).reduce((a, b) => a + b, 0),
        pendingListings: listingsByStatus.pending ?? 0,
        activeListings: listingsByStatus.active ?? 0,
        orders: Object.values(ordersByStatus).reduce((a, b) => a + b, 0),
        paidPaymentsCount: paidSummary?.count ?? 0,
        grossMerchandiseVolume: paidSummary?.amount ?? 0,
        reviews: reviewCount,
      },
      usersByRole,
      listingsByStatus,
      ordersByStatus,
      monthlyVolume: monthlyVolume.map((row) => ({
        month: `${row._id.year}-${String(row._id.month).padStart(2, "0")}`,
        volume: row.volume,
        orders: row.orders,
      })),
    }
  },
}
