# AmerBazar-Server REST API Reference

Base URL (local): `http://localhost:8000/api`

## Conventions

- **Success envelope:** `{ "data": <object | array> }`
- **Paginated envelope:** `{ "data": [...], "meta": { "page": 1, "limit": 12, "total": 42, "pages": 4 } }`
- **Error envelope:** `{ "error": { "message": "...", "issues"?: [{ "path": "...", "message": "..." }] } }`
- **Status codes:** `200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict`, `422 Unprocessable Entity`, `500 Internal Server Error`.
- **Auth & RBAC:** Protected routes require `req.user` (populated by Better Auth / JWT middleware in the auth phase; currently fail closed with `401`). Roles: `user`, `seller` (must have `sellerStatus: "approved"` to sell), `admin`.

---

## Authentication (Better Auth + JWT)

Mounted at `/api/auth/*splat` (Express 5 catch-all, **before** body parsers):

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/auth/sign-up/email` | Register buyer (`role: "user"`) or seller (`role: "seller"` → forced `sellerStatus: "pending"` + auto `sellerApplications` doc). `admin` self-assignment blocked. Password rule: ≥6 chars, 1 uppercase, 1 lowercase. |
| `POST` | `/api/auth/sign-in/email` | Email/password login; sets HTTP-only session cookie stored in MongoDB `session` |
| `POST` | `/api/auth/sign-out` | Revokes session and clears cookie |
| `GET` | `/api/auth/get-session` | Returns active session + user |
| `GET` | `/api/auth/token` | Issues short-lived signed JWT (`JWT_EXPIRES_IN`, default `15m`) |
| `GET` | `/api/auth/jwks` | Public JSON Web Key Set for JWT signature verification |

Protected endpoints accept either `Authorization: Bearer <jwt>` (verified via `jose` against Better Auth JWKS) or the Better Auth session cookie, and always reload `role`, `sellerStatus`, and `isBanned` from MongoDB so approvals/bans take effect immediately.

## Health

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Liveness probe including MongoDB connection status |

## Users (`/api/users`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/users/me` | Auth | Current user profile |
| `PATCH` | `/api/users/me` | Auth | Update own profile (`name`, `image`, `phone`, `address`, `businessName`, `businessDescription`) |
| `GET` | `/api/users/me/wishlist` | Auth | List active wishlisted listings |
| `POST` | `/api/users/me/wishlist` | Auth | Add `{ listingId }` to wishlist |
| `DELETE` | `/api/users/me/wishlist/:listingId` | Auth | Remove listing from wishlist |
| `GET` | `/api/users/:id` | Public | Public seller/member profile (hides banned accounts) |
| `GET` | `/api/users` | Admin | Paginated user list (`page`, `limit`, `role`, `sellerStatus`, `isBanned`, `q`) |
| `PATCH` | `/api/users/:id/ban` | Admin | Ban/unban account (`isBanned`, `banReason?`, `bannedUntil?`); self-ban blocked |
| `PATCH` | `/api/users/:id/role` | Admin | Update `role` and `sellerStatus`; self-demotion blocked |

## Categories (`/api/categories`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/categories` | Public | List active categories (`?includeInactive=true` for Admin) |
| `GET` | `/api/categories/:slug` | Public | Category details by slug |
| `POST` | `/api/categories` | Admin | Create category (`name`, `slug?`, `description?`, `image?`, `isActive?`) |
| `PATCH` | `/api/categories/:id` | Admin | Update category |
| `DELETE` | `/api/categories/:id` | Admin | Delete category (`409` if any listing references it) |

## Listings (`/api/listings`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/listings` | Public | Search active listings (`q`, `categoryId`, `condition`, `minPrice`, `maxPrice`, `location`, `featured`, `sort`: `newest\|price-asc\|price-desc\|popular`, `page`, `limit`) |
| `GET` | `/api/listings/me` | Auth | Seller's own listings (all statuses, filterable) |
| `GET` | `/api/listings/admin` | Admin | All listings across all statuses |
| `GET` | `/api/listings/:slug` | Public* | Listing details (*non-active only visible to owner/admin; increments views for public visitors) |
| `POST` | `/api/listings` | Approved Seller / Admin | Create listing (sellers start as `pending`, admins as `active`) |
| `PATCH` | `/api/listings/:id` | Owner / Admin | Update non-sold listing |
| `DELETE` | `/api/listings/:id` | Owner / Admin | Delete listing (`409` if order history exists) |
| `PATCH` | `/api/listings/:id/moderate` | Admin | Approve (`active`) or reject (`rejected`, `rejectionReason?`) |
| `PATCH` | `/api/listings/:id/feature` | Admin | Toggle `isFeatured` |

## Orders (`/api/orders`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/orders` | Auth | Place order (`{ listingId, shippingAddress }`); server derives price/seller & atomically reserves listing |
| `GET` | `/api/orders/me` | Auth | Buyer's orders (`status`, `paymentStatus`, `page`, `limit`) |
| `GET` | `/api/orders/sales` | Approved Seller / Admin | Seller's incoming sales orders |
| `GET` | `/api/orders/admin` | Admin | All orders |
| `GET` | `/api/orders/:id` | Buyer / Seller / Admin | Order details + timeline |
| `PATCH` | `/api/orders/:id/ship` | Seller / Admin | Transition `confirmed` (paid) → `shipped` |
| `PATCH` | `/api/orders/:id/deliver` | Buyer / Admin | Transition `shipped` → `delivered` |
| `PATCH` | `/api/orders/:id/cancel` | Buyer / Admin | Cancel `pending` unpaid order & release reservation |

## Payments (`/api/payments`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/payments/stripe/checkout` | Buyer / Admin | Create a hosted Stripe Checkout session (`{ orderId }`) using server-derived order amount/currency/customer details; generates unique `transactionId`, blocks paid/refunded duplicates (`409`), regenerates session/tx on pending/failed retry |
| `POST` | `/api/payments/stripe/verify` | Buyer / Admin | Verify a returned Stripe Checkout session (`{ sessionId, orderId? }`) server-side (`payment_status === "paid"`, exact `amount_total`, `currency`, `sessionId`), atomically confirms order, marks listing `sold`, and releases reservation |
| `POST` | `/api/payments/stripe/webhook` | Public (Stripe HMAC) | Signed webhook (`stripe-signature` verified against raw unmodified body) handling `checkout.session.completed`, `async_payment_succeeded`, `async_payment_failed`, and `expired` idempotently |
| `GET` | `/api/payments/me` | Auth | Authenticated buyer's paginated payment history (`status`, `method`, `page`, `limit`) |
| `POST` | `/api/payments/initiate` | Buyer / Admin | Create/return pending payment (`{ orderId, method }`) using server-derived order amount |
| `GET` | `/api/payments/order/:orderId` | Buyer / Seller / Admin | Payment record for order |
| `GET` | `/api/payments/:id/receipt` | Buyer / Seller / Admin | Download binary PDF 1.4 payment receipt (`application/pdf`) generated server-side |
| `GET` | `/api/payments` | Admin | Paginated payment list (`status`, `method`, `page`, `limit`) |
| `POST` | `/api/payments/:id/refund` | Admin | Refund a verified `paid` payment (`{ reason }`, min 5 chars); calls Stripe Refunds API when `stripePaymentIntentId` exists and transitions payment & order to `refunded` |
| `PATCH` | `/api/payments/:id/status` | Admin | Idempotent transition (`paid` confirms order & marks listing `sold`; `failed`; `refunded`) |

## Reviews (`/api/reviews`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/reviews/seller/:sellerId` | Public | List reviews for a seller |
| `GET` | `/api/reviews/listing/:listingId` | Public | List reviews for a listing |
| `POST` | `/api/reviews` | Buyer of delivered order | Submit review (`orderId`, `rating` 1–5, `title?`, `comment`); updates seller & listing aggregates |
| `DELETE` | `/api/reviews/:id` | Reviewer / Admin | Delete review & recalculate rating aggregates |

## Seller Applications (`/api/seller-applications`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/seller-applications` | Auth | Apply for seller approval (`businessName`, `businessDescription`, `nidOrDocument?`); blocks duplicate pending |
| `GET` | `/api/seller-applications/me` | Auth | Current user's application history |
| `GET` | `/api/seller-applications` | Admin | Paginated list of applications (`status`, `page`, `limit`) |
| `PATCH` | `/api/seller-applications/:id/review` | Admin | Approve (promotes user to `role: "seller"`, `sellerStatus: "approved"`) or reject |

## Dashboard Analytics (`/api/dashboard`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/dashboard/buyer/summary` | Auth | Order counts, spend total, wishlist count, reviews written, recent orders |
| `GET` | `/api/dashboard/seller/summary` | Approved Seller / Admin | Listing stats, views, revenue, monthly revenue series, rating summary, recent orders |
| `GET` | `/api/dashboard/admin/summary` | Admin | Platform users by role, pending applications/listings, GMV, order breakdown, monthly volume |

## AI Shopping Assistant (`/api/assistant`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/assistant/chat` | Public (rate-limited) | Gemini-powered shopping assistant grounded strictly in approved (`status: "active"`) MongoDB listings, budget/location/condition parsing, AmerBazar condition explanations, buying/selling tips, and FAQs. Body: `{ message, history? }`. Returns `{ reply, recommendations, followUpSuggestions, matchedCount, appliedFilters }`. Drops any non-approved or fabricated product IDs server-side. |

## Notifications (`/api/notifications`)

Transactional updates also dispatch branded HTML emails via Resend when `RESEND_API_KEY` is configured (`emailStatus: "sent" | "skipped" | "failed"`).

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/notifications` | Auth | Paginated notifications for authenticated user (`?unreadOnly=true`, `page`, `limit`) + `unreadCount` |
| `GET` | `/api/notifications/unread-count` | Auth | `{ unreadCount }` |
| `PATCH` | `/api/notifications/read-all` | Auth | Mark all caller notifications read |
| `PATCH` | `/api/notifications/:id/read` | Auth (Owner) | Mark single notification read |
| `DELETE` | `/api/notifications/:id` | Auth (Owner) | Delete single notification |

## Buyer–Seller Messaging (`/api/messages`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/messages/unread-count` | Auth | Total unread messages across caller's threads |
| `GET` | `/api/messages/conversations` | Auth | Caller's buyer/seller threads hydrated with listing & peer info |
| `POST` | `/api/messages/conversations` | Auth | Start or resume thread (`{ listingId, orderId?, initialMessage? }`); blocks self-messaging (`400`) |
| `GET` | `/api/messages/conversations/:id` | Participant / Admin | Thread detail + chronological messages (`403` for non-participants) |
| `POST` | `/api/messages/conversations/:id/messages` | Participant / Admin | Send message (`{ body }`), increments peer unread count & triggers notification/email |
| `PATCH` | `/api/messages/conversations/:id/read` | Participant / Admin | Reset caller's unread counter for thread |
