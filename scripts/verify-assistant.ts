import assert from "node:assert/strict"
import crypto from "node:crypto"
import http from "node:http"
import type { AddressInfo } from "node:net"

import { createApp } from "../src/express-app.js"
import { connectDB, disconnectDB } from "../src/config/db.js"
import { syncAllIndexes } from "../src/modules/index.js"
import {
  extractSearchIntent,
  resetGeminiGateway,
  setGeminiGatewayForTests,
} from "../src/modules/assistant/assistant.service.js"
import {
  geminiClient,
  type GeminiGateway,
} from "../src/modules/assistant/gemini.client.js"
import { CategoryModel } from "../src/modules/categories/category.model.js"
import { ListingModel } from "../src/modules/listings/listing.model.js"
import { UserModel } from "../src/modules/users/user.model.js"

async function jsonReq(baseUrl: string, path: string, body: unknown) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const payload = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null
  return { status: response.status, payload }
}

async function run() {
  // 1. Unit-check intent extraction (budget, location, condition, keywords)
  const intent1 = extractSearchIntent(
    "Show me like-new phones in Dhaka under 25k"
  )
  assert.equal(intent1.maxPrice, 25000)
  assert.equal(intent1.location, "dhaka")
  assert.equal(intent1.condition, "like-new")
  assert.ok(intent1.keywords.includes("phones"))

  const intent2 = extractSearchIntent("laptop between 40000 and 75000 in Sylhet")
  assert.equal(intent2.minPrice, 40000)
  assert.equal(intent2.maxPrice, 75000)
  assert.equal(intent2.location, "sylhet")
  console.log("✓ Budget, location, and condition intent parsing verified")

  const tag = crypto.randomBytes(4).toString("hex")
  await connectDB()
  await syncAllIndexes()

  const seller = await UserModel.create({
    name: "AI Seller",
    email: `ai-seller-${tag}@amerbazar.test`,
    role: "seller",
    sellerStatus: "approved",
  })

  const category = await CategoryModel.create({
    name: `AI Electronics ${tag}`,
    slug: `ai-electronics-${tag}`,
    isActive: true,
  })

  const [approvedCheap, approvedExpensive, pendingListing, soldListing] =
    await Promise.all([
      ListingModel.create({
        title: `Pixel 7a ${tag}`,
        slug: `pixel-7a-${tag}`,
        description: "Clean smartphone with original charger and box.",
        price: 24000,
        currency: "BDT",
        categoryId: category._id,
        sellerId: seller._id,
        condition: "like-new",
        location: "Dhaka",
        images: ["https://placehold.co/600x400/png"],
        status: "active",
      }),
      ListingModel.create({
        title: `MacBook Pro ${tag}`,
        slug: `macbook-pro-${tag}`,
        description: "High-end laptop for professionals in Chattogram.",
        price: 120000,
        currency: "BDT",
        categoryId: category._id,
        sellerId: seller._id,
        condition: "used",
        location: "Chattogram",
        images: ["https://placehold.co/600x400/png"],
        status: "active",
      }),
      ListingModel.create({
        title: `Pending Phone ${tag}`,
        slug: `pending-phone-${tag}`,
        description: "Awaiting admin review — must NEVER appear in AI context.",
        price: 15000,
        currency: "BDT",
        categoryId: category._id,
        sellerId: seller._id,
        condition: "like-new",
        location: "Dhaka",
        images: ["https://placehold.co/600x400/png"],
        status: "pending",
      }),
      ListingModel.create({
        title: `Sold Phone ${tag}`,
        slug: `sold-phone-${tag}`,
        description: "Already sold — must NEVER appear in AI context.",
        price: 18000,
        currency: "BDT",
        categoryId: category._id,
        sellerId: seller._id,
        condition: "used",
        location: "Dhaka",
        images: ["https://placehold.co/600x400/png"],
        status: "sold",
      }),
    ])

  const app = createApp()
  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  try {
    // 2. Validation rejects empty messages
    const emptyRes = await jsonReq(baseUrl, "/api/assistant/chat", {
      message: "   ",
    })
    assert.equal(emptyRes.status, 422, "Empty message must return 422")

    // 3. Honest 503 when GEMINI_API_KEY is not configured
    if (!geminiClient.isConfigured()) {
      const uncfg = await jsonReq(baseUrl, "/api/assistant/chat", {
        message: "Show me phones under 30000 in Dhaka",
      })
      assert.equal(uncfg.status, 503, "Missing GEMINI_API_KEY must return 503")
      console.log("✓ Missing GEMINI_API_KEY fails honestly with 503")
    }

    // 4. Grounding & anti-fabrication test with stubbed Gemini gateway
    let capturedSystemInstruction = ""
    const stubGemini: GeminiGateway = {
      isConfigured: () => true,
      async generateAssistantReply({ systemInstruction }) {
        capturedSystemInstruction = systemInstruction
        return {
          reply: "Here is a matching like-new phone in Dhaka within your budget.",
          recommendedIds: [
            String(approvedCheap._id), // REAL approved listing
            "00000000000000000000fake", // FABRICATED id — must be stripped!
            String(pendingListing._id), // PENDING id — must be stripped!
            String(soldListing._id), // SOLD id — must be stripped!
            String(approvedExpensive._id), // NOT in filtered context — must be stripped!
          ],
          followUpSuggestions: ["Explain like-new condition"],
        }
      },
    }
    setGeminiGatewayForTests(stubGemini)

    const chatRes = await jsonReq(baseUrl, "/api/assistant/chat", {
      message: "Recommend a like-new phone under 30000 in Dhaka",
      history: [{ role: "user", content: "Hi" }],
    })
    assert.equal(chatRes.status, 200)
    const data = (chatRes.payload as {
      data: {
        reply: string
        recommendations: Array<{ id: string; slug: string; price: number }>
        matchedCount: number
      }
    }).data

    // Context sent to Gemini MUST include approvedCheap and exclude pending, sold, expensive.
    assert.ok(capturedSystemInstruction.includes(String(approvedCheap._id)))
    assert.ok(!capturedSystemInstruction.includes(String(pendingListing._id)))
    assert.ok(!capturedSystemInstruction.includes(String(soldListing._id)))
    assert.ok(!capturedSystemInstruction.includes(String(approvedExpensive._id)))

    // Hard filter MUST return ONLY the single real approved listing.
    assert.equal(data.recommendations.length, 1)
    assert.equal(data.recommendations[0]?.id, String(approvedCheap._id))
    assert.equal(data.recommendations[0]?.slug, approvedCheap.slug)
    assert.equal(data.recommendations[0]?.price, 24000)
    console.log("✓ Approved-only context and anti-fabrication ID filter verified")

    console.log("\nAll AI Shopping Assistant verification checks passed.")
  } finally {
    resetGeminiGateway()
    server.close()
    await Promise.all([
      ListingModel.deleteMany({
        _id: {
          $in: [
            approvedCheap._id,
            approvedExpensive._id,
            pendingListing._id,
            soldListing._id,
          ],
        },
      }).exec(),
      CategoryModel.findByIdAndDelete(category._id).exec(),
      UserModel.findByIdAndDelete(seller._id).exec(),
    ])
    await disconnectDB()
  }
}

run().catch((error) => {
  console.error("Assistant verification failed:", error)
  process.exit(1)
})
