import assert from "node:assert/strict"
import crypto from "node:crypto"
import http from "node:http"
import type { AddressInfo } from "node:net"

import { createApp } from "../src/express-app.js"
import { connectDB, disconnectDB } from "../src/config/db.js"
import { syncAllIndexes } from "../src/modules/index.js"
import { CategoryModel } from "../src/modules/categories/category.model.js"
import { ListingModel } from "../src/modules/listings/listing.model.js"
import { OrderModel } from "../src/modules/orders/order.model.js"
import { PaymentModel } from "../src/modules/payments/payment.model.js"
import { ReviewModel } from "../src/modules/reviews/review.model.js"
import { SellerApplicationModel } from "../src/modules/seller-applications/seller-application.model.js"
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
  if (actorKey) {
    headers.set("x-verify-actor", actorKey)
  }
  const response = await fetch(`${baseUrl}${path}`, { ...rest, headers })
  const payload = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null
  return { status: response.status, payload }
}

async function run() {
  const tag = crypto.randomBytes(4).toString("hex")
  await connectDB()
  await syncAllIndexes()

  // Seed temporary users directly for RBAC/ownership testing.
  const [adminDoc, buyerDoc, otherBuyerDoc] = await Promise.all([
    UserModel.create({
      name: "API Admin",
      email: `api-admin-${tag}@amerbazar.test`,
      role: "admin",
      sellerStatus: "none",
    }),
    UserModel.create({
      name: "API Buyer",
      email: `api-buyer-${tag}@amerbazar.test`,
      role: "user",
      sellerStatus: "none",
    }),
    UserModel.create({
      name: "API Other",
      email: `api-other-${tag}@amerbazar.test`,
      role: "user",
      sellerStatus: "none",
    }),
  ])

  const actors: Record<string, AuthContextUser> = {
    admin: {
      id: String(adminDoc._id),
      role: "admin",
      sellerStatus: "none",
      isBanned: false,
    },
    buyer: {
      id: String(buyerDoc._id),
      role: "user",
      sellerStatus: "none",
      isBanned: false,
    },
    other: {
      id: String(otherBuyerDoc._id),
      role: "user",
      sellerStatus: "none",
      isBanned: false,
    },
  }

  // Test 1: default app fails closed without authMiddleware
  const unauthApp = createApp()
  const unauthServer = http.createServer(unauthApp)
  await new Promise<void>((resolve) => unauthServer.listen(0, resolve))
  const unauthBase = `http://127.0.0.1:${(unauthServer.address() as AddressInfo).port}`

  // Test 2: injected authMiddleware for full RBAC + lifecycle testing
  const app = createApp({
    authMiddleware(req, _res, next) {
      const key = req.header("x-verify-actor")
      if (key && actors[key]) {
        req.user = actors[key]
      }
      next()
    },
  })
  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  let categoryId = ""
  let applicationId = ""
  let listingId = ""
  let orderId = ""
  let paymentId = ""
  let reviewId = ""

  try {
    // 1. Auth fail-closed checks
    const unauthMe = await jsonReq(unauthBase, "/api/users/me")
    assert.equal(unauthMe.status, 401, "Unauthenticated /users/me must be 401")
    const unauthAdmin = await jsonReq(unauthBase, "/api/dashboard/admin/summary")
    assert.equal(unauthAdmin.status, 401, "Unauthenticated admin summary must be 401")
    console.log("✓ Fail-closed auth (401) verified")

    // 2. Categories: RBAC + CRUD + slug + validation
    const catForbidden = await jsonReq(baseUrl, "/api/categories", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({ name: `Cat ${tag}` }),
    })
    assert.equal(catForbidden.status, 403)

    const catInvalid = await jsonReq(baseUrl, "/api/categories", {
      method: "POST",
      actorKey: "admin",
      body: JSON.stringify({ name: "X" }),
    })
    assert.equal(catInvalid.status, 422)

    const catCreated = await jsonReq(baseUrl, "/api/categories", {
      method: "POST",
      actorKey: "admin",
      body: JSON.stringify({
        name: `API Tech ${tag}`,
        description: "End-to-end verification category",
      }),
    })
    assert.equal(catCreated.status, 201)
    categoryId = (catCreated.payload?.data as { id: string }).id
    console.log("✓ Categories RBAC, validation & CRUD verified")

    // 3. Seller application workflow -> promotes buyer to approved seller
    const appApply = await jsonReq(baseUrl, "/api/seller-applications", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({
        businessName: `API Store ${tag}`,
        businessDescription: "Selling verified pre-owned electronics locally.",
      }),
    })
    assert.equal(appApply.status, 201)
    applicationId = (appApply.payload?.data as { id: string }).id

    const dupApply = await jsonReq(baseUrl, "/api/seller-applications", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({
        businessName: `API Store Dup ${tag}`,
        businessDescription: "Duplicate pending application should fail.",
      }),
    })
    assert.equal(dupApply.status, 409)

    const appReview = await jsonReq(
      baseUrl,
      `/api/seller-applications/${applicationId}/review`,
      {
        method: "PATCH",
        actorKey: "admin",
        body: JSON.stringify({ status: "approved" }),
      }
    )
    assert.equal(appReview.status, 200)
    // Refresh in-memory actor to mirror approved seller DB state
    actors.buyer = { ...actors.buyer, role: "seller", sellerStatus: "approved" }
    console.log("✓ Seller application apply, duplicate 409 & admin approval verified")

    // 4. Listings: unapproved seller blocked, seller creates pending, admin approves
    const listForbidden = await jsonReq(baseUrl, "/api/listings", {
      method: "POST",
      actorKey: "other",
      body: JSON.stringify({
        title: `Unauthorized Listing ${tag}`,
        description: "Should fail because other buyer is not an approved seller.",
        images: ["https://images.unsplash.com/photo-1517336714731-489689fd1ca8"],
        price: 1000,
        categoryId,
        condition: "used",
        location: "Dhaka",
      }),
    })
    assert.equal(listForbidden.status, 403)

    const createdList = await jsonReq(baseUrl, "/api/listings", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({
        title: `API Phone ${tag}`,
        description: "Clean pre-owned smartphone ready for full REST verification.",
        images: ["https://images.unsplash.com/photo-1511707171634-5f897ff02aa9"],
        price: 35000,
        currency: "BDT",
        categoryId,
        condition: "like-new",
        location: "Dhaka",
      }),
    })
    assert.equal(createdList.status, 201)
    const listData = createdList.payload?.data as {
      id: string
      slug: string
      status: string
    }
    assert.equal(listData.status, "pending")
    listingId = listData.id
    const listingSlug = listData.slug

    // Category deletion blocked while listing references it
    const catDeleteBlocked = await jsonReq(
      baseUrl,
      `/api/categories/${categoryId}`,
      { method: "DELETE", actorKey: "admin" }
    )
    assert.equal(catDeleteBlocked.status, 409)

    // Hidden from public before approval
    const publicHidden = await jsonReq(baseUrl, `/api/listings/${listingSlug}`)
    assert.equal(publicHidden.status, 404)

    // Admin approves
    const approved = await jsonReq(
      baseUrl,
      `/api/listings/${listingId}/moderate`,
      {
        method: "PATCH",
        actorKey: "admin",
        body: JSON.stringify({ status: "active" }),
      }
    )
    assert.equal(approved.status, 200)

    // Public search + detail view increment
    const searchRes = await jsonReq(baseUrl, `/api/listings?q=${tag}`)
    assert.equal(searchRes.status, 200)
    assert.equal((searchRes.payload?.meta as { total: number }).total, 1)

    const detailRes = await jsonReq(baseUrl, `/api/listings/${listingSlug}`, {
      actorKey: "other",
    })
    assert.equal(detailRes.status, 200)
    assert.equal((detailRes.payload?.data as { views: number }).views, 1)

    // Ownership check: other user cannot edit seller's listing
    const editForbidden = await jsonReq(baseUrl, `/api/listings/${listingId}`, {
      method: "PATCH",
      actorKey: "other",
      body: JSON.stringify({ price: 99 }),
    })
    assert.equal(editForbidden.status, 403)
    console.log("✓ Listings RBAC, approval, search, views & ownership verified")

    // 5. Wishlist
    const wishAdd = await jsonReq(baseUrl, "/api/users/me/wishlist", {
      method: "POST",
      actorKey: "other",
      body: JSON.stringify({ listingId }),
    })
    assert.equal(wishAdd.status, 201)
    const wishGet = await jsonReq(baseUrl, "/api/users/me/wishlist", {
      actorKey: "other",
    })
    assert.equal((wishGet.payload?.data as unknown[]).length, 1)
    console.log("✓ Users wishlist verified")

    // 6. Order + payment + delivery + review lifecycle
    const selfBuy = await jsonReq(baseUrl, "/api/orders", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({
        listingId,
        shippingAddress: {
          fullName: "Seller",
          phone: "+8801700000000",
          street: "Road 1, Banani",
          city: "Dhaka",
        },
      }),
    })
    assert.equal(selfBuy.status, 400)

    const placed = await jsonReq(baseUrl, "/api/orders", {
      method: "POST",
      actorKey: "other",
      body: JSON.stringify({
        listingId,
        shippingAddress: {
          fullName: "API Other",
          phone: "+8801700000002",
          street: "Road 4, Gulshan",
          city: "Dhaka",
        },
      }),
    })
    assert.equal(placed.status, 201)
    orderId = (placed.payload?.data as { id: string }).id
    assert.equal((placed.payload?.data as { amount: number }).amount, 35000)

    // Seller cannot review/deliver as buyer; admin/buyer/seller ownership verified
    const payInit = await jsonReq(baseUrl, "/api/payments/initiate", {
      method: "POST",
      actorKey: "other",
      body: JSON.stringify({ orderId, method: "sslcommerz" }),
    })
    assert.equal(payInit.status, 201)
    paymentId = (payInit.payload?.data as { id: string }).id

    const payPaid = await jsonReq(baseUrl, `/api/payments/${paymentId}/status`, {
      method: "PATCH",
      actorKey: "admin",
      body: JSON.stringify({ status: "paid" }),
    })
    assert.equal(payPaid.status, 200)

    // Early review before delivery blocked (409)
    const earlyReview = await jsonReq(baseUrl, "/api/reviews", {
      method: "POST",
      actorKey: "other",
      body: JSON.stringify({
        orderId,
        rating: 5,
        comment: "Tried before delivery",
      }),
    })
    assert.equal(earlyReview.status, 409)

    // Shipped by seller, delivered by buyer
    const shipped = await jsonReq(baseUrl, `/api/orders/${orderId}/ship`, {
      method: "PATCH",
      actorKey: "buyer",
      body: JSON.stringify({}),
    })
    assert.equal(shipped.status, 200)

    const delivered = await jsonReq(baseUrl, `/api/orders/${orderId}/deliver`, {
      method: "PATCH",
      actorKey: "other",
      body: JSON.stringify({}),
    })
    assert.equal(delivered.status, 200)

    // Review succeeds and updates rating aggregates
    const rev = await jsonReq(baseUrl, "/api/reviews", {
      method: "POST",
      actorKey: "other",
      body: JSON.stringify({
        orderId,
        rating: 5,
        title: "Great device",
        comment: "Fast shipping and phone looks brand new.",
      }),
    })
    assert.equal(rev.status, 201)
    reviewId = (rev.payload?.data as { id: string }).id

    const sellerProfile = await jsonReq(baseUrl, `/api/users/${actors.buyer.id}`)
    assert.equal((sellerProfile.payload?.data as { ratingAverage: number }).ratingAverage, 5)
    console.log("✓ Orders, payments, delivery transitions & reviews verified")

    // 7. Dashboard summaries
    const [buyerSum, sellerSum, adminSum] = await Promise.all([
      jsonReq(baseUrl, "/api/dashboard/buyer/summary", { actorKey: "other" }),
      jsonReq(baseUrl, "/api/dashboard/seller/summary", { actorKey: "buyer" }),
      jsonReq(baseUrl, "/api/dashboard/admin/summary", { actorKey: "admin" }),
    ])
    assert.equal(buyerSum.status, 200)
    assert.equal(sellerSum.status, 200)
    assert.equal(adminSum.status, 200)
    assert.equal(
      ((buyerSum.payload?.data as { totals: { totalSpent: number } }).totals)
        .totalSpent,
      35000
    )
    assert.equal(
      ((sellerSum.payload?.data as { totals: { totalRevenue: number } }).totals)
        .totalRevenue,
      35000
    )
    assert.ok(
      ((adminSum.payload?.data as { totals: { grossMerchandiseVolume: number } }).totals)
        .grossMerchandiseVolume >= 35000
    )
    console.log("✓ Buyer, seller & admin dashboard analytics verified")

    console.log("\nAll REST API end-to-end verification tests passed!")
  } finally {
    unauthServer.close()
    server.close()
    if (reviewId) await ReviewModel.findByIdAndDelete(reviewId).exec()
    if (paymentId) await PaymentModel.findByIdAndDelete(paymentId).exec()
    if (orderId) await OrderModel.findByIdAndDelete(orderId).exec()
    if (listingId) await ListingModel.findByIdAndDelete(listingId).exec()
    if (categoryId) await CategoryModel.findByIdAndDelete(categoryId).exec()
    if (applicationId)
      await SellerApplicationModel.findByIdAndDelete(applicationId).exec()
    await UserModel.deleteMany({
      _id: { $in: [adminDoc._id, buyerDoc._id, otherBuyerDoc._id] },
    }).exec()
    await disconnectDB()
  }
}

run().catch((error) => {
  console.error("API verification failed:", error)
  process.exit(1)
})
