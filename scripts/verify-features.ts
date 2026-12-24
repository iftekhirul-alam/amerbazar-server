import assert from "node:assert/strict"
import crypto from "node:crypto"
import http from "node:http"
import type { AddressInfo } from "node:net"

import { createApp } from "../src/express-app.js"
import { connectDB, disconnectDB } from "../src/config/db.js"
import { syncAllIndexes } from "../src/modules/index.js"
import { CategoryModel } from "../src/modules/categories/category.model.js"
import { ListingModel } from "../src/modules/listings/listing.model.js"
import { ConversationModel } from "../src/modules/messages/conversation.model.js"
import { MessageModel } from "../src/modules/messages/message.model.js"
import {
  resetEmailSender,
  setEmailSenderForTests,
  type EmailPayload,
} from "../src/modules/notifications/email.service.js"
import { NotificationModel } from "../src/modules/notifications/notification.model.js"
import { OrderModel } from "../src/modules/orders/order.model.js"
import { PaymentModel } from "../src/modules/payments/payment.model.js"
import { UserModel } from "../src/modules/users/user.model.js"
import type { AuthContextUser } from "../src/types/express.js"

async function jsonReq(
  baseUrl: string,
  path: string,
  init: RequestInit & { actorKey?: string } = {}
) {
  const { actorKey, headers: rawHeaders, ...rest } = init
  const headers = new Headers(rawHeaders)
  if (rest.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json")
  }
  if (actorKey) headers.set("x-verify-actor", actorKey)
  const response = await fetch(`${baseUrl}${path}`, { ...rest, headers })
  const payload = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null
  return { status: response.status, payload, headers: response.headers }
}

async function waitFor(fn: () => Promise<boolean>, timeoutMs = 3000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await fn()) return true
    await new Promise((r) => setTimeout(r, 50))
  }
  return false
}

async function run() {
  const tag = crypto.randomBytes(4).toString("hex")
  await connectDB()
  await syncAllIndexes()

  const sentEmails: EmailPayload[] = []
  setEmailSenderForTests({
    isConfigured: () => true,
    async send(payload) {
      sentEmails.push(payload)
      return { status: "sent", id: `em_${sentEmails.length}` }
    },
  })

  const [adminDoc, sellerDoc, buyerDoc, strangerDoc] = await Promise.all([
    UserModel.create({
      name: "Feat Admin",
      email: `feat-admin-${tag}@amerbazar.test`,
      role: "admin",
      sellerStatus: "none",
    }),
    UserModel.create({
      name: "Feat Seller",
      email: `feat-seller-${tag}@amerbazar.test`,
      role: "seller",
      sellerStatus: "approved",
      businessName: "Feat Store",
    }),
    UserModel.create({
      name: "Feat Buyer",
      email: `feat-buyer-${tag}@amerbazar.test`,
      role: "user",
      sellerStatus: "none",
    }),
    UserModel.create({
      name: "Feat Stranger",
      email: `feat-stranger-${tag}@amerbazar.test`,
      role: "user",
      sellerStatus: "none",
    }),
  ])

  const actors: Record<string, AuthContextUser> = {
    admin: { id: String(adminDoc._id), role: "admin", sellerStatus: "none", isBanned: false },
    seller: { id: String(sellerDoc._id), role: "seller", sellerStatus: "approved", isBanned: false },
    buyer: { id: String(buyerDoc._id), role: "user", sellerStatus: "none", isBanned: false },
    stranger: { id: String(strangerDoc._id), role: "user", sellerStatus: "none", isBanned: false },
  }

  const category = await CategoryModel.create({
    name: `Feat Cat ${tag}`,
    slug: `feat-cat-${tag}`,
    isActive: true,
  })

  const [featuredListing, regularListing] = await Promise.all([
    ListingModel.create({
      title: `Featured Bike ${tag}`,
      slug: `featured-bike-${tag}`,
      description: "Commuter bike used for feature verification tests.",
      price: 18500,
      currency: "BDT",
      categoryId: category._id,
      sellerId: sellerDoc._id,
      condition: "like-new",
      location: "Dhaka",
      images: ["https://placehold.co/600x400/png"],
      status: "active",
      isFeatured: true,
    }),
    ListingModel.create({
      title: `Regular Lamp ${tag}`,
      slug: `regular-lamp-${tag}`,
      description: "Desk lamp used for feature verification tests.",
      price: 1200,
      currency: "BDT",
      categoryId: category._id,
      sellerId: sellerDoc._id,
      condition: "used",
      location: "Sylhet",
      images: ["https://placehold.co/600x400/png"],
      status: "active",
      isFeatured: false,
    }),
  ])

  const app = createApp({
    authMiddleware(req, _res, next) {
      const key = req.header("x-verify-actor")
      if (key && actors[key]) req.user = actors[key]
      next()
    },
  })
  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  let orderId = ""
  let paymentId = ""
  let conversationId = ""

  try {
    // 1. Featured listings filter & admin toggle
    const featRes = await jsonReq(baseUrl, "/api/listings?featured=true")
    assert.equal(featRes.status, 200)
    const featIds = (
      (featRes.payload as { data: Array<{ id: string }> }).data ?? []
    ).map((i) => i.id)
    assert.ok(featIds.includes(String(featuredListing._id)))
    assert.ok(!featIds.includes(String(regularListing._id)))

    const toggleRes = await jsonReq(
      baseUrl,
      `/api/listings/${String(regularListing._id)}/feature`,
      {
        method: "PATCH",
        actorKey: "admin",
        body: JSON.stringify({ isFeatured: true }),
      }
    )
    assert.equal(toggleRes.status, 200)
    console.log("✓ Featured listings filter and admin toggle verified")

    // 2. Buyer-seller messaging
    const selfMsg = await jsonReq(baseUrl, "/api/messages/conversations", {
      method: "POST",
      actorKey: "seller",
      body: JSON.stringify({ listingId: String(featuredListing._id) }),
    })
    assert.equal(selfMsg.status, 400, "Seller cannot message themselves")

    const startConvo = await jsonReq(baseUrl, "/api/messages/conversations", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({
        listingId: String(featuredListing._id),
        initialMessage: "Is the bike still available for pickup in Dhaka?",
      }),
    })
    assert.equal(startConvo.status, 201)
    conversationId = String(
      (startConvo.payload as { data: { id: string } }).data.id
    )

    // Stranger cannot read or post in private thread (403)
    const strangerGet = await jsonReq(
      baseUrl,
      `/api/messages/conversations/${conversationId}`,
      { actorKey: "stranger" }
    )
    assert.equal(strangerGet.status, 403)

    // Seller sees unread message, reads it, replies
    const sellerUnread = await jsonReq(baseUrl, "/api/messages/unread-count", {
      actorKey: "seller",
    })
    assert.equal(
      (sellerUnread.payload as { data: { unreadCount: number } }).data.unreadCount,
      1
    )
    const replyRes = await jsonReq(
      baseUrl,
      `/api/messages/conversations/${conversationId}/messages`,
      {
        method: "POST",
        actorKey: "seller",
        body: JSON.stringify({ body: "Yes! Available this weekend near Dhanmondi." }),
      }
    )
    assert.equal(replyRes.status, 201)

    const markConvoRead = await jsonReq(
      baseUrl,
      `/api/messages/conversations/${conversationId}/read`,
      { method: "PATCH", actorKey: "seller" }
    )
    assert.equal(markConvoRead.status, 200)
    console.log("✓ Buyer-seller messaging, RBAC, unread counts, and mark-read verified")

    // 3. Place order + mark paid → triggers in-app notifications & transactional emails
    const orderRes = await jsonReq(baseUrl, "/api/orders", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({
        listingId: String(featuredListing._id),
        shippingAddress: {
          fullName: "Feat Buyer",
          phone: "01711111111",
          street: "45 Road 7",
          city: "Dhaka",
        },
      }),
    })
    assert.equal(orderRes.status, 201)
    orderId = String((orderRes.payload as { data: { id: string } }).data.id)

    const initPay = await jsonReq(baseUrl, "/api/payments/initiate", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({ orderId, method: "stripe" }),
    })
    assert.equal(initPay.status, 201)
    paymentId = String((initPay.payload as { data: { id: string } }).data.id)

    const markPaid = await jsonReq(
      baseUrl,
      `/api/payments/${paymentId}/status`,
      {
        method: "PATCH",
        actorKey: "admin",
        body: JSON.stringify({ status: "paid" }),
      }
    )
    assert.equal(markPaid.status, 200)

    const okNotif = await waitFor(async () => {
      const buyerCount = await NotificationModel.countDocuments({
        userId: buyerDoc._id,
        type: "payment_paid",
      })
      const sellerCount = await NotificationModel.countDocuments({
        userId: sellerDoc._id,
        type: "order_placed",
      })
      return buyerCount >= 1 && sellerCount >= 1 && sentEmails.length >= 4
    })
    assert.ok(okNotif, "Notifications and transactional emails must fire asynchronously")

    // Notifications REST checks (list, unread count, mark read, mark all read)
    const buyerNotifs = await jsonReq(baseUrl, "/api/notifications", {
      actorKey: "buyer",
    })
    assert.equal(buyerNotifs.status, 200)
    const nItems = (
      buyerNotifs.payload as {
        data: Array<{ id: string; emailStatus: string }>
        unreadCount: number
      }
    )
    assert.ok(nItems.data.length >= 2)
    assert.ok(nItems.unreadCount >= 2)
    assert.equal(nItems.data[0]?.emailStatus, "sent")

    const markOne = await jsonReq(
      baseUrl,
      `/api/notifications/${nItems.data[0]!.id}/read`,
      { method: "PATCH", actorKey: "buyer" }
    )
    assert.equal(markOne.status, 200)

    // Stranger cannot mark someone else's notification read (404)
    const strangerNotif = await jsonReq(
      baseUrl,
      `/api/notifications/${nItems.data[0]!.id}/read`,
      { method: "PATCH", actorKey: "stranger" }
    )
    assert.equal(strangerNotif.status, 404)

    const markAll = await jsonReq(baseUrl, "/api/notifications/read-all", {
      method: "PATCH",
      actorKey: "buyer",
    })
    assert.equal(markAll.status, 200)
    console.log(
      `✓ In-app notifications & transactional emails verified (${sentEmails.length} emails dispatched)`
    )

    // 4. PDF payment receipt download & RBAC
    const strangerPdf = await fetch(
      `${baseUrl}/api/payments/${paymentId}/receipt`,
      { headers: { "x-verify-actor": "stranger" } }
    )
    assert.equal(strangerPdf.status, 403, "Stranger cannot download PDF receipt")

    const buyerPdf = await fetch(
      `${baseUrl}/api/payments/${paymentId}/receipt`,
      { headers: { "x-verify-actor": "buyer" } }
    )
    assert.equal(buyerPdf.status, 200)
    assert.equal(buyerPdf.headers.get("content-type"), "application/pdf")
    assert.match(
      buyerPdf.headers.get("content-disposition") ?? "",
      /attachment; filename="amerbazar-receipt-.*\.pdf"/
    )
    const pdfBuf = Buffer.from(await buyerPdf.arrayBuffer())
    const pdfText = pdfBuf.toString("utf8")
    assert.ok(pdfText.startsWith("%PDF-1.4\n"), "Must start with %PDF-1.4 header")
    assert.ok(pdfText.includes("xref\n"), "Must contain xref table")
    assert.ok(pdfText.includes("%%EOF\n"), "Must end with %%EOF")
    assert.ok(pdfText.includes("PAYMENT RECEIPT"), "Must include receipt title")
    assert.ok(pdfText.includes("BDT 18,500.00"), "Must include formatted amount")
    console.log(`✓ Binary PDF 1.4 payment receipt generated & RBAC checked (${pdfBuf.length} bytes)`)

    console.log("\nAll additional feature verification checks passed.")
  } finally {
    resetEmailSender()
    server.close()
    await Promise.all([
      conversationId
        ? MessageModel.deleteMany({ conversationId }).exec()
        : null,
      conversationId
        ? ConversationModel.findByIdAndDelete(conversationId).exec()
        : null,
      NotificationModel.deleteMany({
        userId: { $in: [buyerDoc._id, sellerDoc._id, adminDoc._id] },
      }).exec(),
      paymentId ? PaymentModel.findByIdAndDelete(paymentId).exec() : null,
      orderId ? OrderModel.findByIdAndDelete(orderId).exec() : null,
      ListingModel.deleteMany({
        _id: { $in: [featuredListing._id, regularListing._id] },
      }).exec(),
      CategoryModel.findByIdAndDelete(category._id).exec(),
      UserModel.deleteMany({
        _id: {
          $in: [adminDoc._id, sellerDoc._id, buyerDoc._id, strangerDoc._id],
        },
      }).exec(),
    ])
    await disconnectDB()
  }
}

run().catch((error) => {
  console.error("Feature verification failed:", error)
  process.exit(1)
})
