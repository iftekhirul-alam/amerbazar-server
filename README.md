# AmerBazar-Server

Independent Express.js + TypeScript backend API for **AmerBazar (আমার বাজার)** — a community buy-and-sell marketplace for pre-owned goods.

> This repository is **not** part of a monorepo. The frontend (`amerbazar`) and backend (`amerbazar-server`) are two independent Git repositories with their own `package.json`, environment configuration and Git history.

## Tech Stack

- **Runtime:** Node.js (>= 20)
- **Framework:** Express.js 5
- **Language:** TypeScript (strict)
- **Security:** Helmet, CORS, JSON body-size limits
- **Validation:** Zod (environment variables; request validation in later phases)
- **Dev tooling:** tsx, ESLint 10 + typescript-eslint
- **Database:** MongoDB Atlas via Mongoose (`src/config/db.ts`, 7 core collections + Zod-validated repositories)
- **Auth & RBAC:** Better Auth (MongoDB adapter, `modelName: "users"`), `jwt()` plugin (`/api/auth/token`, `/api/auth/jwks`), `jose` Bearer verification, optional Google OAuth.
- **Runtime:** Node.js (>= 20), ESM (`"type": "module"`)

## Current Status

Foundation and MongoDB database layer complete: Express server, validated environment config, security middleware, CORS, centralized error handling (including Mongoose validation, cast, and duplicate-key errors), health-check endpoint with DB status, and 7 Mongoose domain modules with indexes, Zod schemas, and repositories.

See [docs/API.md](./docs/API.md) for the complete REST API reference covering `/api/health`, `/api/users`, `/api/categories`, `/api/listings`, `/api/orders`, `/api/payments`, `/api/reviews`, `/api/seller-applications`, and `/api/dashboard`.

## Getting Started

```bash
npm install
cp .env.example .env.local
# adjust values in .env.local if needed
npm run dev
```

The API starts on [http://localhost:8000](http://localhost:8000).

### Environment Variables

Copy `.env.example` to `.env.local` (or `.env`). `.env.local` takes precedence; both files are git-ignored. Never commit real secrets.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `8000` | Port the Express server listens on |
| `CLIENT_ORIGINS` | No | `http://localhost:3000` | Comma-separated frontend origins allowed to call the API with credentials |

| `MONGODB_URI` | Required for DB | — | MongoDB Atlas / local connection string (`mongodb://` or `mongodb+srv://`) |
| `MONGODB_DB` | No | `amerbazar` | Target MongoDB database name |

| `BETTER_AUTH_SECRET` | Required for auth | — | Random secret, min 32 characters |
| `BETTER_AUTH_URL` | No | `http://localhost:8000` | Public base URL of this auth server |
| `JWT_EXPIRES_IN` | No | `15m` | Short-lived JWT expiry duration |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | No | — | Optional Google OAuth credentials |

Future integration variables (ImgBB, Stripe, Gemini) are listed as commented placeholders in `.env.example` and become required in their respective phases.

## MongoDB Collections & Count Reconciliation

The original specification mentioned "8 MongoDB collections" while listing **7 core business collections**. To resolve this cleanly:

1. **7 core business collections (implemented):** `users`, `categories`, `listings`, `orders`, `payments`, `reviews`, `sellerApplications`
2. **8th business collection (planned):** `notifications` — reserved in `PLANNED_COLLECTIONS` for the in-app notifications phase
3. **Auth infrastructure collections (Better Auth):** `session`, `account`, `verification`, `jwks` — managed separately from business domain collections (passwords are hashed inside `account`, never stored on `users`)

See `src/config/constants.ts` for the canonical registry and `scripts/verify-db.ts` (`npm run db:verify`) to sync all indexes and verify CRUD, unique/partial constraints, atomic listing reservations, and rating aggregations.

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start development server with hot reload (`tsx watch`) on port `8000` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled production server (`node dist/server.js`) |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run lint` | Run ESLint over the repository |
| `npm run lint:fix` | Run ESLint and auto-fix fixable issues |
| `npm run db:verify` | Connect to MongoDB, sync indexes, run CRUD/constraint tests, and clean up test docs |
| `npm run api:verify` | Run end-to-end HTTP tests across all 8 REST API modules and clean up test docs |
| `npm run auth:verify` | Test Better Auth registration, password rules, logout, JWT/JWKS, RBAC, pending seller block, ban enforcement, and clean up |

## API

### Health check

```http
GET /api/health
```

```bash
curl http://localhost:8000/api/health
```

Response (`200 OK`):

```json
{
  "data": {
    "status": "ok",
    "service": "amerbazar-server",
    "environment": "development",
    "uptime": 12,
    "timestamp": "2026-12-23T18:00:00.000Z"
  }
}
```

### Response contract

- Success: `{ "data": ... }` (list endpoints will add `meta`)
- Error: `{ "error": { "message": "...", "issues"?: [{ "path": "...", "message": "..." }] } }`

### CORS

Browser requests are allowed only from origins listed in `CLIENT_ORIGINS`, with credentials enabled. The default local frontend origin is `http://localhost:3000`.

## Project Structure

```text
amerbazar-server/
├── src/
│   ├── config/
│   │   └── env.ts                    # Loads .env.local/.env and validates with Zod
│   ├── lib/
│   │   └── http-error.ts             # HttpError helper for controlled API errors
│   ├── middlewares/
│   │   ├── cors.middleware.ts        # CLIENT_ORIGINS allowlist + credentials
│   │   ├── error.middleware.ts       # Central error handler
│   │   └── not-found.middleware.ts   # 404 JSON handler
│   ├── modules/
│   │   └── health/                   # Feature module (controller + routes)
│   ├── routes/
│   │   └── index.ts                  # /api router mounting module routes
│   ├── utils/
│   │   └── async-handler.ts          # Async error forwarding helper
│   ├── app.ts                        # Express app, security middleware, routes
│   └── server.ts                     # HTTP server bootstrap + graceful shutdown
├── .env.example
├── .gitignore
├── eslint.config.mjs
├── package.json
├── tsconfig.json
└── README.md
```

Later phases add folders such as `src/models/`, `src/services/`, `src/validators/`, `src/types/`, `scripts/` and `tests/` under this repository only.

## Development Rules

- Work exclusively inside this repository for backend tasks.
- Validate every input and never trust client-supplied roles, prices or statuses.
- Keep environment variables and secrets out of Git.
- Never create a root monorepo `package.json` or combine frontend code here.
- Run `npm run lint`, `npm run typecheck` and `npm run build` before committing.
- Use meaningful Git commit messages.

## License

Private project — AmerBazar.
