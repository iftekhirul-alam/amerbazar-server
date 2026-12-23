import type { Request, Response } from "express"

import { HttpError } from "../../lib/http-error.js"
import { sendPaginated, sendSuccess } from "../../lib/response.js"
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from "../../middlewares/validate.middleware.js"
import { userService } from "./user.service.js"
import type {
  ListUsersQueryInput,
  UpdateUserBanInput,
  UpdateUserProfileInput,
  UpdateUserRoleInput,
} from "./user.schema.js"

function requireActor(req: Request) {
  if (!req.user) throw new HttpError(401, "Authentication required")
  return req.user
}

export const userController = {
  async getMe(req: Request, res: Response) {
    const user = requireActor(req)
    sendSuccess(res, await userService.getMe(user.id))
  },

  async updateMe(req: Request, res: Response) {
    const user = requireActor(req)
    const body = getValidatedBody<UpdateUserProfileInput>(res)
    sendSuccess(res, await userService.updateMe(user.id, body))
  },

  async getWishlist(req: Request, res: Response) {
    const user = requireActor(req)
    sendSuccess(res, await userService.getWishlist(user.id))
  },

  async addToWishlist(req: Request, res: Response) {
    const user = requireActor(req)
    const { listingId } = getValidatedBody<{ listingId: string }>(res)
    sendSuccess(res, await userService.addToWishlist(user.id, listingId), 201)
  },

  async removeFromWishlist(req: Request, res: Response) {
    const user = requireActor(req)
    const { listingId } = getValidatedParams<{ listingId: string }>(res)
    sendSuccess(res, await userService.removeFromWishlist(user.id, listingId))
  },

  async getPublicProfile(_req: Request, res: Response) {
    const { id } = getValidatedParams<{ id: string }>(res)
    sendSuccess(res, await userService.getPublicProfile(id))
  },

  async listAdmin(_req: Request, res: Response) {
    const query = getValidatedQuery<ListUsersQueryInput>(res)
    const result = await userService.listAdmin(query)
    sendPaginated(res, result.items, result.meta)
  },

  async updateBan(req: Request, res: Response) {
    const admin = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const body = getValidatedBody<UpdateUserBanInput>(res)
    sendSuccess(res, await userService.updateBan(admin.id, id, body))
  },

  async updateRole(req: Request, res: Response) {
    const admin = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const body = getValidatedBody<UpdateUserRoleInput>(res)
    sendSuccess(res, await userService.updateRole(admin.id, id, body))
  },
}
