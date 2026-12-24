# AmerBazar-Server

Independent Express.js + TypeScript backend API for **AmerBazar (আমার বাজার)** — a community buy-and-sell marketplace for pre-owned goods.

> **Not a monorepo.** `amerbazar` (frontend) and `amerbazar-server` (backend) maintain completely separate Git histories, `package.json` manifests, environment configurations, and deployments.

## Tech Stack

- **Runtime:** Node.js (>= 20), ESM (`"type": "module"`)
- **Framework:** Express.js 5
- **Language:** TypeScript (strict)
- **Database:** MongoDB Atlas via Mongoose (`10` collections: `users`, `categories`, `listings`, `orders`, `payments`, `reviews`, `sellerApplications`, `notifications`, `conversations`, `messages`)
- **Auth & RBAC:** Better Auth (MongoDB adapter, `modelName: "users"`), `jwt()` plugin (`/api/auth/token`, `/api/auth/jwks`), `jose` Bearer verification, optional Google OAuth
- **Payments:** Stripe Checkout Sessions, raw-body HMAC-SHA256 webhooks, Refunds API, binary PDF 1.4 receipt generation
- **AI Assistant:** Google Gemini REST API (`gemini-flash-latest`) grounded strictly in approved (`status: "active"`) listings
- **Email & Notifications:** In-app MongoDB notifications + transactional HTML email via Resend REST API
- **Security:** Helmet, credentialed `CLIENT_ORIGINS` CORS allowlist, Zod request/env validation, 1MB body limit, rate-limited AI endpoint, fail-closed auth & RBAC middleware

See [docs/API.md](./docs/API.md) for the complete REST API reference.

## Local Setup

```bash
npm install
cp .env.example .env.local
# Fill in MongoDB, Better Auth, Stripe, Gemini, and optional Resend keys in .env.local
npm run dev
```

The API listens on [http://localhost:8000](http://localhost:8000). Health probe: `GET /api/health`.

## Environment Variables

Copy `.env.example` to `.env.local` (preferred) or `.env`. Both files are git-ignored. **Never commit real secrets.**

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` (`Secure` cookies enabled in `production`) |
| `PORT` | No | `8000` | HTTP port (platforms like Render inject this automatically) |
| `CLIENT_ORIGINS` | Yes | `http://localhost:3000` | Comma-separated allowed browser origins (no trailing slash) |
| `CLIENT_URL` | No | First `CLIENT_ORIGINS` | Frontend base URL for Stripe redirects and email CTA links |
| `MONGODB_URI` | Yes | — | MongoDB Atlas or local URI (`mongodb://` or `mongodb+srv://`) |
| `MONGODB_DB` | No | `amerbazar` | Target database name |
| `BETTER_AUTH_SECRET` | Yes | — | Random secret (min 32 chars) |
| `BETTER_AUTH_URL` | Yes | `http://localhost:8000` | Auth server base URL (matches frontend origin when proxied via Next.js rewrites) |
| `JWT_EXPIRES_IN` | No | `15m` | Short-lived JWT TTL |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | No | — | Optional Google OAuth credentials |
| `STRIPE_SECRET_KEY` | Required for Stripe | — | Stripe secret key (`sk_test_...` / `sk_live_...`, backend only) |
| `STRIPE_WEBHOOK_SECRET` | Required for webhooks | — | Stripe webhook signing secret (`whsec_...`) for `POST /api/payments/stripe/webhook` |
| `GEMINI_API_KEY` | Required for AI assistant | — | Google Gemini API key (`x-goog-api-key` header, backend only) |
| `GEMINI_MODEL` | No | `gemini-flash-latest` | Gemini model ID |
| `RESEND_API_KEY` | Optional | — | Resend API key for transactional emails (gracefully skipped when absent) |
| `EMAIL_FROM` | No | `AmerBazar <onboarding@resend.dev>` | Verified sender address |

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start dev server with hot reload (`tsx watch`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled production server (`node dist/server.js`) |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run lint` | Run ESLint |
| `npm run lint:fix` | Run ESLint with auto-fix |
| `npm run db:verify` | Sync indexes across all collections & verify CRUD/constraints |
| `npm run auth:verify` | Test Better Auth registration, password rules, logout, JWT/JWKS, RBAC, and bans |
| `npm run api:verify` | End-to-end HTTP tests across core REST modules |
| `npm run stripe:verify` | Test Stripe Checkout (including live test-mode call), session verification, HMAC webhooks, idempotency, refunds, and history |
| `npm run assistant:verify` | Test AI intent parsing, validation, approved-only grounding, and anti-fabrication filter |
| `npm run features:verify` | Test email dispatch, notifications, PDF receipt generation & RBAC, featured toggle, and buyer–seller messaging |

## Deployment Instructions (Render — Recommended)

Because `amerbazar-server` runs a standalone Express server (`dist/server.js`), **Render** (or Railway / Fly.io) is the recommended host. *(Note: Deploying directly to Vercel Functions requires adding a serverless entry wrapper and `vercel.json`, which is not included.)*

1. Push **`amerbazar-server`** independently to GitHub.
2. Create a new **Web Service** on **Render**:
   - **Runtime:** Node (`>= 20`)
   - **Build Command:** `npm ci && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. Set all environment variables from `.env.vercel.example` in **Render → Environment**:
   - `NODE_ENV=production`
   - `CLIENT_ORIGINS=https://<your-frontend-domain>.vercel.app`
   - `CLIENT_URL=https://<your-frontend-domain>.vercel.app`
   - `BETTER_AUTH_URL=https://<your-frontend-domain>.vercel.app` *(when frontend proxies `/api/*` via `API_PROXY_TARGET` so cookies stay first-party)*
   - Rotate and set fresh `MONGODB_URI`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GEMINI_API_KEY`, and `RESEND_API_KEY`.
4. In **MongoDB Atlas → Network Access**, allow Render's outbound IPs (or `0.0.0.0/0` temporarily for initial verification).
5. In **Stripe Dashboard → Developers → Webhooks**, add endpoint:
   `https://<your-render-service>.onrender.com/api/payments/stripe/webhook`
   Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`.
   Paste the signing secret into `STRIPE_WEBHOOK_SECRET` and redeploy.
6. Verify `GET https://<your-render-service>.onrender.com/api/health` returns `200 OK` with database `"connected"`.

## Test Credentials (Placeholders — Rotate & Configure Before Production)

No hardcoded passwords exist in the database or codebase. Provision test accounts manually for demos:

| Role | Email | Password | Provisioning |
| --- | --- | --- | --- |
| Admin | `admin@example.com` *(placeholder)* | `<set-secure-password>` | Sign up via `/api/auth/sign-up/email`, then set `role: "admin"` in MongoDB `users` |
| Approved Seller | `seller@example.com` *(placeholder)* | `<set-secure-password>` | Sign up as seller (starts `pending`), then approve via Admin `PATCH /api/seller-applications/:id/review` |
| Buyer | `buyer@example.com` *(placeholder)* | `<set-secure-password>` | Sign up via `/api/auth/sign-up/email` (`role: "user"`) |

## Known Security & Completeness Notes

- **Secret rotation required:** Previous commits in this repository included real values in `.env.example` (`MONGODB_URI`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_SECRET`, `STRIPE_SECRET_KEY`, `GEMINI_API_KEY`). `.env.example` has now been scrubbed to placeholders, **but every exposed key must be rotated** in Atlas / Google / Stripe / AI Studio before production launch.
- **Unimplemented optional endpoints:** Server-side ImgBB image upload proxy (`POST /api/uploads`), `GET /api/reviews/me`, and admin `GET /api/reviews` are not implemented yet.
- **Email delivery:** `RESEND_API_KEY` is currently unset locally, so emails record `emailStatus: "skipped"`.
- **Rate limiting:** `/api/assistant/chat` uses an in-memory rate limiter (`20 req/min`); multi-instance production deployments should use a shared Redis store.
- **PDF Unicode:** The dependency-free PDF 1.4 receipt generator renders ASCII WinAnsi (`BDT ` instead of `৳`); Bangla item titles in PDFs require embedding a Bengali TTF font.
- **Live deployment check:** `https://amerbazar-server.vercel.app/api/health` returned `404` during the latest audit — production connectivity must be verified once deployed.

## Git Commit Summary (Major Milestones)

- `dca4585` — Initial Express repository
- `5492a81` — Express 5 + TypeScript foundation, Helmet, CORS, Zod env, health check
- `33ba94d` — MongoDB/Mongoose layer, core schemas, indexes, repositories
- `20226cc` — REST API modules, RBAC guards, analytics, and `docs/API.md`
- `7d52b32` / `df3facf` — Better Auth MongoDB integration, JWT/JWKS, RBAC middleware
- `5bb20ba` — Stripe Checkout, raw-body HMAC webhooks, refunds, and payment history
- `a0884af` — Google Gemini AI shopping assistant grounded in approved listings
- `8210a8c` — Email/in-app notifications, binary PDF receipts, and buyer–seller messaging
