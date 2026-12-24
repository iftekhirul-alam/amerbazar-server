import { env } from "../../config/env.js"
import { HttpError } from "../../lib/http-error.js"

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta"

export type GeminiConversationTurn = {
  role: "user" | "model"
  text: string
}

export type GeminiStructuredReply = {
  reply: string
  recommendedIds: string[]
  followUpSuggestions: string[]
}

export interface GeminiGateway {
  isConfigured(): boolean
  generateAssistantReply(input: {
    systemInstruction: string
    turns: GeminiConversationTurn[]
  }): Promise<GeminiStructuredReply>
}

function getApiKey(): string {
  const key = env.gemini.apiKey
  if (!key) {
    throw new HttpError(
      503,
      "AI Shopping Assistant is not configured yet. Set GEMINI_API_KEY in amerbazar-server/.env.local to enable Gemini responses."
    )
  }
  return key
}

function parseStructuredReply(rawText: string): GeminiStructuredReply {
  const trimmed = rawText.trim()
  if (!trimmed) {
    throw new HttpError(502, "Gemini returned an empty response")
  }

  try {
    const parsed = JSON.parse(trimmed) as {
      reply?: unknown
      recommendedIds?: unknown
      followUpSuggestions?: unknown
    }
    const reply =
      typeof parsed.reply === "string" && parsed.reply.trim()
        ? parsed.reply.trim()
        : ""
    if (!reply) {
      throw new Error("Missing reply field")
    }
    const recommendedIds = Array.isArray(parsed.recommendedIds)
      ? parsed.recommendedIds
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, 6)
      : []
    const followUpSuggestions = Array.isArray(parsed.followUpSuggestions)
      ? parsed.followUpSuggestions
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter((item) => item.length > 0 && item.length <= 80)
          .slice(0, 3)
      : []
    return { reply, recommendedIds, followUpSuggestions }
  } catch {
    // Safe fallback if the model emits plain text instead of JSON — never recommend IDs.
    return {
      reply: trimmed,
      recommendedIds: [],
      followUpSuggestions: [],
    }
  }
}

/**
 * Dependency-free Google Gemini REST client using built-in `fetch`.
 * Sends GEMINI_API_KEY strictly via the `x-goog-api-key` header (never in URLs).
 */
export const geminiClient: GeminiGateway = {
  isConfigured() {
    return Boolean(env.gemini.apiKey)
  },

  async generateAssistantReply({ systemInstruction, turns }) {
    const apiKey = getApiKey()
    const model = encodeURIComponent(env.gemini.model)
    const url = `${GEMINI_API_BASE}/models/${model}:generateContent`

    const body = {
      system_instruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: turns.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }],
      })),
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 900,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            reply: { type: "STRING" },
            recommendedIds: {
              type: "ARRAY",
              items: { type: "STRING" },
            },
            followUpSuggestions: {
              type: "ARRAY",
              items: { type: "STRING" },
            },
          },
          required: ["reply", "recommendedIds"],
        },
      },
    }

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(body),
    })

    const data = (await res.json().catch(() => ({}))) as {
      error?: { message?: string }
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>
        }
      }>
    }

    if (!res.ok) {
      const msg =
        data?.error?.message || "Failed to get a response from Gemini API"
      throw new HttpError(res.status === 429 ? 429 : 502, msg)
    }

    const text =
      data.candidates?.[0]?.content?.parts
        ?.map((part) => (typeof part.text === "string" ? part.text : ""))
        .join("") ?? ""

    return parseStructuredReply(text)
  },
}
