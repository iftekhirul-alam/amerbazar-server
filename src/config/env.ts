import path from "node:path"

import dotenv from "dotenv"
import { z } from "zod"

// Load `.env.local` first (higher priority), then `.env` as a fallback.
// dotenv never overrides variables that are already defined.
const rootDir = process.cwd()
dotenv.config({ path: path.resolve(rootDir, ".env.local"), quiet: true })
dotenv.config({ path: path.resolve(rootDir, ".env"), quiet: true })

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
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.map(String).join(".") || "env"}: ${issue.message}`)
    .join("\n")

  throw new Error(
    `Invalid environment variables:\n${details}\n\nCopy .env.example to .env.local and fill in the missing values.`
  )
}

export const env = {
  nodeEnv: parsed.data.NODE_ENV,
  port: parsed.data.PORT,
  clientOrigins: parsed.data.CLIENT_ORIGINS,
  isProduction: parsed.data.NODE_ENV === "production",
  isTest: parsed.data.NODE_ENV === "test",
} as const
