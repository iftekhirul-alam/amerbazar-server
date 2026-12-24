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

const optionalString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional()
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
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  JWT_EXPIRES_IN: z.string().trim().min(2).default("15m"),

  // Stripe payment gateway (backend secrets only)
  STRIPE_SECRET_KEY: optionalString,
  STRIPE_WEBHOOK_SECRET: optionalString,
  CLIENT_URL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.url("CLIENT_URL must be a valid URL").optional()
  ),

  // Google Gemini AI Shopping Assistant (backend secret only)
  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-flash-latest"),

  // Transactional email notifications via Resend REST API (backend secret only)
  RESEND_API_KEY: optionalString,
  EMAIL_FROM: z
    .string()
    .trim()
    .min(3)
    .default("AmerBazar <onboarding@resend.dev>"),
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
  clientUrl: (
    parsed.data.CLIENT_URL ??
    parsed.data.CLIENT_ORIGINS[0] ??
    "http://localhost:3000"
  ).replace(/\/+$/, ""),
  mongodbUri: parsed.data.MONGODB_URI,
  mongodbDb: parsed.data.MONGODB_DB,
  betterAuthSecret: parsed.data.BETTER_AUTH_SECRET,
  betterAuthUrl: (
    parsed.data.BETTER_AUTH_URL ?? `http://localhost:${parsed.data.PORT}`
  ).replace(/\/+$/, ""),
  googleClientId: parsed.data.GOOGLE_CLIENT_ID,
  googleClientSecret: parsed.data.GOOGLE_CLIENT_SECRET,
  jwtExpiresIn: parsed.data.JWT_EXPIRES_IN,
  stripe: {
    secretKey: parsed.data.STRIPE_SECRET_KEY,
    webhookSecret: parsed.data.STRIPE_WEBHOOK_SECRET,
  },
  gemini: {
    apiKey: parsed.data.GEMINI_API_KEY,
    model: parsed.data.GEMINI_MODEL,
  },
  email: {
    resendApiKey: parsed.data.RESEND_API_KEY,
    from: parsed.data.EMAIL_FROM,
  },
  isProduction: parsed.data.NODE_ENV === "production",
  isTest: parsed.data.NODE_ENV === "test",
} as const
