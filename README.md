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
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` (`Secure` cookies enabled in `production`; Vercel sets `production` automatically) |
| `PORT` | No | `8000` | Port for the standalone server (`src/server.ts`); ignored by Vercel Functions |
| `CLIENT_ORIGINS` | Yes | `http://localhost:3000` | Comma-separated allowed browser origins (no trailing slash). On Vercel with the frontend proxy, set this to the frontend origin |
| `CLIENT_URL` | No | First `CLIENT_ORIGINS` | Frontend base URL for Stripe redirects and email CTA links |
| `MONGODB_URI` | Yes | — | MongoDB Atlas or local URI (`mongodb://` or `mongodb+srv://`) |
| `MONGODB_DB` | No | `amerbazar` | Target database name |
| `BETTER_AUTH_SECRET` | Yes | — | Random secret (min 32 chars) |
| `BETTER_AUTH_URL` | Yes | `http://localhost:8000` | Auth/JWT base URL. On Vercel with the frontend `/api/*` proxy, set this to the **frontend** origin (`https://<frontend>.vercel.app`) so session cookies stay first-party |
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

## Deployment Instructions (Vercel — Recommended)

`amerbazar-server` is ready to run as a Vercel Function. Vercel auto-detects the Express app and uses `src/index.ts` as the serverless entrypoint: it connects to MongoDB, builds the Better Auth instance, and creates the Express app once per warm function instance, then reuses them for later requests. No `vercel.json` or custom build settings are required (`npm run build` runs `tsc` automatically).

1. Push **`amerbazar-server`** independently to GitHub.
2. In Vercel, choose **Add New → Project** and import this repository as its own project (Root Directory `./`; Framework Preset **Express** is detected automatically).
3. In **Project → Settings → Environment Variables**, add the variables from [`.env.vercel.example`](./.env.vercel.example) (at least for **Production**):
   - `MONGODB_URI`, `MONGODB_DB`
   - `BETTER_AUTH_SECRET` (32+ random characters, freshly generated), `JWT_EXPIRES_IN`
   - `BETTER_AUTH_URL=https://<your-frontend>.vercel.app`
   - `CLIENT_ORIGINS=https://<your-frontend>.vercel.app`
   - `CLIENT_URL=https://<your-frontend>.vercel.app`
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
   - `GEMINI_API_KEY`, `GEMINI_MODEL`
   - optionally `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`
4. In **MongoDB Atlas → Network Access**, allow Vercel's outbound IPs (`0.0.0.0/0` unless your Atlas plan supports Static IPs / Vercel Secure Compute).
5. Deploy, then verify `GET https://<your-backend>.vercel.app/api/health` returns `200 OK` with `"database":"connected"`.
6. In **Stripe Dashboard → Developers → Webhooks**, add endpoint `https://<your-backend>.vercel.app/api/payments/stripe/webhook` with events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`. Put its signing secret in `STRIPE_WEBHOOK_SECRET` and redeploy.
7. In the **`amerbazar` frontend** Vercel project, set `API_PROXY_TARGET=https://<your-backend>.vercel.app` and `NEXT_PUBLIC_API_URL=https://<your-frontend>.vercel.app`, then redeploy the frontend (both values are read during `next build`).

### Why `BETTER_AUTH_URL` points to the frontend

The browser and Server Components reach this API through the frontend's `/api/*` rewrite, so Better Auth session cookies are first-party on the frontend domain. Set `BETTER_AUTH_URL`, `CLIENT_URL`, and `CLIENT_ORIGINS` to the **frontend origin**, not the backend domain. Google OAuth (if enabled) therefore uses `https://<your-frontend>.vercel.app/api/auth/callback/google` as its redirect URI.

Preview deployments get a new frontend origin per deployment; either point Preview-scope variables at a fixed staging frontend or test authentication on Production. If Deployment Protection is enabled on the backend project, make sure the frontend rewrite can reach it (Production deployments are public by default).

### Alternative: standalone Node host (Render, Railway, Docker)

The standalone server still lives in `src/server.ts` → `dist/server.js`. Use `npm ci && npm run build` as the build command, `npm start` as the start command, and `/api/health` as the health check path. Set the same variables as above (`NODE_ENV=production`; Render injects `PORT`).

## Test Credentials (Placeholders — Rotate & Configure Before Production)

No hardcoded passwords exist in the database or codebase. Provision test accounts manually for demos:

| Role | Email | Password | Provisioning |
| --- | --- | --- | --- |
| Admin | `admin@example.com` *(placeholder)* | `<set-secure-password>` | Sign up via `/api/auth/sign-up/email`, then set `role: "admin"` in MongoDB `users` |
| Approved Seller | `seller@example.com` *(placeholder)* | `<set-secure-password>` | Sign up as seller (starts `pending`), then approve via Admin `PATCH /api/seller-applications/:id/review` |
| Buyer | `buyer@example.com` *(placeholder)* | `<set-secure-password>` | Sign up via `/api/auth/sign-up/email` (`role: "user"`) |

## Known Security & Completeness Notes

- **Secret hygiene:** `.env.example` uses placeholders only, and the earlier local commits that accidentally contained real values were squashed before pushing (none were pushed to GitHub). Still, rotate any keys previously shared outside `.env` (`MONGODB_URI`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_SECRET`, `STRIPE_SECRET_KEY`, `GEMINI_API_KEY`) before production launch.
- **Unimplemented optional endpoints:** Server-side ImgBB image upload proxy (`POST /api/uploads`), `GET /api/reviews/me`, and admin `GET /api/reviews` are not implemented yet.
- **Email delivery:** `RESEND_API_KEY` is currently unset locally, so emails record `emailStatus: "skipped"`.
- **Rate limiting:** `/api/assistant/chat` uses an in-memory rate limiter (`20 req/min`) keyed by user ID (or client IP for unauthenticated requests). On Vercel each warm function instance keeps its own counters, so limits are per instance; use a shared Redis store if you need a strict global limit.
- **PDF Unicode:** The dependency-free PDF 1.4 receipt generator renders ASCII WinAnsi (`BDT ` instead of `৳`); Bangla item titles in PDFs require embedding a Bengali TTF font.
- **Deployment verification:** After deploying, confirm `GET https://<your-backend>.vercel.app/api/health` returns `200` with `"database":"connected"`, then smoke-test sign-up/sign-in, listings, checkout, and the assistant through the frontend domain. Vercel Functions connect to MongoDB on cold starts; `src/index.ts` reuses one connection per warm instance.

## Git Commit Summary (Major Milestones)

- `dca4585` — Initial Express repository
- `5492a81` — Express 5 + TypeScript foundation, Helmet, CORS, Zod env, health check
- `33ba94d` — MongoDB/Mongoose layer, core schemas, indexes, repositories
- `20226cc` — REST API modules, RBAC guards, analytics, and `docs/API.md`
- `7d52b32` / `df3facf` — Better Auth MongoDB integration, JWT/JWKS, RBAC middleware
- `07f55f3` — Stripe Checkout, webhooks, refunds, Gemini AI assistant, notifications, PDF receipts, messaging, and catalog seed
