import { adminAc, defaultAc, userAc } from "better-auth/plugins/admin/access"

/**
 * Application roles.
 *
 * Better Auth stores the active role(s) as a comma-separated string on the
 * user document.
 *
 * Access control here only covers Better Auth's *own* admin endpoints
 * (user/session management) — application rules belong to `auth-guard.ts` and
 * the route handlers.
 *
 * - admin  → full admin endpoints
 * - seller → no admin endpoints; app grants listing ownership
 * - user   → no admin endpoints
 */
export const roles = {
  user: userAc,
  seller: defaultAc.newRole({ user: [], session: [] }),
  admin: adminAc,
}

export type AppRole = keyof typeof roles
