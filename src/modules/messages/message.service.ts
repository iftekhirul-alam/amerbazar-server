import { HttpError } from "../../lib/http-error.js"
import { toObjectId } from "../../lib/object-id.js"
import type { AuthContextUser } from "../../types/express.js"
import { type IListing, ListingModel } from "../listings/listing.model.js"
import { notifyUser } from "../notifications/notification.service.js"
import { type IOrder, OrderModel } from "../orders/order.model.js"
import { type IUser, UserModel } from "../users/user.model.js"
import { ConversationModel, type IConversation } from "./conversation.model.js"
import { type IMessage, MessageModel } from "./message.model.js"
import type {
  SendMessageBodyInput,
  StartConversationBodyInput,
} from "./message.schema.js"

async function hydrateConversations(
  convos: IConversation[],
  viewerId: string
) {
  if (convos.length === 0) return []

  const listingIds = Array.from(new Set(convos.map((c) => String(c.listingId))))
  const peerIds = Array.from(
    new Set(
      convos.map((c) =>
        String(c.buyerId) === viewerId ? String(c.sellerId) : String(c.buyerId)
      )
    )
  )

  const [listings, users] = await Promise.all([
    ListingModel.find({ _id: { $in: listingIds } })
      .select({ title: 1, slug: 1, images: 1, price: 1, currency: 1, status: 1 })
      .lean<Pick<IListing, "_id" | "title" | "slug" | "images" | "price" | "currency" | "status">[]>()
      .exec(),
    UserModel.find({ _id: { $in: peerIds } })
      .select({ name: 1, businessName: 1, image: 1, role: 1 })
      .lean<Pick<IUser, "_id" | "name" | "businessName" | "image" | "role">[]>()
      .exec(),
  ])

  const listingMap = new Map(listings.map((l) => [String(l._id), l]))
  const userMap = new Map(users.map((u) => [String(u._id), u]))

  return convos.map((c) => {
    const isBuyer = String(c.buyerId) === viewerId
    const peerId = isBuyer ? String(c.sellerId) : String(c.buyerId)
    const listing = listingMap.get(String(c.listingId))
    const peer = userMap.get(peerId)
    return {
      id: String(c._id),
      listingId: String(c.listingId),
      orderId: c.orderId ? String(c.orderId) : null,
      buyerId: String(c.buyerId),
      sellerId: String(c.sellerId),
      viewerRole: isBuyer ? ("buyer" as const) : ("seller" as const),
      unreadCount: isBuyer ? c.buyerUnreadCount : c.sellerUnreadCount,
      lastMessageText: c.lastMessageText,
      lastMessageAt: c.lastMessageAt,
      lastSenderId: c.lastSenderId ? String(c.lastSenderId) : null,
      listing: listing
        ? {
            id: String(listing._id),
            title: listing.title,
            slug: listing.slug,
            image: listing.images[0] ?? "",
            price: listing.price,
            currency: listing.currency,
            status: listing.status,
          }
        : null,
      peer: peer
        ? {
            id: String(peer._id),
            name: peer.businessName || peer.name,
            image: peer.image ?? "",
            role: peer.role,
          }
        : { id: peerId, name: "AmerBazar Member", image: "", role: "user" },
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }
  })
}

function serializeMessage(msg: IMessage) {
  return {
    id: String(msg._id),
    conversationId: String(msg.conversationId),
    senderId: String(msg.senderId),
    body: msg.body,
    createdAt: msg.createdAt,
  }
}

async function assertParticipant(conversationId: string, actor: AuthContextUser) {
  const convo = await ConversationModel.findById(
    toObjectId(conversationId, "conversationId")
  )
    .lean<IConversation>()
    .exec()
  if (!convo) throw new HttpError(404, "Conversation not found")

  const isBuyer = String(convo.buyerId) === actor.id
  const isSeller = String(convo.sellerId) === actor.id
  if (!isBuyer && !isSeller && actor.role !== "admin") {
    throw new HttpError(403, "You do not have access to this conversation")
  }
  return { convo, isBuyer, isSeller }
}

export const messageService = {
  async startOrGetConversation(
    actor: AuthContextUser,
    input: StartConversationBodyInput
  ) {
    const listing = await ListingModel.findById(
      toObjectId(input.listingId, "listingId")
    )
      .lean<IListing>()
      .exec()
    if (!listing) throw new HttpError(404, "Listing not found")

    let buyerId = actor.id
    const sellerId = String(listing.sellerId)

    // When initiated from an order, resolve the actual buyer so a seller can message their buyer.
    if (input.orderId) {
      const order = await OrderModel.findById(toObjectId(input.orderId, "orderId"))
        .lean<IOrder>()
        .exec()
      if (!order) throw new HttpError(404, "Order not found")
      if (
        String(order.buyerId) !== actor.id &&
        String(order.sellerId) !== actor.id &&
        actor.role !== "admin"
      ) {
        throw new HttpError(403, "You do not have access to this order")
      }
      buyerId = String(order.buyerId)
    } else if (buyerId === sellerId) {
      throw new HttpError(400, "You cannot message yourself about your own listing")
    } else if (listing.status !== "active") {
      throw new HttpError(404, "Active listing not found")
    }

    let convo = await ConversationModel.findOne({
      listingId: listing._id,
      buyerId: toObjectId(buyerId, "buyerId"),
      sellerId: toObjectId(sellerId, "sellerId"),
    })
      .lean<IConversation>()
      .exec()

    if (!convo) {
      const created = await ConversationModel.create({
        listingId: listing._id,
        orderId: input.orderId ? toObjectId(input.orderId, "orderId") : null,
        buyerId: toObjectId(buyerId, "buyerId"),
        sellerId: toObjectId(sellerId, "sellerId"),
        lastMessageAt: new Date(),
      })
      convo = created.toObject()
    } else if (input.orderId && !convo.orderId) {
      const updated = await ConversationModel.findByIdAndUpdate(
        convo._id,
        { $set: { orderId: toObjectId(input.orderId, "orderId") } },
        { returnDocument: "after" }
      )
        .lean<IConversation>()
        .exec()
      if (updated) convo = updated
    }

    if (input.initialMessage) {
      await this.sendMessage(actor, String(convo._id), {
        body: input.initialMessage,
      })
      const refreshed = await ConversationModel.findById(convo._id)
        .lean<IConversation>()
        .exec()
      if (refreshed) convo = refreshed
    }

    const [hydrated] = await hydrateConversations([convo], actor.id)
    return hydrated!
  },

  async listConversations(actor: AuthContextUser) {
    const uid = toObjectId(actor.id, "userId")
    const convos = await ConversationModel.find({
      $or: [{ buyerId: uid }, { sellerId: uid }],
    })
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .limit(50)
      .lean<IConversation[]>()
      .exec()

    return hydrateConversations(convos, actor.id)
  },

  async getConversationDetail(actor: AuthContextUser, conversationId: string) {
    const { convo } = await assertParticipant(conversationId, actor)
    const messages = await MessageModel.find({ conversationId: convo._id })
      .sort({ createdAt: 1 })
      .limit(200)
      .lean<IMessage[]>()
      .exec()

    const [hydrated] = await hydrateConversations([convo], actor.id)
    return {
      conversation: hydrated!,
      messages: messages.map(serializeMessage),
    }
  },

  async sendMessage(
    actor: AuthContextUser,
    conversationId: string,
    input: SendMessageBodyInput
  ) {
    const { convo, isBuyer } = await assertParticipant(conversationId, actor)

    const created = await MessageModel.create({
      conversationId: convo._id,
      senderId: toObjectId(actor.id, "senderId"),
      body: input.body,
    })

    const incField = isBuyer ? "sellerUnreadCount" : "buyerUnreadCount"
    const recipientId = isBuyer ? convo.sellerId : convo.buyerId

    await ConversationModel.findByIdAndUpdate(convo._id, {
      $set: {
        lastMessageText: input.body.slice(0, 240),
        lastMessageAt: created.createdAt,
        lastSenderId: toObjectId(actor.id, "senderId"),
      },
      $inc: { [incField]: 1 },
    }).exec()

    const listing = await ListingModel.findById(convo.listingId)
      .select({ title: 1 })
      .lean<Pick<IListing, "title">>()
      .exec()

    void notifyUser({
      userId: recipientId,
      type: "new_message",
      title: `New message about ${listing?.title ?? "a listing"}`,
      message: input.body.slice(0, 180),
      link: `/dashboard/messages?conversation=${String(convo._id)}`,
      metadata: { conversationId: String(convo._id) },
    })

    return serializeMessage(created.toObject())
  },

  async markRead(actor: AuthContextUser, conversationId: string) {
    const { convo, isBuyer } = await assertParticipant(conversationId, actor)
    const field = isBuyer ? "buyerUnreadCount" : "sellerUnreadCount"
    await ConversationModel.findByIdAndUpdate(convo._id, {
      $set: { [field]: 0 },
    }).exec()
    return { conversationId: String(convo._id), read: true }
  },

  async getUnreadCount(actor: AuthContextUser) {
    const uid = toObjectId(actor.id, "userId")
    const convos = await ConversationModel.find({
      $or: [{ buyerId: uid }, { sellerId: uid }],
    })
      .select({ buyerId: 1, buyerUnreadCount: 1, sellerUnreadCount: 1 })
      .lean<Pick<IConversation, "buyerId" | "buyerUnreadCount" | "sellerUnreadCount">[]>()
      .exec()

    let total = 0
    for (const c of convos) {
      total +=
        String(c.buyerId) === actor.id ? c.buyerUnreadCount : c.sellerUnreadCount
    }
    return { unreadCount: total }
  },
}
