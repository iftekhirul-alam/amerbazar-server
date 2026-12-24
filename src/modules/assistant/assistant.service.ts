import type { Types } from "mongoose"

import type { ListingCondition } from "../../config/constants.js"
import { CategoryModel, type ICategory } from "../categories/category.model.js"
import { ListingModel, type IListing } from "../listings/listing.model.js"
import type { AssistantChatBodyInput } from "./assistant.schema.js"
import {
  geminiClient,
  type GeminiConversationTurn,
  type GeminiGateway,
} from "./gemini.client.js"

let activeGeminiGateway: GeminiGateway = geminiClient

/** Allows automated integration tests to swap in a controlled Gemini stub. */
export function setGeminiGatewayForTests(gateway: GeminiGateway) {
  activeGeminiGateway = gateway
}

export function resetGeminiGateway() {
  activeGeminiGateway = geminiClient
}

export type AssistantRecommendation = {
  id: string
  slug: string
  title: string
  price: number
  currency: "BDT" | "USD"
  condition: ListingCondition
  location: string
  categoryName: string
  image: string
}

type SearchIntent = {
  minPrice?: number
  maxPrice?: number
  location?: string
  condition?: ListingCondition
  keywords: string[]
}

const KNOWN_LOCATIONS = [
  "dhaka",
  "chattogram",
  "chittagong",
  "sylhet",
  "rajshahi",
  "khulna",
  "barishal",
  "barisal",
  "rangpur",
  "mymensingh",
  "cumilla",
  "comilla",
  "gazipur",
  "narayanganj",
  "mirpur",
  "uttara",
  "dhanmondi",
  "banani",
  "gulshan",
  "mohammadpur",
]

const STOP_WORDS = new Set([
  "a", "an", "the", "i", "me", "my", "want", "need", "find", "show", "looking",
  "for", "in", "at", "on", "of", "to", "with", "under", "below", "over", "above",
  "between", "and", "or", "is", "are", "can", "you", "recommend", "suggest",
  "best", "good", "cheap", "budget", "price", "bdt", "taka", "tk", "usd",
  "please", "help", "buy", "sell", "how", "what", "why", "where", "do", "does",
  "about", "amerbazar", "item", "items", "product", "products", "listing",
  "listings", "marketplace", "used", "new", "like", "refurbished", "condition",
  "from", "around", "less", "than", "more", "within", "up", "max", "min",
])

function parseNumericToken(raw: string): number | undefined {
  const cleaned = raw.toLowerCase().replace(/,/g, "").trim()
  const multiplier = cleaned.endsWith("k") ? 1000 : 1
  const num = Number(cleaned.replace(/k$/, ""))
  if (!Number.isFinite(num) || num <= 0) return undefined
  return Math.round(num * multiplier)
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

export function extractSearchIntent(message: string): SearchIntent {
  const lower = message.toLowerCase()
  let minPrice: number | undefined
  let maxPrice: number | undefined

  const betweenMatch = lower.match(
    /between\s+(?:৳|tk\.?|bdt|\$)?\s*([\d,]+k?)\s+(?:and|to|-)\s+(?:৳|tk\.?|bdt|\$)?\s*([\d,]+k?)/i
  )
  if (betweenMatch) {
    minPrice = parseNumericToken(betweenMatch[1] ?? "")
    maxPrice = parseNumericToken(betweenMatch[2] ?? "")
  } else {
    const maxMatch = lower.match(
      /(?:under|below|less\s+than|max|within|up\s+to|budget(?:\s+of)?)\s*(?:৳|tk\.?|bdt|\$)?\s*([\d,]+k?)/i
    )
    if (maxMatch) {
      maxPrice = parseNumericToken(maxMatch[1] ?? "")
    }
    const minMatch = lower.match(
      /(?:above|over|more\s+than|min|at\s+least|starting\s+from)\s*(?:৳|tk\.?|bdt|\$)?\s*([\d,]+k?)/i
    )
    if (minMatch) {
      minPrice = parseNumericToken(minMatch[1] ?? "")
    }
  }

  let location: string | undefined
  for (const loc of KNOWN_LOCATIONS) {
    if (new RegExp(`\\b${escapeRegex(loc)}\\b`, "i").test(lower)) {
      location = loc === "chittagong" ? "chattogram" : loc
      break
    }
  }

  let condition: ListingCondition | undefined
  if (/\blike[\s-]new\b/.test(lower)) {
    condition = "like-new"
  } else if (/\brefurbished\b/.test(lower)) {
    condition = "refurbished"
  } else if (/\bbrand\s+new\b|\bnew\s+(?:item|phone|laptop|condition)\b/.test(lower)) {
    condition = "new"
  } else if (/\bused\b|\bsecond[\s-]?hand\b|\bpre[\s-]?owned\b/.test(lower)) {
    condition = "used"
  }

  const tokens = lower
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(
      (token) =>
        token.length >= 2 &&
        !STOP_WORDS.has(token) &&
        !/^\d+k?$/.test(token) &&
        !KNOWN_LOCATIONS.includes(token)
    )

  return {
    minPrice,
    maxPrice,
    location,
    condition,
    keywords: Array.from(new Set(tokens)).slice(0, 5),
  }
}

async function fetchApprovedListingsContext(intent: SearchIntent) {
  const categories = await CategoryModel.find({ isActive: true })
    .select({ name: 1, slug: 1 })
    .lean<Pick<ICategory, "_id" | "name" | "slug">[]>()
    .exec()

  const categoryNameById = new Map<string, string>()
  for (const cat of categories) {
    categoryNameById.set(String(cat._id), cat.name)
  }

  const filter: Record<string, unknown> = { status: "active" }
  if (intent.minPrice !== undefined || intent.maxPrice !== undefined) {
    const price: Record<string, number> = {}
    if (intent.minPrice !== undefined) price.$gte = intent.minPrice
    if (intent.maxPrice !== undefined) price.$lte = intent.maxPrice
    filter.price = price
  }
  if (intent.location) {
    filter.location = new RegExp(escapeRegex(intent.location), "i")
  }
  if (intent.condition) {
    filter.condition = intent.condition
  }

  // Try matching keywords first; also fall back to broader approved listings if needed.
  let matched: IListing[] = []
  if (intent.keywords.length > 0) {
    const matchedCatIds: Types.ObjectId[] = []
    for (const cat of categories) {
      if (
        intent.keywords.some(
          (kw) =>
            cat.name.toLowerCase().includes(kw) ||
            cat.slug.toLowerCase().includes(kw)
        )
      ) {
        matchedCatIds.push(cat._id)
      }
    }

    const orClauses: Record<string, unknown>[] = intent.keywords.map((kw) => ({
      title: new RegExp(escapeRegex(kw), "i"),
    }))
    for (const kw of intent.keywords) {
      orClauses.push({ description: new RegExp(escapeRegex(kw), "i") })
    }
    if (matchedCatIds.length > 0) {
      orClauses.push({ categoryId: { $in: matchedCatIds } })
    }

    matched = await ListingModel.find({ ...filter, $or: orClauses })
      .sort({ isFeatured: -1, views: -1, createdAt: -1 })
      .limit(12)
      .lean<IListing[]>()
      .exec()
  }

  // If no keyword filter or zero keyword hits, still honor budget/location/condition filters.
  if (matched.length === 0) {
    matched = await ListingModel.find(filter)
      .sort({ isFeatured: -1, views: -1, createdAt: -1 })
      .limit(12)
      .lean<IListing[]>()
      .exec()
  }

  return {
    listings: matched,
    categoryNames: categories.map((c) => c.name),
    categoryNameById,
  }
}

function buildSystemInstruction(
  listings: IListing[],
  categoryNames: string[],
  categoryNameById: Map<string, string>,
  intent: SearchIntent
): string {
  const catalogJson = listings.map((item) => ({
    id: String(item._id),
    title: item.title,
    price: item.price,
    currency: item.currency,
    condition: item.condition,
    location: item.location,
    category: categoryNameById.get(String(item.categoryId)) ?? "Marketplace",
    description: item.description.slice(0, 180),
  }))

  const activeFilters = [
    intent.minPrice !== undefined ? `minPrice=${intent.minPrice}` : null,
    intent.maxPrice !== undefined ? `maxPrice=${intent.maxPrice}` : null,
    intent.location ? `location=${intent.location}` : null,
    intent.condition ? `condition=${intent.condition}` : null,
    intent.keywords.length > 0 ? `keywords=${intent.keywords.join(",")}` : null,
  ].filter(Boolean)

  return [
    "You are the AmerBazar (আমার বাজার) AI Shopping Assistant — a helpful, concise guide for a community marketplace of pre-owned goods in Bangladesh.",
    "",
    "STRICT ANTI-FABRICATION RULES:",
    "- Recommend products ONLY from the APPROVED_LISTINGS JSON below.",
    "- Every ID in `recommendedIds` MUST exactly match an `id` from APPROVED_LISTINGS.",
    "- NEVER invent product titles, prices, sellers, stock, locations, or IDs.",
    "- If APPROVED_LISTINGS is empty or nothing matches the buyer's request, honestly tell the user no matching approved listings are currently available and return `recommendedIds: []`. Offer helpful alternatives (adjusting budget, location, or checking back later).",
    "- Keep replies friendly, concise, and practical (under ~180 words unless detailed explanation is asked). Use plain text with short bullet points when helpful.",
    "",
    "PRODUCT CONDITION DEFINITIONS (AmerBazar standards):",
    "- new: Unused, unopened or like-factory item in original packaging.",
    "- like-new: Briefly used with virtually no visible wear; fully functional.",
    "- used: Normal signs of prior use; working properly. Buyers should inspect carefully before confirming delivery.",
    "- refurbished: Professionally inspected, repaired, or restored to working condition.",
    "",
    "AMERBAZAR MARKETPLACE FAQS & WORKFLOWS:",
    "- Buying: Browse approved listings → open product details → click Proceed to Order → enter shipping details → pay securely via Stripe Hosted Checkout. Payment is verified server-side; sellers cannot mark orders paid manually.",
    "- Orders & Delivery: Pending → Confirmed (paid) → Shipped (seller) → Delivered (buyer confirms). Only delivered orders can be reviewed (1–5 stars).",
    "- Refunds: Admins can process refunds on verified paid orders via Stripe Refunds from the Transactions console; refunded orders transition cleanly to Refunded status.",
    "- Selling: Register/sign in → apply at /become-a-seller with business details → wait for Admin approval (pending sellers cannot publish listings) → create listings in Seller Dashboard → Admin approves listings before they go live publicly.",
    "- Safety tips: Inspect electronics, battery health, IMEI/serial numbers, and accessories before confirming delivery. Meet in well-lit public places for local pickup. Never share card details or OTPs outside Stripe Checkout.",
    "- Wishlist & Reviews: Save items via the heart button and manage them in Buyer Dashboard → Wishlist. Leave honest ratings after delivery.",
    "",
    `ACTIVE_CATEGORIES: ${categoryNames.length > 0 ? categoryNames.join(", ") : "None yet"}`,
    `DETECTED_FILTERS: ${activeFilters.length > 0 ? activeFilters.join(", ") : "none"}`,
    `APPROVED_LISTINGS (${catalogJson.length} items):`,
    JSON.stringify(catalogJson),
    "",
    "RESPONSE FORMAT: Return valid JSON with:",
    '- "reply": helpful answer grounded ONLY in APPROVED_LISTINGS and the marketplace FAQs above.',
    '- "recommendedIds": array of exact string IDs from APPROVED_LISTINGS (max 6, empty array if none match or for FAQ-only answers).',
    '- "followUpSuggestions": array of up to 3 short follow-up questions/prompts (each <= 60 chars).',
  ].join("\n")
}

export const assistantService = {
  async chat(input: AssistantChatBodyInput) {
    const intent = extractSearchIntent(input.message)
    const { listings, categoryNames, categoryNameById } =
      await fetchApprovedListingsContext(intent)

    // Lookup map ensures zero fabricated products can ever leak to the client.
    const approvedById = new Map<string, IListing>()
    for (const item of listings) {
      approvedById.set(String(item._id), item)
    }

    const systemInstruction = buildSystemInstruction(
      listings,
      categoryNames,
      categoryNameById,
      intent
    )

    const turns: GeminiConversationTurn[] = [
      ...input.history.map((msg) => ({
        role: (msg.role === "assistant" ? "model" : "user") as "user" | "model",
        text: msg.content,
      })),
      { role: "user", text: input.message },
    ]

    const modelReply = await activeGeminiGateway.generateAssistantReply({
      systemInstruction,
      turns,
    })

    // Hard server-side filter: drop any ID not present in MongoDB's approved listings.
    const seen = new Set<string>()
    const recommendations: AssistantRecommendation[] = []
    for (const rawId of modelReply.recommendedIds) {
      if (seen.has(rawId)) continue
      const match = approvedById.get(rawId)
      if (!match) continue
      seen.add(rawId)
      recommendations.push({
        id: String(match._id),
        slug: match.slug,
        title: match.title,
        price: match.price,
        currency: match.currency,
        condition: match.condition,
        location: match.location,
        categoryName: categoryNameById.get(String(match.categoryId)) ?? "Marketplace",
        image: match.images[0] ?? "",
      })
    }

    return {
      reply: modelReply.reply,
      recommendations,
      followUpSuggestions: modelReply.followUpSuggestions,
      matchedCount: listings.length,
      appliedFilters: {
        minPrice: intent.minPrice ?? null,
        maxPrice: intent.maxPrice ?? null,
        location: intent.location ?? null,
        condition: intent.condition ?? null,
      },
    }
  },
}
