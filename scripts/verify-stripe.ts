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
import {
  resetStripeGateway,
  setStripeGatewayForTests,
} from "../src/modules/payments/payment.service.js"
import {
  stripeClient,
  verifyStripeWebhookSignature,
  type StripeCheckoutSessionResult,
  type StripeGateway,
} from "../src/modules/payments/stripe.client.js"
import { UserModel } from "../src/modules/users/user.model.js"
import type { AuthContextUser } from "../src/types/express.js"

function signWebhookPayload(payload: string, secret: string, ts?: number) {
  const timestamp = ts ?? Math.floor(Date.now() / 1000)
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`, "utf8")
    .digest("hex")
  return `t=${timestamp},v1=${sig}`
}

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

  const [adminDoc, sellerDoc, buyerDoc, otherBuyerDoc] = await Promise.all([
    UserModel.create({
      name: "Stripe Admin",
      email: `stripe-admin-${tag}@amerbazar.test`,
      role: "admin",
      sellerStatus: "none",
    }),
    UserModel.create({
      name: "Stripe Seller",
      email: `stripe-seller-${tag}@amerbazar.test`,
      role: "seller",
      sellerStatus: "approved",
      businessName: "Stripe Test Store",
    }),
    UserModel.create({
      name: "Stripe Buyer",
      email: `stripe-buyer-${tag}@amerbazar.test`,
      role: "user",
      sellerStatus: "none",
    }),
    UserModel.create({
      name: "Stripe Other",
      email: `stripe-other-${tag}@amerbazar.test`,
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
    seller: {
      id: String(sellerDoc._id),
      role: "seller",
      sellerStatus: "approved",
      isBanned: false,
    },
    buyer: {
      id: String(buyerDoc._id),
      role: "user",
      sellerStatus: "none",
      isBanned: false,
      email: buyerDoc.email,
    },
    other: {
      id: String(otherBuyerDoc._id),
      role: "user",
      sellerStatus: "none",
      isBanned: false,
    },
  }

  const category = await CategoryModel.create({
    name: `Stripe Test Cat ${tag}`,
    slug: `stripe-test-cat-${tag}`,
    isActive: true,
  })

  const listing = await ListingModel.create({
    title: `Stripe Camera ${tag}`,
    slug: `stripe-camera-${tag}`,
    description: "Camera for Stripe Checkout verification tests.",
    price: 12500,
    currency: "BDT",
    categoryId: category._id,
    sellerId: sellerDoc._id,
    condition: "like-new",
    location: "Dhaka",
    images: ["https://placehold.co/600x400/png"],
    status: "active",
  })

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

  let orderId = ""
  let paymentId = ""

  try {
    // 1. Place order (ignores tampered amount/status)
    const orderRes = await jsonReq(baseUrl, "/api/orders", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({
        listingId: String(listing._id),
        amount: 1,
        paymentStatus: "paid",
        shippingAddress: {
          fullName: "Stripe Buyer",
          phone: "01711111111",
          street: "123 Mirpur Road",
          city: "Dhaka",
          postalCode: "1207",
        },
      }),
    })
    assert.equal(orderRes.status, 201)
    const orderData = (orderRes.payload as { data: Record<string, unknown> }).data
    orderId = String(orderData.id)
    assert.equal(orderData.amount, 12500)
    assert.equal(orderData.paymentStatus, "unpaid")
    console.log("✓ Order creation derives server price and ignores tampered fields")

    // 2. Live Stripe Test-Mode API smoke test when STRIPE_SECRET_KEY is configured
    if (stripeClient.isConfigured()) {
      const liveInit = await jsonReq(baseUrl, "/api/payments/stripe/checkout", {
        method: "POST",
        actorKey: "buyer",
        body: JSON.stringify({ orderId, amount: 5 }),
      })
      assert.equal(
        liveInit.status,
        201,
        `Live Stripe checkout failed: ${JSON.stringify(liveInit.payload)}`
      )
      const liveData = (liveInit.payload as {
        data: { sessionId: string; checkoutUrl: string; payment: { id: string; amount: number } }
      }).data
      paymentId = liveData.payment.id
      assert.equal(liveData.payment.amount, 12500)
      assert.match(liveData.sessionId, /^cs_test_/)
      assert.match(liveData.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//)
      console.log(`✓ Live Stripe test-mode Checkout Session created (${liveData.sessionId.slice(0, 18)}…)`)
    } else {
      console.log("• STRIPE_SECRET_KEY not set — skipping live Stripe API call")
    }

    // 3. Deterministic stubbed Stripe gateway for full lifecycle & security tests
    const testWebhookSecret = `whsec_test_${tag}`
    const sessionStore = new Map<string, StripeCheckoutSessionResult>()
    let sessionSeq = 0
    let refundCalls = 0

    const stubGateway: StripeGateway = {
      isConfigured: () => true,
      async createCheckoutSession(payload) {
        sessionSeq += 1
        const id = `cs_stub_${tag}_${sessionSeq}`
        const result: StripeCheckoutSessionResult = {
          id,
          status: "open",
          paymentStatus: "unpaid",
          paymentIntentId: `pi_stub_${tag}_${sessionSeq}`,
          amountTotal: Math.round(payload.amount * 100),
          currency: payload.currency.toLowerCase(),
          clientReferenceId: payload.tranId,
          url: `https://checkout.stripe.com/c/pay/${id}`,
          metadata: { orderId: payload.orderId, tranId: payload.tranId },
          raw: {},
        }
        sessionStore.set(id, result)
        return result
      },
      async retrieveCheckoutSession(sessionId) {
        const s = sessionStore.get(sessionId)
        assert.ok(s, `Unknown stub session ${sessionId}`)
        return s
      },
      async refundPaymentIntent({ paymentIntentId, amount, currency }) {
        refundCalls += 1
        return {
          id: `re_stub_${paymentIntentId.slice(-6)}`,
          status: "succeeded",
          amount: Math.round(amount * 100),
          currency,
          raw: {},
        }
      },
      verifyWebhookEvent(rawBody, signatureHeader) {
        return verifyStripeWebhookSignature(
          rawBody,
          signatureHeader,
          testWebhookSecret
        )
      },
    }
    setStripeGatewayForTests(stubGateway)

    // Create stub session #1 (and verify retry regenerates tx + session)
    const init1 = await jsonReq(baseUrl, "/api/payments/stripe/checkout", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({ orderId, amount: 1, status: "paid" }),
    })
    assert.equal(init1.status, 201)
    const init1Data = (init1.payload as {
      data: { sessionId: string; payment: { id: string; transactionId: string } }
    }).data
    paymentId = init1Data.payment.id
    const tranId1 = init1Data.payment.transactionId
    const sess1Id = init1Data.sessionId

    // Other buyer blocked (403)
    const otherInit = await jsonReq(baseUrl, "/api/payments/stripe/checkout", {
      method: "POST",
      actorKey: "other",
      body: JSON.stringify({ orderId }),
    })
    assert.equal(otherInit.status, 403)

    // Amount mismatch on verify must reject and mark failed
    sessionStore.set(sess1Id, {
      ...sessionStore.get(sess1Id)!,
      status: "complete",
      paymentStatus: "paid",
      amountTotal: 100, // tampered!
    })
    const mismatchRes = await jsonReq(baseUrl, "/api/payments/stripe/verify", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({ sessionId: sess1Id, orderId }),
    })
    assert.equal(mismatchRes.status, 400)
    const afterMismatch = await OrderModel.findById(orderId).lean()
    assert.equal(afterMismatch?.paymentStatus, "failed")
    console.log("✓ Amount mismatch rejected and order marked failed")

    // Retry generates fresh unique transactionId + sessionId
    const init2 = await jsonReq(baseUrl, "/api/payments/stripe/checkout", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({ orderId }),
    })
    assert.equal(init2.status, 201)
    const init2Data = (init2.payload as {
      data: { sessionId: string; payment: { transactionId: string } }
    }).data
    assert.notEqual(init2Data.payment.transactionId, tranId1)
    assert.notEqual(init2Data.sessionId, sess1Id)
    console.log("✓ Retry generates fresh unique transactionId & Stripe session")

    // Webhook rejects bad signature (400)
    const expiredBody = JSON.stringify({
      id: `evt_exp_${tag}`,
      type: "checkout.session.expired",
      data: { object: { id: init2Data.sessionId } },
    })
    const badSig = await jsonReq(baseUrl, "/api/payments/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": "t=123,v1=deadbeef" },
      body: expiredBody,
    })
    assert.equal(badSig.status, 400)

    // Webhook accepts valid raw-body HMAC signature for checkout.session.completed
    sessionStore.set(init2Data.sessionId, {
      ...sessionStore.get(init2Data.sessionId)!,
      status: "complete",
      paymentStatus: "paid",
    })
    const completedBody = JSON.stringify({
      id: `evt_ok_${tag}`,
      type: "checkout.session.completed",
      data: { object: { id: init2Data.sessionId } },
    })
    const goodWebhook = await jsonReq(baseUrl, "/api/payments/stripe/webhook", {
      method: "POST",
      headers: {
        "stripe-signature": signWebhookPayload(completedBody, testWebhookSecret),
      },
      body: completedBody,
    })
    assert.equal(goodWebhook.status, 200)

    const paidOrder = await OrderModel.findById(orderId).lean()
    const paidListing = await ListingModel.findById(listing._id).lean()
    const paidPayment = await PaymentModel.findById(paymentId).lean()
    assert.equal(paidPayment?.status, "paid")
    assert.equal(paidOrder?.status, "confirmed")
    assert.equal(paidOrder?.paymentStatus, "paid")
    assert.equal(paidListing?.status, "sold")
    assert.equal(paidListing?.reservation, null)
    console.log("✓ Signed webhook verifies raw body, confirms order, and marks listing sold")

    // Idempotent duplicate verify & duplicate checkout init blocked (409)
    const verifyAgain = await jsonReq(baseUrl, "/api/payments/stripe/verify", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({ sessionId: init2Data.sessionId, orderId }),
    })
    assert.equal(verifyAgain.status, 200)
    assert.equal(
      (verifyAgain.payload as { data: { alreadyPaid: boolean } }).data.alreadyPaid,
      true
    )

    const dupInit = await jsonReq(baseUrl, "/api/payments/stripe/checkout", {
      method: "POST",
      actorKey: "buyer",
      body: JSON.stringify({ orderId }),
    })
    assert.equal(dupInit.status, 409)
    console.log("✓ Idempotent verify and duplicate checkout block (409) verified")

    // Buyer payment history scoped to authenticated buyer
    const myPayments = await jsonReq(baseUrl, "/api/payments/me", {
      actorKey: "buyer",
    })
    assert.equal(myPayments.status, 200)
    assert.equal((myPayments.payload as { data: unknown[] }).data.length, 1)

    const otherPayments = await jsonReq(baseUrl, "/api/payments/me", {
      actorKey: "other",
    })
    assert.equal(otherPayments.status, 200)
    assert.equal((otherPayments.payload as { data: unknown[] }).data.length, 0)
    console.log("✓ Buyer payment history (/api/payments/me) scoped properly")

    // Refund RBAC, execution, duplicate block, post-refund webhook guard
    const nonAdminRefund = await jsonReq(
      baseUrl,
      `/api/payments/${paymentId}/refund`,
      {
        method: "POST",
        actorKey: "buyer",
        body: JSON.stringify({ reason: "Unauthorized refund attempt" }),
      }
    )
    assert.equal(nonAdminRefund.status, 403)

    const refundRes = await jsonReq(
      baseUrl,
      `/api/payments/${paymentId}/refund`,
      {
        method: "POST",
        actorKey: "admin",
        body: JSON.stringify({ reason: "Item damaged in transit" }),
      }
    )
    assert.equal(refundRes.status, 200)
    assert.equal(refundCalls, 1)
    const refundedOrder = await OrderModel.findById(orderId).lean()
    const refundedPayment = await PaymentModel.findById(paymentId).lean()
    assert.equal(refundedPayment?.status, "refunded")
    assert.ok(refundedPayment?.refundRefId.startsWith("re_stub_"))
    assert.equal(refundedOrder?.status, "refunded")
    assert.equal(refundedOrder?.paymentStatus, "refunded")

    const dupRefund = await jsonReq(
      baseUrl,
      `/api/payments/${paymentId}/refund`,
      {
        method: "POST",
        actorKey: "admin",
        body: JSON.stringify({ reason: "Second refund attempt" }),
      }
    )
    assert.equal(dupRefund.status, 409)
    console.log("✓ Admin Stripe refund workflow, RBAC, and duplicate block (409) verified")

    console.log("\nAll Stripe payment verification checks passed.")
  } finally {
    resetStripeGateway()
    server.close()
    await Promise.all([
      paymentId ? PaymentModel.findByIdAndDelete(paymentId).exec() : null,
      orderId ? OrderModel.findByIdAndDelete(orderId).exec() : null,
      ListingModel.findByIdAndDelete(listing._id).exec(),
      CategoryModel.findByIdAndDelete(category._id).exec(),
      UserModel.deleteMany({
        _id: {
          $in: [adminDoc._id, sellerDoc._id, buyerDoc._id, otherBuyerDoc._id],
        },
      }).exec(),
    ])
    await disconnectDB()
  }
}

run().catch((error) => {
  console.error("Stripe verification failed:", error)
  process.exit(1)
})
