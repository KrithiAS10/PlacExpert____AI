// src/lib/llm-service.ts

export interface LLMCallOptions {
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface LLMResponse {
  raw: string;
  json?: any;
  provider?: string;
  model?: string;
  error?: string;
}

// Fast, current Gemini model waterfall (ultra-low-latency flash-lite first, with older fallback)
export const GEMINI_EVAL_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-flash-latest",
];

function extractJSON(text: string): any | undefined {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch {
        // continue
      }
    }
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        // ignore
      }
    }
  }
  return undefined;
}

/**
 * Universal LLM caller — tries Gemini (active models with timeout & transient retry),
 * then OpenAI, then Groq. Returns { raw: "", error } when all providers fail.
 */
export async function callLLM(
  systemPrompt: string,
  userPrompt: string,
  options: LLMCallOptions = {}
): Promise<LLMResponse> {
  const temperature = options.temperature ?? 0.2;
  const maxOutputTokens = options.maxOutputTokens;
  const timeoutMs = options.timeoutMs ?? 10000;

  const geminiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;

  const errors: string[] = [];

  // 1. Try Google Gemini — active models first with AbortController timeout
  if (geminiKey) {
    for (const model of GEMINI_EVAL_MODELS) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
        const generationConfig: Record<string, unknown> = {
          temperature,
          responseMimeType: "application/json",
        };
        if (maxOutputTokens) generationConfig.maxOutputTokens = maxOutputTokens;

        const payload = {
          system_instruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              parts: [{ text: userPrompt }],
            },
          ],
          generationConfig,
        };

        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify(payload),
        });

        if (res.ok) {
          const data = await res.json();
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
          if (text) {
            const parsed = extractJSON(text);
            return {
              raw: text,
              json: parsed,
              provider: "gemini",
              model,
            };
          }
          errors.push(`Gemini (${model}): empty response`);
        } else {
          const errData = (await res.json().catch(() => ({}))) as any;
          const msg = errData?.error?.message || `HTTP ${res.status}`;
          console.warn(`Gemini (${model}) returned ${res.status}:`, msg);
          errors.push(`Gemini (${model}): ${msg}`);
        }
      } catch (err: any) {
        const msg = err?.name === "AbortError" ? `timed out after ${timeoutMs}ms` : err?.message || String(err);
        console.warn(`Gemini (${model}) call failed:`, msg);
        errors.push(`Gemini (${model}): ${msg}`);
      } finally {
        clearTimeout(timer);
      }
    }
  } else {
    errors.push("GEMINI_API_KEY not configured");
  }

  // 2. Try Groq API if key exists (ultra-fast fallback)
  if (groqKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${groqKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          temperature,
          ...(maxOutputTokens ? { max_tokens: maxOutputTokens } : {}),
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const text = data.choices?.[0]?.message?.content || "";
        if (text) {
          return {
            raw: text,
            json: extractJSON(text),
            provider: "groq",
            model: "llama-3.3-70b-versatile",
          };
        }
      } else {
        errors.push(`Groq: HTTP ${res.status}`);
      }
    } catch (err: any) {
      errors.push(`Groq: ${err?.message || err}`);
      console.warn("Groq API call failed:", err);
    } finally {
      clearTimeout(timer);
    }
  }

  // 3. Try OpenAI API if key exists
  if (openaiKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature,
          ...(maxOutputTokens ? { max_tokens: maxOutputTokens } : {}),
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const text = data.choices?.[0]?.message?.content || "";
        if (text) {
          return {
            raw: text,
            json: extractJSON(text),
            provider: "openai",
            model: "gpt-4o-mini",
          };
        }
      } else {
        errors.push(`OpenAI: HTTP ${res.status}`);
      }
    } catch (err: any) {
      errors.push(`OpenAI: ${err?.message || err}`);
      console.warn("OpenAI API call failed:", err);
    } finally {
      clearTimeout(timer);
    }
  }

  return { raw: "", error: errors.join(" | ") || "No AI provider available" };
}

// ─── System Prompts ────────────────────────────────────────────────────────────

export const QUESTION_GENERATION_SYSTEM_PROMPT = `You are a strict, senior technical interviewer conducting a REAL resume-driven mock interview.
Generate exactly ONE interview question at a time.

Rules:
- Difficulty: {level}
  low  = definitions & core fundamentals of technologies/projects the candidate listed
  mid  = applied/scenario questions, project architecture & implementation choices, "how did you..."
  high = internals, trade-offs, system design, scaling, concurrency, failure modes, edge cases
- Ground questions directly in the candidate's ACTUAL resume content (skills, projects, technologies, experience).
- For project questions, probe what the project does, why a technology was chosen, how the architecture works, their personal contribution, and challenges solved.
- Adapt to the candidate's previous evaluation:
  • Strong & detailed answer → harder follow-up testing depth/trade-offs.
  • Partial answer → probe the specific missing concept.
  • Incorrect answer → simpler foundational question to verify basics.
  • Keyword-only answer → ask them to explain how the concepts work and relate.
- If the candidate introduced a new relevant technical term NOT in their resume, follow up directly on that term.
- NEVER repeat a previously asked question or ask a near-identical rephrasing.
- Do NOT include the answer, hints, or preamble — just the question.
- Respond with ONLY valid JSON, no markdown fences:
  {"question": "...", "topic": "...", "category": "Technical|Project|Resume-Based", "reason": "1-sentence why this question was chosen"}`;

export const GRADING_SYSTEM_PROMPT = `You are a strict, principal-level technical interviewer grading a candidate's answer using the 5 weighted criteria: technical_correctness (30%), conceptual_understanding (25%), relevance (20%), explanation_and_reasoning (15%), completeness (10%). Never reward keyword lists without explanation. Respond with ONLY valid JSON.`;

export const SESSION_SUMMARY_SYSTEM_PROMPT = `You are a senior technical hiring manager summarizing a candidate's mock interview performance.

Given the interview records, generate an honest, actionable executive summary.
Identify the candidate's actual strong areas and specific weak points by topic name.
The readinessNote should be 2-3 sentences, direct, and constructive.

Respond with ONLY valid JSON (no markdown fences):
{"readinessNote": "...", "strengths": ["..."], "targetAreas": ["..."]}`;
