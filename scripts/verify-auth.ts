import assert from "node:assert/strict"
import crypto from "node:crypto"
import http from "node:http"
import type { AddressInfo } from "node:net"

import mongoose from "mongoose"

import { createApp } from "../src/express-app.js"
import { getAuth, resetAuthForTests } from "../src/config/auth.js"
import { connectDB, disconnectDB } from "../src/config/db.js"
import { createBetterAuthMiddleware } from "../src/middlewares/better-auth.middleware.js"
import { syncAllIndexes } from "../src/modules/index.js"
import { CategoryModel } from "../src/modules/categories/category.model.js"
import { ListingModel } from "../src/modules/listings/listing.model.js"
import { SellerApplicationModel } from "../src/modules/seller-applications/seller-application.model.js"
import { UserModel } from "../src/modules/users/user.model.js"

function mergeCookies(headers: Headers): string {
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] })
    .getSetCookie
  const rawList =
    typeof getSetCookie === "function"
      ? getSetCookie.call(headers)
      : headers.get("set-cookie")
        ? [headers.get("set-cookie")!]
        : []

  return rawList
    .map((entry) => entry.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ")
}

async function reqJson(
  baseUrl: string,
  path: string,
  init: RequestInit = {}
) {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json")
  }
  if (!headers.has("Origin")) {
    headers.set("Origin", "http://localhost:3000")
  }
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers })
  const payload = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null
  return {
    status: response.status,
    headers: response.headers,
    cookie: mergeCookies(response.headers),
    payload,
  }
}

async function run() {
  const tag = crypto.randomBytes(4).toString("hex")
  const buyerEmail = `auth-buyer-${tag}@amerbazar.test`
  const adminEmail = `auth-admin-${tag}@amerbazar.test`
  const sellerEmail = `auth-seller-${tag}@amerbazar.test`
  const strongPassword = `Abc123!${tag}`

  await connectDB()
  await syncAllIndexes()

  const auth = getAuth()
  const app = createApp({
    auth,
    authMiddleware: createBetterAuthMiddleware(auth),
  })
  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  let categoryId = ""
  const createdEmails = [buyerEmail, adminEmail, sellerEmail]
  const createdUserIds: string[] = []
  let createdListingId = ""

  try {
    // 1. Untrusted Origin blocked by CORS/CSRF (403)
    const badOrigin = await reqJson(baseUrl, "/api/auth/sign-up/email", {
      method: "POST",
      headers: { Origin: "https://evil.example" },
      body: JSON.stringify({
        name: "Evil Origin",
        email: buyerEmail,
        password: strongPassword,
      }),
    })
    assert.equal(badOrigin.status, 403, "Untrusted origin must be rejected")

    // 2. Password validation (weak passwords must be rejected)
    const shortPw = await reqJson(baseUrl, "/api/auth/sign-up/email", {
      method: "POST",
      body: JSON.stringify({
        name: "Weak Short",
        email: buyerEmail,
        password: "Ab1",
      }),
    })
    assert.ok(shortPw.status >= 400, "Short password must fail")

    const noUpperPw = await reqJson(baseUrl, "/api/auth/sign-up/email", {
      method: "POST",
      body: JSON.stringify({
        name: "Weak Lower",
        email: buyerEmail,
        password: "alllowercase",
      }),
    })
    assert.ok(noUpperPw.status >= 400, "Password without uppercase must fail")
    console.log("✓ Password complexity validation verified")

    // 2. Privilege escalation attempt (`role: "admin"` must be forced to `user`)
    const buyerSignup = await reqJson(baseUrl, "/api/auth/sign-up/email", {
      method: "POST",
      body: JSON.stringify({
        name: "Auth Buyer",
        email: buyerEmail,
        password: strongPassword,
        role: "admin",
      }),
    })
    assert.equal(buyerSignup.status, 200, JSON.stringify(buyerSignup.payload))
    const buyerCookie = buyerSignup.cookie
    assert.ok(buyerCookie, "Signup must issue session cookie")
    const buyerId = (buyerSignup.payload?.user as { id: string }).id
    createdUserIds.push(buyerId)

    const buyerMe = await reqJson(baseUrl, "/api/users/me", {
      headers: { cookie: buyerCookie },
    })
    assert.equal(buyerMe.status, 200)
    assert.equal(
      (buyerMe.payload?.data as { role: string }).role,
      "user",
      "Self-assigned admin role MUST be blocked"
    )
    assert.equal(
      (buyerMe.payload?.data as { sellerStatus: string }).sellerStatus,
      "none"
    )
    console.log("✓ Buyer registration, session cookie & admin-escalation block verified")

    // 3. Invalid login rejected; valid login persists session
    const badLogin = await reqJson(baseUrl, "/api/auth/sign-in/email", {
      method: "POST",
      body: JSON.stringify({ email: buyerEmail, password: "WrongPassword1" }),
    })
    assert.equal(badLogin.status, 401)

    const goodLogin = await reqJson(baseUrl, "/api/auth/sign-in/email", {
      method: "POST",
      body: JSON.stringify({ email: buyerEmail, password: strongPassword }),
    })
    assert.equal(goodLogin.status, 200)
    assert.ok(goodLogin.cookie)
    console.log("✓ Invalid login (401) & valid login session verified")

    // 4. Logout invalidates session cookie
    const signOut = await reqJson(baseUrl, "/api/auth/sign-out", {
      method: "POST",
      headers: { cookie: goodLogin.cookie },
    })
    assert.equal(signOut.status, 200)
    const afterLogout = await reqJson(baseUrl, "/api/users/me", {
      headers: { cookie: goodLogin.cookie },
    })
    assert.equal(afterLogout.status, 401, "Revoked session must return 401")
    console.log("✓ Logout & session revocation verified")

    // 5. Seller signup -> forced `pending` + auto SellerApplication
    const sellerSignup = await reqJson(baseUrl, "/api/auth/sign-up/email", {
      method: "POST",
      body: JSON.stringify({
        name: "Auth Seller",
        email: sellerEmail,
        password: strongPassword,
        role: "seller",
        businessName: `Seller Shop ${tag}`,
        businessDescription: "Pre-owned camera and laptop specialist shop.",
      }),
    })
    assert.equal(sellerSignup.status, 200, JSON.stringify(sellerSignup.payload))
    const sellerCookie = sellerSignup.cookie
    const sellerId = (sellerSignup.payload?.user as { id: string }).id
    createdUserIds.push(sellerId)

    const sellerMe = await reqJson(baseUrl, "/api/users/me", {
      headers: { cookie: sellerCookie },
    })
    assert.equal((sellerMe.payload?.data as { role: string }).role, "seller")
    assert.equal(
      (sellerMe.payload?.data as { sellerStatus: string }).sellerStatus,
      "pending"
    )

    const sellerApps = await reqJson(baseUrl, "/api/seller-applications/me", {
      headers: { cookie: sellerCookie },
    })
    assert.equal(sellerApps.status, 200)
    const apps = sellerApps.payload?.data as { id: string; status: string }[]
    assert.equal(apps.length, 1)
    assert.equal(apps[0]?.status, "pending")
    const applicationId = apps[0]!.id
    console.log("✓ Seller registration forced pending + auto SellerApplication verified")

    // 6. JWT issuance (/api/auth/token) + JWKS (/api/auth/jwks) + Bearer auth
    const jwksRes = await reqJson(baseUrl, "/api/auth/jwks")
    assert.equal(jwksRes.status, 200)
    assert.ok(Array.isArray(jwksRes.payload?.keys))

    const tokenRes = await reqJson(baseUrl, "/api/auth/token", {
      headers: { cookie: sellerCookie },
    })
    assert.equal(tokenRes.status, 200)
    const sellerJwt = tokenRes.payload?.token as string
    assert.ok(sellerJwt && sellerJwt.split(".").length === 3)

    const forgedJwt = await reqJson(baseUrl, "/api/users/me", {
      headers: { Authorization: "Bearer invalid.jwt.token" },
    })
    assert.equal(forgedJwt.status, 401)

    const jwtMe = await reqJson(baseUrl, "/api/users/me", {
      headers: { Authorization: `Bearer ${sellerJwt}` },
    })
    assert.equal(jwtMe.status, 200)
    assert.equal((jwtMe.payload?.data as { id: string }).id, sellerId)
    console.log("✓ JWT issuance, JWKS endpoint, Bearer auth & forged token rejection verified")

    // 7. Create admin account (promote in DB — never via public signup)
    const adminSignup = await reqJson(baseUrl, "/api/auth/sign-up/email", {
      method: "POST",
      body: JSON.stringify({
        name: "Auth Admin",
        email: adminEmail,
        password: strongPassword,
      }),
    })
    const adminCookie = adminSignup.cookie
    const adminId = (adminSignup.payload?.user as { id: string }).id
    createdUserIds.push(adminId)
    await UserModel.findByIdAndUpdate(adminId, { $set: { role: "admin" } }).exec()

    const catRes = await reqJson(baseUrl, "/api/categories", {
      method: "POST",
      headers: { cookie: adminCookie },
      body: JSON.stringify({ name: `Auth Cat ${tag}` }),
    })
    assert.equal(catRes.status, 201)
    categoryId = (catRes.payload?.data as { id: string }).id

    // 8. Pending seller MUST NOT create listings (403)
    const pendingCreate = await reqJson(baseUrl, "/api/listings", {
      method: "POST",
      headers: { Authorization: `Bearer ${sellerJwt}` },
      body: JSON.stringify({
        title: `Blocked Listing ${tag}`,
        description: "Pending sellers must not be allowed to publish listings.",
        images: ["https://images.unsplash.com/photo-1517336714731-489689fd1ca8"],
        price: 12000,
        categoryId,
        condition: "used",
        location: "Dhaka",
      }),
    })
    assert.equal(pendingCreate.status, 403, "Pending seller must get 403")
    console.log("✓ Pending seller blocked from creating listings (403)")

    // 9. Admin approves seller -> SAME JWT can now create listings immediately
    const approveRes = await reqJson(
      baseUrl,
      `/api/seller-applications/${applicationId}/review`,
      {
        method: "PATCH",
        headers: { cookie: adminCookie },
        body: JSON.stringify({ status: "approved" }),
      }
    )
    assert.equal(approveRes.status, 200)

    const approvedCreate = await reqJson(baseUrl, "/api/listings", {
      method: "POST",
      headers: { Authorization: `Bearer ${sellerJwt}` },
      body: JSON.stringify({
        title: `Approved Seller Item ${tag}`,
        description: "Created immediately after admin approval using existing JWT.",
        images: ["https://images.unsplash.com/photo-1517336714731-489689fd1ca8"],
        price: 25000,
        categoryId,
        condition: "like-new",
        location: "Dhaka",
      }),
    })
    assert.equal(approvedCreate.status, 201)
    createdListingId = (approvedCreate.payload?.data as { id: string }).id

    // 10. Ownership check: buyer cannot edit approved seller's listing
    const hijackEdit = await reqJson(
      baseUrl,
      `/api/listings/${createdListingId}`,
      {
        method: "PATCH",
        headers: { cookie: buyerCookie },
        body: JSON.stringify({ price: 1 }),
      }
    )
    assert.equal(hijackEdit.status, 403)
    console.log("✓ Admin approval (live JWT privilege refresh) & ownership check verified")

    // 11. Banning user immediately blocks even existing valid JWT (403)
    const banRes = await reqJson(baseUrl, `/api/users/${sellerId}/ban`, {
      method: "PATCH",
      headers: { cookie: adminCookie },
      body: JSON.stringify({ isBanned: true, banReason: "Security test" }),
    })
    assert.equal(banRes.status, 200)

    const bannedAccess = await reqJson(baseUrl, "/api/users/me", {
      headers: { Authorization: `Bearer ${sellerJwt}` },
    })
    assert.equal(bannedAccess.status, 403, "Banned user must be blocked immediately")
    console.log("✓ Banned user immediately blocked (403) even with valid JWT")

    console.log("\nAll Better Auth, JWT, RBAC & ownership tests passed!")
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    if (createdListingId) await ListingModel.findByIdAndDelete(createdListingId).exec()
    if (categoryId) await CategoryModel.findByIdAndDelete(categoryId).exec()

    const db = mongoose.connection.db
    if (db && createdUserIds.length > 0) {
      const objectIds = createdUserIds.map((id) => new mongoose.Types.ObjectId(id))
      await SellerApplicationModel.deleteMany({ userId: { $in: objectIds } }).exec()
      await db.collection("session").deleteMany({ userId: { $in: objectIds } })
      await db.collection("account").deleteMany({ userId: { $in: objectIds } })
      await db.collection("session").deleteMany({ userId: { $in: createdUserIds } })
      await db.collection("account").deleteMany({ userId: { $in: createdUserIds } })
      await UserModel.deleteMany({ email: { $in: createdEmails } }).exec()
    }
    resetAuthForTests()
    await disconnectDB()
  }
}

run().catch((error) => {
  console.error("Auth verification failed:", error)
  process.exit(1)
})
