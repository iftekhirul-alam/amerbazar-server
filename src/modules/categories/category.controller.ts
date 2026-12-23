import type { Request, Response } from "express"

import { sendSuccess } from "../../lib/response.js"
import {
  getValidatedBody,
  getValidatedParams,
} from "../../middlewares/validate.middleware.js"
import { categoryService } from "./category.service.js"
import type {
  CreateCategoryInput,
  UpdateCategoryInput,
} from "./category.schema.js"

export const categoryController = {
  async list(req: Request, res: Response) {
    const includeInactive =
      req.user?.role === "admin" && req.query.includeInactive === "true"
    sendSuccess(res, await categoryService.list({ includeInactive }))
  },

  async getBySlug(req: Request, res: Response) {
    const { slug } = getValidatedParams<{ slug: string }>(res)
    const includeInactive = req.user?.role === "admin"
    sendSuccess(
      res,
      await categoryService.getBySlug(slug, { includeInactive })
    )
  },

  async create(_req: Request, res: Response) {
    const body = getValidatedBody<CreateCategoryInput>(res)
    sendSuccess(res, await categoryService.create(body), 201)
  },

  async update(_req: Request, res: Response) {
    const { id } = getValidatedParams<{ id: string }>(res)
    const body = getValidatedBody<UpdateCategoryInput>(res)
    sendSuccess(res, await categoryService.update(id, body))
  },

  async remove(_req: Request, res: Response) {
    const { id } = getValidatedParams<{ id: string }>(res)
    sendSuccess(res, await categoryService.remove(id))
  },
}
