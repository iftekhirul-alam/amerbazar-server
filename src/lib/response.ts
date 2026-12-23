import type { Response } from "express"

export type PaginationMeta = {
  page: number
  limit: number
  total: number
  pages: number
}

export function sendSuccess<T>(res: Response, data: T, status = 200) {
  return res.status(status).json({ data })
}

export function sendPaginated<T>(
  res: Response,
  items: T[],
  meta: PaginationMeta,
  status = 200
) {
  return res.status(status).json({ data: items, meta })
}
