# AmerBazar Server (Backend Starter)

Cleaned Next.js App Router API starter for **`amerbazar-server`**, paired with the **`AmerBazar`** frontend.

This repository keeps the reusable server foundation (Better Auth with MongoDB adapter + EdDSA JWT/JWKS, CORS proxy, Mongoose/MongoClient connection caches, Zod env & base validators, ImgBB upload proxy, lazy Stripe SDK helper, response helpers, and `/api/health`) with old domain routes, models, and scripts removed so new AmerBazar APIs can be built step by step.

## Local Setup

```bash
npm install
cp .env.example .env.local
# Fill MONGODB_URI and BETTER_AUTH_SECRET in .env.local
npm run dev
```

Server runs on [http://localhost:8000](http://localhost:8000).

## Scripts

- `npm run dev` — Start development server on port `8000`
- `npm run build` — Build production output
- `npm run start` — Start production server
- `npm run make-admin -- <email>` — Promote an existing user to `admin`
- `npm run lint` / `npm run typecheck` — Lint and TypeScript checks
