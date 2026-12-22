import { NextResponse } from "next/server";
import { getQuizQuestionsForTask, QuestionItem } from "@/app/roadmap/questionsData";

const GEMINI_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-flash-latest",
];

const MODEL_TIMEOUT_MS = 6000;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      taskTitle = "Core CS Fundamentals",
      taskType = "TOPIC",
      phase = "Foundation",
      role = "",
      language = "",
      count = 5,
      excludeQuestions = [],
      trial = 1,
    } = body;

    const geminiKey = process.env.GEMINI_API_KEY;

    if (geminiKey) {
      const systemPrompt = `You are an expert technical placement interviewer who designs assessment quizzes for engineering students.
Always output strictly valid JSON conforming to the requested schema. No code fences, no extra text.
Never repeat or rephrase questions that have already been asked.`;

      const excludeList: string[] = Array.isArray(excludeQuestions) ? excludeQuestions.filter(Boolean) : [];
      const excluded = new Set(excludeList.map(normalizeQuestion));
      const excludeClause = excludeList.length > 0
        ? `\nDo NOT repeat or rephrase any of these:\n${excludeList.slice(-15).map((q: string) => `- "${q}"`).join("\n")}\n`
        : "";

      const userPrompt = `Generate exactly ${count} fresh, unique MCQs to verify understanding of:
Topic: "${taskTitle}" | Type: "${taskType}" | Phase: "${phase}" | Track: "${role || "Software Engineer"}" | Stack: "${language || "General"}" | Trial: ${trial} | Seed: ${Date.now()}_${Math.random().toString(36).substring(5)}
${excludeClause}
Rules:
- Focus strictly on "${taskTitle}". Cover varied concepts, edge cases, and practical usage.
- 4 distinct options per question, 1 unequivocally correct ("correct": 0..3).
- Concise 1-sentence "explanation".

JSON schema:
{"questions":[{"q":"...?","options":["A","B","C","D"],"correct":0,"explanation":"..."}]}`;

      const maxOutputTokens = Math.min(2048, Math.max(800, count * 280));

      for (const model of GEMINI_MODELS) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), MODEL_TIMEOUT_MS);
        try {
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
          const res = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              system_instruction: { parts: [{ text: systemPrompt }] },
              contents: [{ parts: [{ text: userPrompt }] }],
              generationConfig: {
                temperature: 0.85,
                maxOutputTokens,
                responseMimeType: "application/json",
              },
            }),
          });

          if (!res.ok) {
            console.warn(`Gemini model ${model} returned ${res.status} for questions generation, trying fallback...`);
            continue;
          }

          const data = await res.json();
          const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
          let parsed: any;
          try {
            parsed = JSON.parse(raw);
          } catch {
            const cleaned = raw.replace(/^```json\n?/i, "").replace(/```$/i, "").trim();
            parsed = JSON.parse(cleaned);
          }

          const questionsList = parsed.questions || parsed;
          if (Array.isArray(questionsList) && questionsList.length >= 3) {
            const formatted: QuestionItem[] = questionsList.map((item: any) => ({
              q: String(item.q || item.question),
              options: Array.isArray(item.options) ? item.options.map(String) : ["True", "False", "Both", "None"],
              correct: typeof item.correct === "number" ? Math.max(0, Math.min(3, item.correct)) : 0,
              explanation: String(item.explanation || "Correct answer based on the topic principles."),
            }));

            const freshQuestions = uniqueQuestions(formatted)
              .filter((question) => !excluded.has(normalizeQuestion(question.q)))
              .slice(0, count);

            if (freshQuestions.length < Math.min(count, 3)) {
              continue;
            }

            return NextResponse.json({
              success: true,
              source: `gemini_${model}`,
              topic: taskTitle,
              questions: freshQuestions,
            });
          }
        } catch (err: any) {
          console.warn(`Gemini (${model}) questions error:`, err?.name === "AbortError" ? `timed out after ${MODEL_TIMEOUT_MS}ms` : (err?.message || err));
        } finally {
          clearTimeout(timeoutId);
        }
      }
    }

    // ── Procedural Fallback if AI is offline or quota reached ──
    const excludeList: string[] = Array.isArray(excludeQuestions) ? excludeQuestions.filter(Boolean) : [];
    const fallbackQuestions = getQuizQuestionsForTask(taskTitle, taskType, excludeList);
    return NextResponse.json({
      success: true,
      source: "procedural_fallback",
      topic: taskTitle,
      questions: fallbackQuestions.slice(0, count),
    });
  } catch (error: any) {
    console.error("Failed to generate task questions:", error);
    return NextResponse.json(
      { error: "Failed to generate questions", questions: [] },
      { status: 500 }
    );
  }
}

function normalizeQuestion(question: string): string {
  return question.trim().replace(/\s+/g, " ").toLowerCase();
}

function uniqueQuestions(questions: QuestionItem[]): QuestionItem[] {
  const seen = new Set<string>();
  return questions.filter((question) => {
    const key = normalizeQuestion(question.q);
    if (!question.q.trim() || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
