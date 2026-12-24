import type { Request, Response } from "express"

import { sendSuccess } from "../../lib/response.js"
import { getValidatedBody } from "../../middlewares/validate.middleware.js"
import type { AssistantChatBodyInput } from "./assistant.schema.js"
import { assistantService } from "./assistant.service.js"

export const assistantController = {
  async chat(_req: Request, res: Response) {
    const body = getValidatedBody<AssistantChatBodyInput>(res)
    sendSuccess(res, await assistantService.chat(body))
  },
}
