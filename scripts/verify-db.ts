import assert from "node:assert/strict"
import crypto from "node:crypto"

import { COLLECTIONS } from "../src/config/constants.js"
import { connectDB, disconnectDB } from "../src/config/db.js"
import { categoryRepository } from "../src/modules/categories/category.repository.js"
import { domainModels, syncAllIndexes } from "../src/modules/index.js"
import { listingRepository } from "../src/modules/listings/listing.repository.js"
import { orderRepository } from "../src/modules/orders/order.repository.js"
import { paymentRepository } from "../src/modules/payments/payment.repository.js"
import { reviewRepository } from "../src/modules/reviews/review.repository.js"
import { sellerApplicationRepository } from "../src/modules/seller-applications/seller-application.repository.js"
import { userRepository } from "../src/modules/users/user.repository.js"

async function expectThrows(
  label: string,
  fn: () => Promise<unknown>,
  matcher?: (error: unknown) => boolean
) {
  let threw = false
  try {
    await fn()
  } catch (error) {
    threw = true
    if (matcher && !matcher(error)) {
      throw new Error(`Unexpected error for "${label}": ${String(error)}`, {
        cause: error,
      })
    }
  }
  assert.equal(threw, true, `Expected "${label}" to throw`)
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  )
}

async function run() {
  const tag = crypto.randomBytes(4).toString("hex")
  const cleanupIds: {
    review?: string
    payment?: string
    order?: string
    listing?: string
    category?: string
    application?: string
    buyer?: string
    seller?: string
  } = {}

  await connectDB()

  try {
    // 1. Sync collections & indexes
    const synced = await syncAllIndexes()
    const expected = Object.values(COLLECTIONS)
    assert.deepEqual(synced, expected, "All 7 core collections must be synced")
    console.log(`✓ Synced ${synced.length} collections: ${synced.join(", ")}`)

    for (const model of domainModels) {
      const indexes = await model.collection.indexes()
      console.log(
        `  - ${model.collection.collectionName}: ${indexes.length} indexes (${indexes.map((idx) => idx.name).join(", ")})`
      )
    }

    // 2. Users + unique email + wishlist
    const buyer = await userRepository.create({
      name: "Verify Buyer",
      email: `verify-buyer-${tag}@amerbazar.test`,
      role: "user",
    })
    cleanupIds.buyer = String(buyer._id)

    const seller = await userRepository.create({
      name: "Verify Seller",
      email: `verify-seller-${tag}@amerbazar.test`,
      role: "seller",
      sellerStatus: "approved",
      businessName: "Verify Goods",
    })
    cleanupIds.seller = String(seller._id)

    await expectThrows(
      "duplicate user email",
      () =>
        userRepository.create({
          name: "Duplicate Buyer",
          email: `VERIFY-BUYER-${tag}@amerbazar.test`,
        }),
      isDuplicateKey
    )
    console.log("✓ users CRUD & email uniqueness verified")

    // 3. Categories + unique slug
    const category = await categoryRepository.create({
      name: `Verify Electronics ${tag}`,
      slug: `verify-electronics-${tag}`,
      description: "Temporary verification category",
    })
    cleanupIds.category = String(category._id)

    await expectThrows(
      "duplicate category slug",
      () =>
        categoryRepository.create({
          name: "Duplicate Slug Cat",
          slug: `verify-electronics-${tag}`,
        }),
      isDuplicateKey
    )
    console.log("✓ categories CRUD & slug uniqueness verified")

    // 4. Listings + search + atomic reservation
    const listing = await listingRepository.create(
      seller._id,
      {
        title: `Verify Laptop ${tag}`,
        description:
          "Temporary verified listing document used strictly for automated schema testing.",
        images: ["https://images.unsplash.com/photo-1517336714731-489689fd1ca8"],
        price: 45000,
        currency: "BDT",
        categoryId: String(category._id),
        condition: "like-new",
        location: "Dhaka",
      },
      { initialStatus: "active" }
    )
    cleanupIds.listing = String(listing._id)

    const searchResult = await listingRepository.search({
      q: tag,
      categoryId: String(category._id),
      sort: "price-asc",
    })
    assert.equal(searchResult.meta.total, 1, "Text search should match 1 listing")

    await userRepository.addToWishlist(buyer._id, listing._id)
    const updatedBuyer = await userRepository.findById(buyer._id)
    assert.equal(updatedBuyer?.wishlist.length, 1)
    await userRepository.removeFromWishlist(buyer._id, listing._id)

    const catCount = await listingRepository.countByCategory(category._id)
    assert.equal(catCount, 1)
    console.log("✓ listings CRUD, text search, wishlist & category count verified")

    // 5. Orders + self-purchase guard + active listing uniqueness
    await expectThrows("buyer cannot buy own listing", () =>
      orderRepository.create({
        buyerId: String(seller._id),
        sellerId: String(seller._id),
        listingId: String(listing._id),
        listingSnapshot: {
          title: listing.title,
          image: listing.images[0] ?? "",
          price: listing.price,
          condition: listing.condition,
        },
        amount: listing.price,
        currency: "BDT",
        shippingAddress: {
          fullName: "Verify Seller",
          phone: "+8801700000000",
          street: "Road 1, Banani",
          city: "Dhaka",
        },
      })
    )

    const order = await orderRepository.create({
      buyerId: String(buyer._id),
      sellerId: String(seller._id),
      listingId: String(listing._id),
      listingSnapshot: {
        title: listing.title,
        image: listing.images[0] ?? "",
        price: listing.price,
        condition: listing.condition,
      },
      amount: listing.price,
      currency: "BDT",
      shippingAddress: {
        fullName: "Verify Buyer",
        phone: "+8801700000001",
        street: "Road 11, Dhanmondi",
        city: "Dhaka",
      },
    })
    cleanupIds.order = String(order._id)

    const reserved = await listingRepository.reserveListing(
      listing._id,
      buyer._id,
      order._id
    )
    assert.ok(reserved, "First reservation should succeed")

    const doubleReserve = await listingRepository.reserveListing(
      listing._id,
      buyer._id,
      order._id
    )
    assert.equal(doubleReserve, null, "Second active reservation must fail")

    await listingRepository.releaseReservation(listing._id, order._id)

    await expectThrows(
      "duplicate active order on same listing",
      () =>
        orderRepository.create({
          buyerId: String(buyer._id),
          sellerId: String(seller._id),
          listingId: String(listing._id),
          listingSnapshot: {
            title: listing.title,
            image: listing.images[0] ?? "",
            price: listing.price,
            condition: listing.condition,
          },
          amount: listing.price,
          currency: "BDT",
          shippingAddress: {
            fullName: "Verify Buyer",
            phone: "+8801700000001",
            street: "Road 11, Dhanmondi",
            city: "Dhaka",
          },
        }),
      isDuplicateKey
    )
    console.log("✓ orders CRUD, reservation lock & duplicate-active guard verified")

    // 6. Payments + unique orderId
    const payment = await paymentRepository.create({
      orderId: String(order._id),
      transactionId: `tx-verify-${tag}`,
      amount: order.amount,
      currency: "BDT",
      method: "sslcommerz",
    })
    cleanupIds.payment = String(payment._id)

    await expectThrows(
      "duplicate payment for order",
      () =>
        paymentRepository.create({
          orderId: String(order._id),
          transactionId: `tx-verify-dup-${tag}`,
          amount: order.amount,
          currency: "BDT",
          method: "stripe",
        }),
      isDuplicateKey
    )

    const paid = await paymentRepository.updateStatus(payment._id, {
      status: "paid",
      gatewayResponse: { verified: true },
    })
    assert.equal(paid?.status, "paid")
    assert.ok(paid?.paidAt)
    console.log("✓ payments CRUD, uniqueness & paid transition verified")

    // 7. Reviews + unique orderId + rating aggregation
    await expectThrows("seller cannot review own listing", () =>
      reviewRepository.create({
        orderId: String(order._id),
        reviewerId: String(seller._id),
        sellerId: String(seller._id),
        listingId: String(listing._id),
        rating: 5,
        comment: "Trying to review myself",
      })
    )

    const review = await reviewRepository.create({
      orderId: String(order._id),
      reviewerId: String(buyer._id),
      sellerId: String(seller._id),
      listingId: String(listing._id),
      rating: 5,
      title: "Smooth handoff",
      comment: "Item arrived exactly as described and well packed.",
    })
    cleanupIds.review = String(review._id)

    await expectThrows(
      "duplicate review for order",
      () =>
        reviewRepository.create({
          orderId: String(order._id),
          reviewerId: String(buyer._id),
          sellerId: String(seller._id),
          listingId: String(listing._id),
          rating: 4,
          comment: "Duplicate review attempt",
        }),
      isDuplicateKey
    )

    const sellerAgg = await reviewRepository.aggregateForSeller(seller._id)
    assert.deepEqual(sellerAgg, { ratingAverage: 5, ratingCount: 1 })
    const listingAgg = await reviewRepository.aggregateForListing(listing._id)
    assert.deepEqual(listingAgg, { ratingAverage: 5, ratingCount: 1 })
    console.log("✓ reviews CRUD, uniqueness & rating aggregations verified")

    // 8. Seller applications + partial unique pending constraint
    const appDoc = await sellerApplicationRepository.create({
      userId: String(buyer._id),
      businessName: `Verify Shop ${tag}`,
      businessDescription: "Temporary seller application for verification script.",
      nidOrDocument: `private://nid/verify-${tag}.pdf`,
    })
    cleanupIds.application = String(appDoc._id)

    await expectThrows(
      "duplicate pending seller application",
      () =>
        sellerApplicationRepository.create({
          userId: String(buyer._id),
          businessName: `Verify Shop Dup ${tag}`,
          businessDescription: "Should be blocked by partial unique index.",
        }),
      isDuplicateKey
    )

    const reviewed = await sellerApplicationRepository.review(appDoc._id, {
      status: "approved",
      reviewedBy: String(seller._id),
    })
    assert.equal(reviewed?.status, "approved")
    console.log("✓ sellerApplications CRUD, partial unique index & review verified")

    console.log("\nAll database connectivity and model tests passed!")
  } finally {
    if (cleanupIds.review) await reviewRepository.deleteById(cleanupIds.review)
    if (cleanupIds.payment) await paymentRepository.deleteById(cleanupIds.payment)
    if (cleanupIds.order) await orderRepository.deleteById(cleanupIds.order)
    if (cleanupIds.listing) await listingRepository.deleteById(cleanupIds.listing)
    if (cleanupIds.category) await categoryRepository.deleteById(cleanupIds.category)
    if (cleanupIds.application)
      await sellerApplicationRepository.deleteById(cleanupIds.application)
    if (cleanupIds.buyer) await userRepository.deleteById(cleanupIds.buyer)
    if (cleanupIds.seller) await userRepository.deleteById(cleanupIds.seller)
    await disconnectDB()
  }
}

run().catch((error) => {
  console.error("Database verification failed:", error)
  process.exit(1)
})
