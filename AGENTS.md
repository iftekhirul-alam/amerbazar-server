# AmerBazar Development Rules

## Project Identity

Name: AmerBazar
Bangla: আমার বাজার
Purpose: Community marketplace for pre-owned goods.

## Architecture

AmerBazar consists of TWO independent projects:

1. AmerBazar: Next.js frontend.
2. AmerBazar-Server: Express.js backend.

IMPORTANT:

- This is NOT a monorepo.
- Each project has its own Git repository.
- Each project has its own package.json and dependencies.
- Each project has its own README.md and environment configuration.
- Never create a shared root package.json.
- Never initialize Git at the common parent workspace.
- Never combine frontend and backend source code.

## Frontend Stack

- Next.js App Router
- TypeScript
- Tailwind CSS
- shadcn/ui
- Motion

## Backend Stack

- Express.js
- TypeScript
- MongoDB
- BetterAuth
- JWT-based RBAC

## Brand Colors

Primary: #065F46
Secondary: #D1FAE5
Accent: #D97706
Background: #F9FAFB
Surface: #FFFFFF
Heading: #111827
Body: #4B5563

## Development Rules

1. Follow the supplied project requirements.
2. Use modular, maintainable architecture.
3. Inspect existing files before modifying them.
4. Do not rewrite unrelated working code.
5. Never install unnecessary packages.
6. Secure all environment variables.
7. Validate frontend and backend inputs.
8. Implement proper authentication and authorization.
9. Maintain responsive design.
10. Test every implemented feature.
11. Use meaningful Git commits.
12. Keep documentation updated.

## Repository Rules

- Work only in the repository assigned to the current task.
- Never modify the other repository unless explicitly instructed.
- When integration is required, use documented API contracts.
- Keep frontend and backend Git histories completely independent.

## OpenCode Workflow

1. Inspect existing implementation.
2. Plan the requested task.
3. Implement only the approved task.
4. Run relevant tests and builds.
5. Fix introduced errors.
6. Summarize modified files and results.
7. Do not proceed to unrelated tasks automatically.

---

## AmerBazar-Server — Repository Guidelines

This repository is **AmerBazar-Server** (Express.js + TypeScript + MongoDB). It does not contain frontend code and never uses a root/monorepo `package.json`.

### Commands

```bash
npm run dev        # tsx watch src/server.ts (port 8000)
npm run build      # tsc -> dist/ (also run automatically by the Vercel build)
npm start          # node dist/server.js (standalone server)
npm run typecheck  # tsc --noEmit
npm run lint       # eslint .
npm run lint:fix   # eslint . --fix
```

### Architecture Conventions

- `src/config/` — environment loading/validation and shared constants.
- `src/middlewares/` — Express middleware (CORS, auth/RBAC, validation, errors).
- `src/modules/<feature>/` — feature modules with `*.controller.ts`, `*.routes.ts`, and later `*.model.ts`, `*.schema.ts`, `*.service.ts`.
- `src/routes/` — mounts module routers under `/api`.
- `src/lib/` — shared framework-free helpers (`HttpError`, response helpers).
- `src/utils/` — small utilities (`asyncHandler`, pagination, etc.).
- `src/express-app.ts` — Express app factory (`createApp`: middleware + routes).
- `src/index.ts` — Vercel Function entrypoint (lazy MongoDB/Auth/app initialization, reused across warm invocations).
- `src/server.ts` — standalone HTTP server bootstrap (`npm run dev` / `npm start` on Render, Docker, or local machines).
- Vercel's Express preset selects `src/index.ts` by filename + its direct `"express"` import. Keep that filename and import line intact.
- Use relative imports (not path aliases) so the compiled `dist/` output runs directly under Node.
- All API responses use `{ data }` for success and `{ error: { message, issues? } }` for failures.
- Use `asyncHandler` for async route handlers and throw `HttpError` for expected failures.
- Never expose secrets to responses or logs; `.env` files are ignored except `.env.example`.
- Add new environment variables to `src/config/env.ts` (Zod schema), `.env.example`, and `README.md`.

### Current Foundation

- Express app with Helmet, CORS allowlist from `CLIENT_ORIGINS`, JSON/urlencoded body limits.
- Centralized 404 and error handling.
- `GET /api/health` liveness endpoint.
- Environment validation fails fast with a clear message on misconfiguration.
- Deployments: `src/index.ts` runs on Vercel Functions (Express preset, zero config); `src/server.ts` remains the standalone server for local dev and container hosts.
