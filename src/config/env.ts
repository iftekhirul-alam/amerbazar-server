import path from "node:path"

import dotenv from "dotenv"
import { z } from "zod"

// Load `.env.local` first (higher priority), then `.env` as a fallback.
// dotenv never overrides variables that are already defined.
const rootDir = process.cwd()
dotenv.config({ path: path.resolve(rootDir, ".env.local"), quiet: true })
dotenv.config({ path: path.resolve(rootDir, ".env"), quiet: true })

const mongoUriSchema = z
  .string()
  .trim()
  .refine(
    (value) =>
      value.startsWith("mongodb://") || value.startsWith("mongodb+srv://"),
    "MONGODB_URI must start with mongodb:// or mongodb+srv://"
  )

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce
    .number({ error: "PORT must be a number" })
    .int("PORT must be an integer")
    .min(1, "PORT must be between 1 and 65535")
    .max(65535, "PORT must be between 1 and 65535")
    .default(8000),
  CLIENT_ORIGINS: z
    .string()
    .trim()
    .default("http://localhost:3000")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter(Boolean)
    )
    .pipe(
      z
        .array(z.url("Each CLIENT_ORIGINS entry must be a valid URL"))
        .min(1, "At least one frontend origin is required in CLIENT_ORIGINS")
    ),
  MONGODB_URI: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    mongoUriSchema.optional()
  ),
  MONGODB_DB: z.string().trim().min(1).default("amerbazar"),
  BETTER_AUTH_SECRET: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .string()
      .min(32, "BETTER_AUTH_SECRET must be at least 32 characters")
      .optional()
  ),
  BETTER_AUTH_URL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.url("BETTER_AUTH_URL must be a valid URL").optional()
  ),
  GOOGLE_CLIENT_ID: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().min(1).optional()
  ),
  GOOGLE_CLIENT_SECRET: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().min(1).optional()
  ),
  JWT_EXPIRES_IN: z.string().trim().min(2).default("15m"),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  const details = parsed.error.issues
    .map(
      (issue) =>
        `  - ${issue.path.map(String).join(".") || "env"}: ${issue.message}`
    )
    .join("\n")

  throw new Error(
    `Invalid environment variables:\n${details}\n\nCopy .env.example to .env.local and fill in the missing values.`
  )
}

export const env = {
  nodeEnv: parsed.data.NODE_ENV,
  port: parsed.data.PORT,
  clientOrigins: parsed.data.CLIENT_ORIGINS,
  mongodbUri: parsed.data.MONGODB_URI,
  mongodbDb: parsed.data.MONGODB_DB,
  betterAuthSecret: parsed.data.BETTER_AUTH_SECRET,
  betterAuthUrl:
    parsed.data.BETTER_AUTH_URL ?? `http://localhost:${parsed.data.PORT}`,
  googleClientId: parsed.data.GOOGLE_CLIENT_ID,
  googleClientSecret: parsed.data.GOOGLE_CLIENT_SECRET,
  jwtExpiresIn: parsed.data.JWT_EXPIRES_IN,
  isProduction: parsed.data.NODE_ENV === "production",
  isTest: parsed.data.NODE_ENV === "test",
} as const
