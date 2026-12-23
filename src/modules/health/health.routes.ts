import { Router } from "express"

import { getHealth } from "./health.controller.js"
import { asyncHandler } from "../../utils/async-handler.js"

export const healthRoutes = Router()

healthRoutes.get("/", asyncHandler(getHealth))
