# AmerBazar-Server

Independent Express.js + TypeScript backend API for **AmerBazar (আমার বাজার)** — a community buy-and-sell marketplace for pre-owned goods in Bangladesh.

The server powers the **[AmerBazar website](https://amerbazar.vercel.app)** with authentication and role-based access control, marketplace listings, orders, Stripe payments and refunds, reviews, buyer–seller messaging, notifications, PDF receipts, admin analytics, and the Gemini-powered AI shopping assistant.

### Live Backend

| Service | URL |
| --- | --- |
| **Backend API (this repo)** | **https://amerbazar-server.vercel.app** |
| Health probe | **https://amerbazar-server.vercel.app/api/health** |
| **Frontend website** | **https://amerbazar.vercel.app** |
| Frontend repository | [`iftekhirul-alam/amerbazar`](https://github.com/iftekhirul-alam/amerbazar) |
| Full REST API reference | [`docs/API.md`](./docs/API.md) |

> **Not a monorepo.** `amerbazar` (frontend) and `amerbazar-server` (backend) maintain completely separate Git histories, `package.json` manifests, environment configurations, and deployments.

---

## What the Server Handles

- **Authentication & sessions** — Better Auth with the MongoDB adapter, email/password sign-up and sign-in, Google OAuth (optional), HTTP-only session cookies, short-lived signed JWTs (`/api/auth/token`, JWKS at `/api/auth/jwks`), and immediate re-checks of `role`, `sellerStatus`, and `isBanned` from MongoDB on every protected request.
- **Marketplace catalog** — categories, listings with search/filter/sort/pagination, seller-owned listings, admin moderation, featured toggle, and public seller profiles.
- **Orders** — atomic order placement with listing reservation, shipping address, buyer/seller/admin order views, shipping, delivery confirmation, and unpaid cancellation.
- **Payments** — Stripe Checkout Sessions created server-side from server-derived order amounts, signed Stripe webhooks with idempotent handling, server-side session verification, Stripe refunds, payment history, and binary PDF 1.4 receipts.
- **Reviews** — buyers of delivered orders review sellers and listings; seller/listing rating aggregates update automatically.
- **Seller applications** — apply to sell, admin review/approval, automatic promotion to approved seller.
- **Messaging & notifications** — buyer–seller conversations tied to listings/orders, unread counters, in-app notifications with unread counts, and transactional HTML email via Resend when configured.
- **AI Shopping Assistant** — Gemini-powered chat grounded strictly in approved (`status: "active"`) listings, with budget/location/condition parsing and server-side filtering out of unapproved or fabricated products.
- **Dashboard analytics** — buyer, seller, and admin summaries (counts, revenue, GMV, monthly series, recent activity).

---

## Tech Stack

- **Runtime:** Node.js 24 (`"engines": { "node": "24.x" }`), ESM (`"type": "module"`)
- **Framework:** Express.js 5
- **Language:** TypeScript (strict)
- **Database:** MongoDB Atlas via Mongoose (`10` collections: `users`, `categories`, `listings`, `orders`, `payments`, `reviews`, `sellerApplications`, `notifications`, `conversations`, `messages`)
- **Auth & RBAC:** Better Auth (MongoDB adapter, `modelName: "users"`), `jwt()` plugin, `jose` Bearer verification, optional Google OAuth
- **Payments:** Stripe Checkout Sessions, raw-body HMAC-SHA256 webhooks, Refunds API, binary PDF 1.4 receipt generation
- **AI Assistant:** Google Gemini REST API (`gemini-flash-latest`)
- **Email & Notifications:** In-app MongoDB notifications + transactional HTML email via Resend REST API
- **Security:** Helmet, credentialed `CLIENT_ORIGINS` CORS allowlist, Zod request/env validation, 1MB body limit, rate-limited AI endpoint, fail-closed auth & RBAC middleware

---

## How the Backend Is Deployed (Vercel Functions + Standalone)

- **`src/index.ts`** — Vercel Function entrypoint. Vercel's Express preset detects this file by name and imports the Express handler. On the first request of a warm instance it connects to MongoDB, builds the Better Auth instance, and creates the Express app; later requests reuse that runtime. Failed cold starts reset the promise and retry on the next request.
- **`src/express-app.ts`** — Express app factory (`createApp`): Helmet security headers, CORS, JSON/URL-encoded body parsing with raw-body capture for Stripe webhooks, Better Auth mount at `/api/auth/*`, API routes, 404 and centralized error handling.
- **`src/server.ts`** — standalone long-running HTTP server for local development (`npm run dev`) and container hosts such as Render, Railway, or Docker (`npm start`), including graceful shutdown and MongoDB disconnect.
- **`src/config/`** — environment loading/validation (`env.ts`), MongoDB connection (`db.ts`), Better Auth/JWT setup (`auth.ts`), and shared constants.
- **`src/modules/<feature>/`** — feature modules (`*.routes.ts`, `*.controller.ts`, `*.service.ts`, `*.model.ts`, `*.repository.ts`, `*.schema.ts`).
- **`src/middlewares/`** — CORS, Better Auth/JWT authentication, RBAC guards, validation, 404, and error handling.
- **`src/lib/`** and **`src/utils/`** — response envelopes, `HttpError`, validation helpers, `asyncHandler`, pagination, and PDF receipt generation.

### Response Format

- **Success:** `{ "data": ... }` (paginated responses add `"meta": { "page", "limit", "total", "pages" }`)
- **Errors:** `{ "error": { "message": "...", "issues"?: [...] } }`

---

## API Modules at a Glance

Full request/response documentation for every endpoint lives in **[`docs/API.md`](./docs/API.md)**.

| Module | Base path | Highlights |
| --- | --- | --- |
| Health | `/api/health` | Liveness probe with MongoDB connection status |
| Auth | `/api/auth/*` | Better Auth sign-up/sign-in/out, session, Google OAuth, JWT token, JWKS |
| Users | `/api/users` | Profile, wishlist, public profiles, admin user/ban/role management |
| Categories | `/api/categories` | Public category list/detail; admin create/update/delete |
| Listings | `/api/listings` | Public search/filter/sort, seller listings, admin moderation, featured toggle |
| Orders | `/api/orders` | Place order, buyer/seller/admin lists, detail, ship/deliver/cancel |
| Payments | `/api/payments` | Stripe Checkout creation/verification, webhook, history, refunds, PDF receipts |
| Reviews | `/api/reviews` | Seller/listing reviews, submit for delivered orders, delete with aggregate recalculation |
| Seller Applications | `/api/seller-applications` | Apply to sell, own history, admin approve/reject |
| Dashboard | `/api/dashboard` | Buyer, seller, and admin analytics summaries |
| AI Assistant | `/api/assistant/chat` | Public rate-limited Gemini shopping assistant grounded in approved listings |
| Notifications | `/api/notifications` | List, unread count, mark read, delete |
| Messages | `/api/messages` | Conversations, thread detail, send message, mark read, unread count |

Protected endpoints accept either a Better Auth session cookie or `Authorization: Bearer <jwt>`.

---

## Local Setup

```bash
npm install
cp .env.example .env.local
# Fill in MongoDB, Better Auth, Stripe, Gemini, and optional Resend keys in .env.local
npm run dev
```

The API listens on [http://localhost:8000](http://localhost:8000). Health probe: `GET http://localhost:8000/api/health`.

---

## Environment Variables

Copy `.env.example` to `.env.local` (preferred) or `.env`. Both files are git-ignored. **Never commit real secrets.**

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` (`Secure` cookies enabled in `production`; Vercel sets `production` automatically) |
| `PORT` | No | `8000` | Port for the standalone server (`src/server.ts`); ignored by Vercel Functions |
| `CLIENT_ORIGINS` | Yes | `http://localhost:3000` | Comma-separated allowed browser origins (no trailing slash). On Vercel with the frontend proxy, set this to the frontend origin (`https://amerbazar.vercel.app`) |
| `CLIENT_URL` | No | First `CLIENT_ORIGINS` | Frontend base URL for Stripe redirects and email CTA links |
| `MONGODB_URI` | Yes | — | MongoDB Atlas or local URI (`mongodb://` or `mongodb+srv://`) |
| `MONGODB_DB` | No | `amerbazar` | Target database name |
| `BETTER_AUTH_SECRET` | Yes | — | Random secret (min 32 chars) |
| `BETTER_AUTH_URL` | Yes | `http://localhost:8000` | Auth/JWT base URL. On Vercel with the frontend `/api/*` proxy, set this to the **frontend** origin (`https://amerbazar.vercel.app`) so session cookies stay first-party |
| `JWT_EXPIRES_IN` | No | `15m` | Short-lived JWT TTL |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | No | — | Optional Google OAuth credentials. Authorized redirect URI must be `https://amerbazar.vercel.app/api/auth/callback/google` |
| `STRIPE_SECRET_KEY` | Required for Stripe | — | Stripe secret key (`sk_test_...` / `sk_live_...`, backend only) |
| `STRIPE_WEBHOOK_SECRET` | Required for webhooks | — | Stripe webhook signing secret (`whsec_...`) for `POST /api/payments/stripe/webhook` |
| `GEMINI_API_KEY` | Required for AI assistant | — | Google Gemini API key (`x-goog-api-key` header, backend only) |
| `GEMINI_MODEL` | No | `gemini-flash-latest` | Gemini model ID |
| `RESEND_API_KEY` | Optional | — | Resend API key for transactional emails (gracefully skipped when absent) |
| `EMAIL_FROM` | No | `AmerBazar <onboarding@resend.dev>` | Verified sender address |
| `IMGBB_API_KEY` | Optional (not yet used) | — | Reserved for the future server-side image upload proxy |

The current production environment values are documented in [`.env.vercel.example`](./.env.vercel.example).

---

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start dev server with hot reload (`tsx watch src/server.ts`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled production server (`node dist/server.js`) |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run lint` | Run ESLint |
| `npm run lint:fix` | Run ESLint with auto-fix |
| `npm run db:verify` | Sync indexes across all collections & verify CRUD/constraints |
| `npm run auth:verify` | Test Better Auth registration, password rules, logout, JWT/JWKS, RBAC, and bans |
| `npm run api:verify` | End-to-end HTTP tests across core REST modules |
| `npm run stripe:verify` | Test Stripe Checkout, session verification, HMAC webhooks, idempotency, refunds, and history |
| `npm run assistant:verify` | Test AI intent parsing, validation, approved-only grounding, and anti-fabrication filter |
| `npm run features:verify` | Test email dispatch, notifications, PDF receipt generation & RBAC, featured toggle, and buyer–seller messaging |
| `npm run seed:catalog` | Seed/refresh the catalog data |

---

## Deployment Instructions (Vercel)

`amerbazar-server` runs as a Vercel Function in project `iftekhirul/amerbazar-server`, auto-deploying from `main` and aliased to **https://amerbazar-server.vercel.app**. Vercel auto-detects the Express app and uses `src/index.ts` as the serverless entrypoint; no `vercel.json` or custom build settings are required (`npm run build` runs `tsc` automatically).

1. Push **`amerbazar-server`** independently to GitHub.
2. In Vercel, choose **Add New → Project** and import this repository as its own project (Root Directory `./`; Framework Preset **Express** is detected automatically).
3. In **Project → Settings → Environment Variables**, add the variables from [`.env.vercel.example`](./.env.vercel.example) (at least for **Production**):
   - `MONGODB_URI`, `MONGODB_DB`
   - `BETTER_AUTH_SECRET` (32+ random characters, freshly generated), `JWT_EXPIRES_IN`
   - `BETTER_AUTH_URL=https://amerbazar.vercel.app`
   - `CLIENT_ORIGINS=https://amerbazar.vercel.app`
   - `CLIENT_URL=https://amerbazar.vercel.app`
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
   - `GEMINI_API_KEY`, `GEMINI_MODEL`
   - optionally `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`
4. In **MongoDB Atlas → Network Access**, allow Vercel's outbound IPs (`0.0.0.0/0` unless your Atlas plan supports Static IPs / Vercel Secure Compute).
5. Deploy, then verify `GET https://amerbazar-server.vercel.app/api/health` returns `200 OK` with `"database":"connected"`.
6. In **Stripe Dashboard → Developers → Webhooks**, add endpoint `https://amerbazar-server.vercel.app/api/payments/stripe/webhook` with events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`. Put its signing secret in `STRIPE_WEBHOOK_SECRET` and redeploy.
7. In the **`amerbazar` frontend** Vercel project, set `API_PROXY_TARGET=https://amerbazar-server.vercel.app` and `NEXT_PUBLIC_API_URL=https://amerbazar.vercel.app`, then redeploy the frontend (both values are read during `next build`).
8. For **Google sign-in**, add `https://amerbazar.vercel.app/api/auth/callback/google` to the **Authorized redirect URIs** of the Google Cloud OAuth 2.0 Web client matching `GOOGLE_CLIENT_ID` (and `https://amerbazar.vercel.app` to Authorized JavaScript origins if prompted).
9. For **live payments**, replace the test-mode `STRIPE_SECRET_KEY` with the live `sk_live_...` secret, create a live-mode Stripe webhook for the endpoint above, and update `STRIPE_WEBHOOK_SECRET`.

### Why `BETTER_AUTH_URL` points to the frontend

The browser and Server Components reach this API through the frontend's `/api/*` rewrite, so Better Auth session cookies are first-party on the frontend domain. Set `BETTER_AUTH_URL`, `CLIENT_URL`, and `CLIENT_ORIGINS` to the **frontend origin**, not the backend domain. Google OAuth (if enabled) therefore uses `https://amerbazar.vercel.app/api/auth/callback/google` as its redirect URI.

Preview deployments get a new frontend origin per deployment; either point Preview-scope variables at a fixed staging frontend or test authentication on Production. If Deployment Protection is enabled on the backend project, make sure the frontend rewrite can reach it (Production deployments are public by default).

### Alternative: standalone Node host (Render, Railway, Docker)

The standalone server still lives in `src/server.ts` → `dist/server.js`. Use `npm ci && npm run build` as the build command, `npm start` as the start command, and `/api/health` as the health check path. Set the same variables as above (`NODE_ENV=production`; Render injects `PORT`).

---

## Test Credentials (Placeholders — Rotate & Configure Before Production)

No hardcoded passwords exist in the database or codebase. Provision test accounts manually for demos:

| Role | Email | Password | Provisioning |
| --- | --- | --- | --- |
| Admin | `admin@example.com` *(placeholder)* | `<set-secure-password>` | Sign up via `/api/auth/sign-up/email`, then set `role: "admin"` in MongoDB `users` |
| Approved Seller | `seller@example.com` *(placeholder)* | `<set-secure-password>` | Sign up as seller (starts `pending`), then approve via Admin `PATCH /api/seller-applications/:id/review` |
| Buyer | `buyer@example.com` *(placeholder)* | `<set-secure-password>` | Sign up via `/api/auth/sign-up/email` (`role: "user"`) |

---

## Known Security & Completeness Notes

- **Secret hygiene:** `.env.example` uses placeholders only. Never commit `.env`, `.env.local`, or real credentials to either repository.
- **Unimplemented optional endpoints:** server-side ImgBB image upload proxy (`POST /api/uploads`), `GET /api/reviews/me`, and admin `GET /api/reviews` are not implemented yet.
- **Email delivery:** email sending is skipped when `RESEND_API_KEY` is unset (`emailStatus: "skipped"`).
- **Rate limiting:** `/api/assistant/chat` uses an in-memory rate limiter (`20 req/min`) keyed by user ID (or client IP for unauthenticated requests). On Vercel each warm function instance keeps its own counters, so limits are per instance; use a shared Redis store if you need a strict global limit.
- **PDF Unicode:** the dependency-free PDF 1.4 receipt generator renders ASCII WinAnsi (`BDT ` instead of `৳`); Bangla item titles in PDFs require embedding a Bengali TTF font.
- **Payment mode:** the currently configured `STRIPE_SECRET_KEY` is test mode. Live payments require live keys and a live-mode webhook secret.
- **Deployment verification:** after deploying, confirm `GET https://amerbazar-server.vercel.app/api/health` returns `200` with `"database":"connected"`, then smoke-test sign-up/sign-in, listings, checkout, and the assistant through the frontend domain.

---

## Git Milestones

- `dca4585` — Initial Express repository
- `5492a81` — Express 5 + TypeScript foundation, Helmet, CORS, Zod env, health check
- `33ba94d` — MongoDB/Mongoose layer, core schemas, indexes, repositories
- `20226cc` — REST API modules, RBAC guards, analytics, and `docs/API.md`
- `7d52b32` / `df3facf` — Better Auth MongoDB integration, JWT/JWKS, RBAC middleware
- `07f55f3` — Stripe Checkout, webhooks, refunds, Gemini AI assistant, notifications, PDF receipts, messaging, and catalog seed
- `df4e781` — README commit summary and secret-hygiene documentation
- `d54aa50` — Prepare Express backend for Vercel Functions deployment (`src/index.ts`, `src/express-app.ts`)
- `ac781d3` — Fix Helmet import for Vercel TypeScript compilation
