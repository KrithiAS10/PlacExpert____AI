// ─── AI Provider Helper ───────────────────────────────────────────────────────
// Delegates to shared callLLM (current Gemini models with timeouts + Groq + OpenAI fallback).

import { callLLM } from "@/lib/llm-service";

export type AIProvider = "gemini" | "groq" | "openai";

export async function callAI(
  systemPrompt: string,
  userPrompt: string,
  _jsonMode = true,
  temperature = 0.2,
  timeoutMs = 12000
): Promise<string> {
  const res = await callLLM(systemPrompt, userPrompt, { temperature, timeoutMs });
  if (res.raw && res.raw.trim().length > 0) {
    return res.raw;
  }
  throw new Error(res.error || "No AI provider available or all provider calls failed");
}

// ─── JSON parsing helper ──────────────────────────────────────────────────────
export function parseJSON<T>(raw: string, fallback: T): T {
  try {
    const cleaned = raw
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();
    return JSON.parse(cleaned) as T;
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1)) as T;
      } catch {
        // ignore
      }
    }
    return fallback;
  }
}
