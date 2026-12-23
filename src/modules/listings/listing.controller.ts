import type { Request, Response } from "express"

import { HttpError } from "../../lib/http-error.js"
import { sendPaginated, sendSuccess } from "../../lib/response.js"
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from "../../middlewares/validate.middleware.js"
import type {
  CreateListingInput,
  FeatureListingInput,
  ListingQueryInput,
  ModerateListingInput,
  UpdateListingInput,
} from "./listing.schema.js"
import { listingService } from "./listing.service.js"

function requireActor(req: Request) {
  if (!req.user) throw new HttpError(401, "Authentication required")
  return req.user
}

export const listingController = {
  async listPublic(_req: Request, res: Response) {
    const query = getValidatedQuery<ListingQueryInput>(res)
    const result = await listingService.listPublic(query)
    sendPaginated(res, result.items, result.meta)
  },

  async listMine(req: Request, res: Response) {
    const actor = requireActor(req)
    const query = getValidatedQuery<ListingQueryInput>(res)
    const result = await listingService.listMine(actor.id, query)
    sendPaginated(res, result.items, result.meta)
  },

  async listAdmin(_req: Request, res: Response) {
    const query = getValidatedQuery<ListingQueryInput>(res)
    const result = await listingService.listAdmin(query)
    sendPaginated(res, result.items, result.meta)
  },

  async getBySlug(req: Request, res: Response) {
    const { slug } = getValidatedParams<{ slug: string }>(res)
    sendSuccess(res, await listingService.getBySlug(slug, req.user))
  },

  async create(req: Request, res: Response) {
    const actor = requireActor(req)
    const body = getValidatedBody<CreateListingInput>(res)
    sendSuccess(res, await listingService.create(actor, body), 201)
  },

  async update(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const body = getValidatedBody<UpdateListingInput>(res)
    sendSuccess(res, await listingService.update(actor, id, body))
  },

  async remove(req: Request, res: Response) {
    const actor = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    sendSuccess(res, await listingService.remove(actor, id))
  },

  async moderate(req: Request, res: Response) {
    const admin = requireActor(req)
    const { id } = getValidatedParams<{ id: string }>(res)
    const body = getValidatedBody<ModerateListingInput>(res)
    sendSuccess(res, await listingService.moderate(admin.id, id, body))
  },

  async setFeatured(_req: Request, res: Response) {
    const { id } = getValidatedParams<{ id: string }>(res)
    const body = getValidatedBody<FeatureListingInput>(res)
    sendSuccess(res, await listingService.setFeatured(id, body))
  },
}
