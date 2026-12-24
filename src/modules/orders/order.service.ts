import { HttpError } from "../../lib/http-error.js"
import { toObjectId } from "../../lib/object-id.js"
import type { AuthContextUser } from "../../types/express.js"
import { buildPaginationMeta } from "../../utils/pagination.js"
import { listingRepository } from "../listings/listing.repository.js"
import { notifyUser } from "../notifications/notification.service.js"
import { type IOrder, OrderModel } from "./order.model.js"
import { orderRepository } from "./order.repository.js"
import type {
  ListOrdersQueryInput,
  PlaceOrderBodyInput,
} from "./order.schema.js"

function serializeOrder(order: IOrder) {
  return {
    id: String(order._id),
    orderNumber: order.orderNumber,
    buyerId: String(order.buyerId),
    sellerId: String(order.sellerId),
    listingId: String(order.listingId),
    listingSnapshot: order.listingSnapshot,
    amount: order.amount,
    currency: order.currency,
    status: order.status,
    paymentStatus: order.paymentStatus,
    shippingAddress: order.shippingAddress,
    timeline: order.timeline.map((entry) => ({
      status: entry.status,
      at: entry.at,
      by: entry.by ? String(entry.by) : null,
      note: entry.note ?? "",
    })),
    cancelledAt: order.cancelledAt,
    refundedAt: order.refundedAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  }
}

export const orderService = {
  /**
   * Creates an order with server-derived price/seller and atomically reserves
   * the unique pre-owned listing so concurrent buyers cannot double-purchase.
   */
  async placeOrder(buyer: AuthContextUser, input: PlaceOrderBodyInput) {
    const listing = await listingRepository.findById(input.listingId)
    if (!listing || listing.status !== "active") {
      throw new HttpError(404, "Active listing not found")
    }

    if (String(listing.sellerId) === buyer.id) {
      throw new HttpError(400, "Buyers cannot purchase their own listing")
    }

    const order = await orderRepository.create({
      buyerId: buyer.id,
      sellerId: String(listing.sellerId),
      listingId: String(listing._id),
      listingSnapshot: {
        title: listing.title,
        image: listing.images[0] ?? "",
        price: listing.price,
        condition: listing.condition,
      },
      amount: listing.price,
      currency: listing.currency,
      shippingAddress: input.shippingAddress,
    })

    const reserved = await listingRepository.reserveListing(
      listing._id,
      buyer.id,
      order._id
    )
    if (!reserved) {
      await orderRepository.deleteById(order._id)
      throw new HttpError(409, "Listing is currently reserved by another buyer")
    }

    void notifyUser({
      userId: order.buyerId,
      type: "order_placed",
      title: `Order placed: ${order.orderNumber}`,
      message: `Your order for "${listing.title}" (${order.currency} ${order.amount.toLocaleString("en-US")}) is reserved. Complete payment to confirm it.`,
      link: `/dashboard/user/orders/${String(order._id)}`,
      ctaLabel: "Complete Payment",
      metadata: { orderId: String(order._id) },
    })
    void notifyUser({
      userId: order.sellerId,
      type: "order_placed",
      title: `New order received: ${order.orderNumber}`,
      message: `A buyer placed an order for "${listing.title}". We will notify you once payment is verified.`,
      link: `/dashboard/user/orders/${String(order._id)}`,
      metadata: { orderId: String(order._id) },
    })

    return serializeOrder(order)
  },

  async getById(actor: AuthContextUser, orderId: string) {
    const order = await orderRepository.findById(orderId)
    if (!order) throw new HttpError(404, "Order not found")

    const isBuyer = String(order.buyerId) === actor.id
    const isSeller = String(order.sellerId) === actor.id
    if (!isBuyer && !isSeller && actor.role !== "admin") {
      throw new HttpError(403, "You do not have access to this order")
    }

    return serializeOrder(order)
  },

  async list(
    filter: Record<string, unknown>,
    query: ListOrdersQueryInput
  ) {
    if (query.status) filter.status = query.status
    if (query.paymentStatus) filter.paymentStatus = query.paymentStatus

    const skip = (query.page - 1) * query.limit
    const [items, total] = await Promise.all([
      OrderModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean<IOrder[]>()
        .exec(),
      OrderModel.countDocuments(filter).exec(),
    ])

    return {
      items: items.map(serializeOrder),
      meta: buildPaginationMeta(query.page, query.limit, total),
    }
  },

  async listForBuyer(buyerId: string, query: ListOrdersQueryInput) {
    return this.list({ buyerId: toObjectId(buyerId, "buyerId") }, query)
  },

  async listForSeller(sellerId: string, query: ListOrdersQueryInput) {
    return this.list({ sellerId: toObjectId(sellerId, "sellerId") }, query)
  },

  async listAdmin(query: ListOrdersQueryInput) {
    return this.list({}, query)
  },

  async markShipped(actor: AuthContextUser, orderId: string, note = "") {
    const order = await orderRepository.findById(orderId)
    if (!order) throw new HttpError(404, "Order not found")

    if (String(order.sellerId) !== actor.id && actor.role !== "admin") {
      throw new HttpError(403, "Only the seller or admin may mark shipped")
    }
    if (order.status !== "confirmed" || order.paymentStatus !== "paid") {
      throw new HttpError(409, "Only paid, confirmed orders can be shipped")
    }

    const updated = await orderRepository.transitionStatus(orderId, {
      status: "shipped",
      by: actor.id,
      note: note || "Order shipped by seller",
    })
    void notifyUser({
      userId: order.buyerId,
      type: "order_shipped",
      title: `Order shipped: ${order.orderNumber}`,
      message: `Your order for "${order.listingSnapshot.title}" has been shipped. Confirm delivery once you inspect the item.`,
      link: `/dashboard/user/orders/${String(order._id)}`,
      ctaLabel: "Track Order",
      metadata: { orderId: String(order._id) },
    })
    return serializeOrder(updated!)
  },

  async markDelivered(actor: AuthContextUser, orderId: string, note = "") {
    const order = await orderRepository.findById(orderId)
    if (!order) throw new HttpError(404, "Order not found")

    if (String(order.buyerId) !== actor.id && actor.role !== "admin") {
      throw new HttpError(403, "Only the buyer or admin may confirm delivery")
    }
    if (order.status !== "shipped") {
      throw new HttpError(409, "Only shipped orders can be marked delivered")
    }

    const updated = await orderRepository.transitionStatus(orderId, {
      status: "delivered",
      by: actor.id,
      note: note || "Delivery confirmed",
    })
    void notifyUser({
      userId: order.sellerId,
      type: "order_delivered",
      title: `Order delivered: ${order.orderNumber}`,
      message: `The buyer confirmed delivery for "${order.listingSnapshot.title}". Thank you for selling on AmerBazar!`,
      link: `/dashboard/user/orders/${String(order._id)}`,
      metadata: { orderId: String(order._id) },
    })
    return serializeOrder(updated!)
  },

  async cancel(actor: AuthContextUser, orderId: string, note = "") {
    const order = await orderRepository.findById(orderId)
    if (!order) throw new HttpError(404, "Order not found")

    const isBuyer = String(order.buyerId) === actor.id
    if (!isBuyer && actor.role !== "admin") {
      throw new HttpError(403, "Only the buyer or admin may cancel this order")
    }
    if (order.status !== "pending" || order.paymentStatus !== "unpaid") {
      throw new HttpError(
        409,
        "Only pending, unpaid orders can be cancelled directly"
      )
    }

    const updated = await orderRepository.transitionStatus(orderId, {
      status: "cancelled",
      by: actor.id,
      note: note || "Order cancelled",
    })
    await listingRepository.releaseReservation(order.listingId, order._id)
    void notifyUser({
      userId: order.sellerId,
      type: "order_cancelled",
      title: `Order cancelled: ${order.orderNumber}`,
      message: `The unpaid order for "${order.listingSnapshot.title}" was cancelled and the listing is available again.`,
      link: `/dashboard/user/orders/${String(order._id)}`,
      metadata: { orderId: String(order._id) },
    })
    return serializeOrder(updated!)
  },
}
