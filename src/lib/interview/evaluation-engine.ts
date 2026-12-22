// src/lib/interview/evaluation-engine.ts
// Unified, question-aware, weighted AI evaluation engine for both
// /api/mock-interview/grade-answer and /api/interview/[id]/answer.
//
// Core principles:
// 1. Always calculates the final score mathematically from the 5 weighted criteria.
// 2. Detects empty, evasion, gibberish, and keyword-only/stuffing answers deterministically.
// 3. Evaluates against the exact question, topic, difficulty, and resume project context.
// 4. Never fabricates arbitrary fallback scores (e.g. 5.5) when the AI provider is unavailable.

import { callLLM } from "@/lib/llm-service";

export const CRITERIA_WEIGHTS = {
  technical_correctness: 0.3,
  conceptual_understanding: 0.25,
  relevance: 0.2,
  explanation_and_reasoning: 0.15,
  completeness: 0.1,
} as const;

export type EvaluationSource = "ai" | "deterministic_check" | "unavailable";

export interface CriterionScore {
  score: number;
  weight: number;
  feedback: string;
}

export interface EvaluationCriteria {
  technical_correctness: CriterionScore;
  conceptual_understanding: CriterionScore;
  relevance: CriterionScore;
  explanation_and_reasoning: CriterionScore;
  completeness: CriterionScore;
}

export interface StructuredEvaluation {
  score: number | null;
  grade: string;
  evaluationSource: EvaluationSource;
  isZeroScore: boolean;
  isKeywordOnly: boolean;
  criteria: EvaluationCriteria | null;
  correct_points: string[];
  missing_points: string[];
  incorrect_points: string[];
  improvement_suggestions: string[];
  ideal_answer: string;
  overall_feedback: string;
  resume_consistency?: "CONSISTENT" | "POTENTIAL_GAP" | "NOT_APPLICABLE";
  error?: string;
}

export interface EvaluationInput {
  question: string;
  topic?: string;
  category?: string;
  difficulty?: string; // "low" | "mid" | "high" | "Easy" | "Medium" | "Hard"
  answer: string;
  durationSeconds?: number;
  resumeContext?: {
    skills?: string[];
    technologies?: string[];
    frameworks?: string[];
    languages?: string[];
    tools?: string[];
    projects?: Array<{ name?: string; description?: string; technologies?: string[] }>;
    experienceSummary?: string;
  };
}

// ─── Math & Formatting Helpers ────────────────────────────────────────────────

export function clampScore(n: number, min = 0, max = 10): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
}

export function calculateWeightedScore(criteria: {
  technical_correctness: { score: number };
  conceptual_understanding: { score: number };
  relevance: { score: number };
  explanation_and_reasoning: { score: number };
  completeness: { score: number };
}): number {
  const weighted =
    clampScore(criteria.technical_correctness.score) * CRITERIA_WEIGHTS.technical_correctness +
    clampScore(criteria.conceptual_understanding.score) * CRITERIA_WEIGHTS.conceptual_understanding +
    clampScore(criteria.relevance.score) * CRITERIA_WEIGHTS.relevance +
    clampScore(criteria.explanation_and_reasoning.score) * CRITERIA_WEIGHTS.explanation_and_reasoning +
    clampScore(criteria.completeness.score) * CRITERIA_WEIGHTS.completeness;

  return clampScore(weighted);
}

export function getGradeLabel(score: number | null): string {
  if (score === null) return "Unavailable";
  if (score === 0) return "No Score";
  if (score >= 9.0) return "Exceptional";
  if (score >= 7.5) return "Strong";
  if (score >= 6.0) return "Good";
  if (score >= 4.0) return "Partial";
  if (score >= 1.5) return "Weak";
  return "Very Poor";
}

function makeZeroCriteria(reason: string): EvaluationCriteria {
  return {
    technical_correctness: { score: 0, weight: CRITERIA_WEIGHTS.technical_correctness, feedback: reason },
    conceptual_understanding: { score: 0, weight: CRITERIA_WEIGHTS.conceptual_understanding, feedback: reason },
    relevance: { score: 0, weight: CRITERIA_WEIGHTS.relevance, feedback: reason },
    explanation_and_reasoning: { score: 0, weight: CRITERIA_WEIGHTS.explanation_and_reasoning, feedback: reason },
    completeness: { score: 0, weight: CRITERIA_WEIGHTS.completeness, feedback: reason },
  };
}

function sanitizeStringArray(val: unknown, maxItems = 6): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0)
    .slice(0, maxItems);
}

function normalizeDifficulty(d?: string): "Easy" | "Medium" | "Hard" {
  const lower = (d || "").toLowerCase();
  if (lower === "low" || lower === "easy") return "Easy";
  if (lower === "high" || lower === "hard") return "Hard";
  return "Medium";
}

// ─── Deterministic Safeguards ─────────────────────────────────────────────────

export interface ZeroCheckResult {
  isZero: boolean;
  reason: string;
  feedback: string;
}

export function detectZeroOrInvalidAnswer(text: string): ZeroCheckResult {
  const trimmed = (text || "").trim();
  if (!trimmed || trimmed.length < 3) {
    return {
      isZero: true,
      reason: "No answer was provided.",
      feedback: "No substantive response was submitted for this question.",
    };
  }

  const normalized = trimmed.toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();
  const words = normalized.split(" ").filter(Boolean);

  if (words.length === 0) {
    return {
      isZero: true,
      reason: "Answer contains no readable words.",
      feedback: "No substantive response was submitted for this question.",
    };
  }

  const nonAnswers = [
    "idk", "i dont know", "i do not know", "dont know", "do not know", "no idea", "no clue",
    "skip", "pass", "next question", "next", "leave this", "not sure", "havent learned",
    "haven t learned", "cant answer", "cannot answer", "nothing", "none", "na", "n a",
    "asdf", "qwerty", "hello", "hi", "hey", "testing", "test", "who are you", "no answer",
    "skip question", "pass question", "i forgot", "forgot", "blank",
  ];

  if (nonAnswers.some((phrase) => normalized === phrase || (words.length <= 6 && normalized.startsWith(phrase + " ")))) {
    return {
      isZero: true,
      reason: "Candidate skipped or indicated they do not know the answer.",
      feedback: "The response indicates lack of an answer rather than attempting a technical explanation.",
    };
  }

  // Single-word or 2-word non-explanatory answers
  if (words.length < 3) {
    return {
      isZero: true,
      reason: "Response contains fewer than 3 words and cannot explain the concept.",
      feedback: "The response is too brief to demonstrate technical understanding. Please explain the concept clearly.",
    };
  }

  // Keyboard mash / low character diversity
  const alphaOnly = trimmed.toLowerCase().replace(/[^a-z]/g, "");
  if (alphaOnly.length >= 12 && new Set(alphaOnly).size <= 4) {
    return {
      isZero: true,
      reason: "Response appears to be repetitive characters or gibberish.",
      feedback: "The response does not contain valid technical content.",
    };
  }

  // Word repetition spam (e.g. "react react react react react react")
  const uniqueWords = new Set(words);
  if (words.length >= 6 && uniqueWords.size / words.length < 0.35) {
    return {
      isZero: true,
      reason: "Response consists mostly of repeated words.",
      feedback: "The response repeats words without providing a coherent technical explanation.",
    };
  }

  return { isZero: false, reason: "", feedback: "" };
}

// Explanatory verbs, auxiliaries, and logical connectors that appear in genuine explanations
// (even very short ones) and almost never appear in raw keyword lists.
const EXPLANATORY_TOKENS = new Set([
  "is", "are", "was", "were", "be", "been", "being",
  "has", "have", "had", "does", "do", "did",
  "can", "cannot", "could", "will", "would", "shall", "should", "may", "might", "must",
  "because", "since", "therefore", "thus", "hence", "whereas", "while", "unlike",
  "although", "though", "however", "instead", "otherwise", "when", "whenever",
  "where", "which", "that", "whose", "unless", "until", "before", "after",
  "allows", "allow", "enables", "enable", "prevents", "prevent", "avoids", "avoid",
  "runs", "run", "running", "executes", "execute", "executing",
  "renders", "render", "rendering", "rerenders", "uses", "use", "using",
  "creates", "create", "defines", "define", "handles", "handle", "manages", "manage",
  "stores", "store", "fetches", "fetch", "sends", "send", "ships", "ship",
  "returns", "return", "loads", "load", "bundles", "bundle", "compiles", "compile",
  "routes", "route", "maps", "map", "resolves", "resolve", "queries", "query",
  "caches", "cache", "splits", "split", "streams", "stream", "hydrates", "hydrate",
  "checks", "check", "validates", "validate", "passes", "pass", "receives", "receive",
  "supports", "support", "provides", "provide", "works", "work", "means", "mean",
  "helps", "help", "makes", "make", "needs", "need", "requires", "require",
  "depends", "depend", "reduces", "reduce", "improves", "improve", "increases", "increase",
  "blocks", "block", "isolates", "isolate", "protects", "protect", "prevents",
  "differs", "differ", "separates", "separate", "contains", "contain", "includes", "include",
  "consists", "consist", "operates", "operate", "behaves", "behave", "serves", "serve",
  "guarantees", "guarantee", "ensures", "ensure", "maintains", "maintain",
  "connects", "connect", "communicates", "communicate", "triggers", "trigger",
  "tracks", "track", "updates", "update", "deletes", "delete", "inserts", "insert",
  "reads", "read", "writes", "write", "calls", "call", "imports", "import", "exports", "export",
  "scales", "scale", "balances", "balance", "replicates", "replicate", "retries", "retry",
  "lets", "let", "keeps", "keep", "gives", "give", "takes", "take", "puts", "put",
  "means", "refers", "represents", "generates", "produces", "controls", "limits",
  "encrypts", "decrypts", "signs", "verifies", "authenticates", "authorizes",
  "implemented", "built", "designed", "chose", "selected", "used", "created",
  "integrated", "configured", "deployed", "optimized", "solved", "fixed", "added",
  "dont", "doesnt", "didnt", "cant", "wont", "isnt", "arent", "wasnt", "werent",
  "only", "both", "neither", "either", "by", "via", "through", "into", "from", "without",
]);

export interface KeywordOnlyCheckResult {
  isKeywordOnly: boolean;
  isQuestionEcho: boolean;
  reason: string;
  detectedTerms: string[];
}

/**
 * Detects keyword-only lists (e.g. "HTML, CSS, JavaScript, Next.js, frontend, backend, full stack, React")
 * and pure question-echoing answers while allowing concise genuine explanations to pass through.
 */
export function detectKeywordOnlyAnswer(answer: string, question: string): KeywordOnlyCheckResult {
  const trimmed = (answer || "").trim();
  const normalized = trimmed.toLowerCase().replace(/['’]/g, "");

  // Tokenize words preserving dots/slashes inside tech names (next.js, node.js, ci/cd)
  const rawWords = normalized
    .replace(/[,;|•·\n\r()\[\]{}:"!?]+/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);

  if (rawWords.length < 3) {
    return { isKeywordOnly: false, isQuestionEcho: false, reason: "", detectedTerms: [] };
  }

  // Count explanatory verbs/connectors
  const explanatoryHits = rawWords.filter((w) => EXPLANATORY_TOKENS.has(w));
  const explanatoryRatio = explanatoryHits.length / rawWords.length;

  // Check list-like structure (comma/semicolon/bullet/newline/pipe-separated short items)
  const listSegments = trimmed
    .split(/[,;\n\r|•·]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const shortSegments = listSegments.filter((seg) => seg.split(/\s+/).length <= 3);
  const isStronglyListShaped =
    listSegments.length >= 3 && shortSegments.length / listSegments.length >= 0.75;

  // Check for pure sentence-less bag of terms (even without commas!)
  const hasSentencePunctuation = /[.!?]\s+\S/.test(trimmed);
  const hasVerbOrConnector = explanatoryHits.length >= 1;
  const hasMultipleExplanatorySignals = explanatoryHits.length >= 2;

  // Articles, pronouns, and sentence-grammar markers that appear in real prose
  // (including irrelevant or wrong answers) but NOT in raw keyword lists.
  const GRAMMAR_MARKERS = new Set([
    "a", "an", "the", "it", "its", "they", "them", "their", "this", "these", "those",
    "we", "you", "i", "our", "my", "your", "each", "every", "some", "any", "all",
    "other", "another", "there", "here", "one", "more", "less", "most", "very",
    "then", "also", "just", "even", "still", "always", "never", "often", "usually",
    "in", "on", "at", "of", "with", "for", "to", "as", "not", "no", "or", "and", "but",
  ]);
  const grammarHits = rawWords.filter((w) => GRAMMAR_MARKERS.has(w));
  const hasProseGrammar =
    grammarHits.length >= 2 ||
    (grammarHits.length >= 1 && explanatoryHits.length >= 1) ||
    rawWords.some((w) => w.length >= 5 && /(ing|ed)$/.test(w) && grammarHits.length >= 1);

  // Signal 1: Comma/bullet list with virtually no explanation
  // e.g. "HTML, CSS, JavaScript, Next.js, frontend, backend, full stack, React"
  // or "Redis, PostgreSQL, Docker, Node.js, microservices, Stripe, API, cache"
  if (isStronglyListShaped && rawWords.length <= 30) {
    const maxSegWords = Math.max(...listSegments.map((s) => s.split(/\s+/).length));
    // A genuine sentence containing a short inline list (like "Next.js uses folders, page.tsx, and layout.tsx for routing.")
    // has prose grammar words ("and", "for") or a segment > 3 words.
    const looksLikePureTermList =
      maxSegWords <= 3 &&
      !hasSentencePunctuation &&
      (explanatoryHits.length === 0 || (grammarHits.length === 0 && !hasMultipleExplanatorySignals) || explanatoryRatio < 0.12);
    if (looksLikePureTermList) {
      return {
        isKeywordOnly: true,
        isQuestionEcho: false,
        reason:
          "The answer is a list of technical keywords without explaining how the concept works, how the terms relate, or answering the question.",
        detectedTerms: listSegments.slice(0, 10),
      };
    }
  }

  // Signal 2: Space-separated bag of nouns/keywords with ZERO verbs/connectors AND no prose grammar
  // e.g. "html css javascript react next.js frontend backend full stack"
  if (!hasVerbOrConnector && !hasProseGrammar && rawWords.length >= 3) {
    return {
      isKeywordOnly: true,
      isQuestionEcho: false,
      reason:
        "The answer contains only standalone words/keywords with no explanatory sentence, verb, or reasoning describing how or why the concept works.",
      detectedTerms: rawWords.slice(0, 10),
    };
  }

  // Signal 3: Only weak connectors/prepositions in a noun pile with no prose grammar or sentences
  const weakConnectorsOnly = explanatoryHits.every((w) =>
    ["by", "via", "through", "into", "from", "only", "both", "after", "before", "without"].includes(w)
  );
  if (weakConnectorsOnly && !hasProseGrammar && rawWords.length >= 4 && !hasSentencePunctuation) {
    return {
      isKeywordOnly: true,
      isQuestionEcho: false,
      reason:
        "The answer lists technical terms without explaining their meaning, behavior, or relationship to the question.",
      detectedTerms: rawWords.slice(0, 10),
    };
  }

  // Signal 4: Question-echo check — candidate merely repeats words from the question
  const stopWords = new Set([
    "what", "explain", "describe", "difference", "between", "how", "does", "work", "works",
    "would", "could", "should", "which", "about", "with", "from", "your", "that", "this",
    "have", "been", "tell", "give", "define", "mean", "meaning", "example", "examples",
    "when", "where", "why", "their", "they", "them", "into", "more", "some", "such",
  ]);
  const qContentWords = new Set(
    (question || "")
      .toLowerCase()
      .replace(/[^\w\s.]/g, " ")
      .split(/\s+/)
      .map((w) => w.replace(/^\.+|\.+$/g, ""))
      .filter((w) => w.length > 2 && !stopWords.has(w))
  );
  const aContentWords = rawWords.filter(
    (w) => w.length > 2 && !stopWords.has(w) && !EXPLANATORY_TOKENS.has(w)
  );

  if (qContentWords.size >= 2 && aContentWords.length >= 2 && aContentWords.length <= 12) {
    const echoedCount = aContentWords.filter((w) => qContentWords.has(w)).length;
    const echoRatio = echoedCount / aContentWords.length;
    const novelContentCount = aContentWords.length - echoedCount;
    if (echoRatio >= 0.75 && novelContentCount <= 1 && explanatoryHits.length <= 2) {
      return {
        isKeywordOnly: false,
        isQuestionEcho: true,
        reason:
          "The answer mostly repeats terms from the question without adding new technical explanation or demonstrating understanding.",
        detectedTerms: aContentWords.slice(0, 8),
      };
    }
  }

  return { isKeywordOnly: false, isQuestionEcho: false, reason: "", detectedTerms: [] };
}

function buildKeywordOnlyEvaluation(
  check: KeywordOnlyCheckResult,
  question: string,
  topic: string
): StructuredEvaluation {
  const isEcho = check.isQuestionEcho;
  const termsLabel = check.detectedTerms.length > 0 ? check.detectedTerms.slice(0, 6).join(", ") : "terms";

  const criteria: EvaluationCriteria = {
    technical_correctness: {
      score: isEcho ? 0.5 : 1.0,
      weight: CRITERIA_WEIGHTS.technical_correctness,
      feedback: isEcho
        ? "Only repeated words from the question without making verifiable technical statements."
        : `Mentioned terms (${termsLabel}) without explaining any accurate technical behavior or facts.`,
    },
    conceptual_understanding: {
      score: 0.5,
      weight: CRITERIA_WEIGHTS.conceptual_understanding,
      feedback: "Listing technology names or echoing the prompt does not demonstrate conceptual understanding.",
    },
    relevance: {
      score: isEcho ? 1.0 : 1.5,
      weight: CRITERIA_WEIGHTS.relevance,
      feedback: isEcho
        ? "Mirrors phrasing from the prompt but does not answer what was asked."
        : "Some terms may belong to the broader domain, but the answer does not directly address the specific question asked.",
    },
    explanation_and_reasoning: {
      score: 0.0,
      weight: CRITERIA_WEIGHTS.explanation_and_reasoning,
      feedback: "No explanation, working principle, comparison, or reasoning was provided.",
    },
    completeness: {
      score: 0.5,
      weight: CRITERIA_WEIGHTS.completeness,
      feedback: "Missing all essential concepts and details expected for this question.",
    },
  };

  const score = calculateWeightedScore(criteria);

  return {
    score,
    grade: getGradeLabel(score),
    evaluationSource: "deterministic_check",
    isZeroScore: false,
    isKeywordOnly: true,
    criteria,
    correct_points: [],
    missing_points: [
      `Direct explanation answering: "${question}"`,
      `How the core ${topic || "technical"} mechanism works and why it is designed that way`,
      "Relationship between the concepts mentioned instead of standalone keywords",
    ],
    incorrect_points: [check.reason],
    improvement_suggestions: [
      "Do not list technology names or buzzwords. Write complete sentences explaining how and why the concept works.",
      "State the core mechanism first, then contrast or connect any related terms you mention.",
      "Include a brief concrete example or practical scenario where relevant.",
    ],
    ideal_answer: "",
    overall_feedback: `${check.reason} To earn a strong score, explain the actual mechanism answering "${question}" in your own words rather than listing keywords.`,
    resume_consistency: "POTENTIAL_GAP",
  };
}

// ─── Prompt Builder ───────────────────────────────────────────────────────────

export function buildEvaluationPrompts(input: EvaluationInput): {
  systemPrompt: string;
  userPrompt: string;
} {
  const difficulty = normalizeDifficulty(input.difficulty);
  const category = input.category || "Technical";
  const isProjectQuestion =
    category.toLowerCase().includes("project") ||
    /\b(your project|you built|you implemented|architecture of your|project you|in your app)\b/i.test(input.question);

  const systemPrompt = `You are a strict, principal-level technical interviewer and evaluator.
Your job is to accurately evaluate a candidate's answer to ONE specific interview question.

Follow this exact internal reasoning process before assigning scores:
1. Identify the exact concept tested by the question and the expected depth for ${difficulty} difficulty.
2. List the essential concepts a good answer must cover, acceptable alternative explanations, and common misconceptions.
3. Inspect the candidate's answer claim by claim:
   - What is technically CORRECT?
   - What is technically WRONG or misleading?
   - What essential points are MISSING?
   - Did the candidate actually EXPLAIN how/why it works, or just drop keywords?
4. Check rigorously for keyword stuffing, buzzword lists, question echoing, or off-topic filler:
   - NEVER assume a candidate understands a concept just because they mention its name.
   - A list of keywords with no explanation MUST score 0–1.5 on every criterion.
   - An off-topic or completely wrong answer MUST score 0–2.0 overall.
5. Do NOT penalize concise answers! A short 1–3 sentence answer that accurately explains the core concept MUST earn a high score (7–9) on technical correctness, relevance, and conceptual understanding.
6. Score EACH of the 5 criteria independently from 0 to 10 (one decimal max):
   - technical_correctness (30%): factual accuracy; penalize misconceptions and wrong claims severely.
   - conceptual_understanding (25%): genuine grasp of how concepts work and relate to each other.
   - relevance (20%): directly answers the exact question asked; penalize tangents and keyword dumps.
   - explanation_and_reasoning (15%): explains how/why, gives logical reasoning or concrete examples where helpful.
   - completeness (10%): covers the key expected points for ${difficulty} level.
${
  isProjectQuestion
    ? `
Special rubric for Project / Resume-based questions:
Evaluate whether the candidate concretely explains what the project does, why chosen technologies were selected, how the architecture works, their personal implementation/contribution, technical challenges & solutions, and database/API details where relevant. Mentioning a project name or tech stack alone proves nothing.`
    : ""
}

Calibration examples:
- Question: "Explain how routing works in Next.js."
  • Detailed accurate answer explaining file-system routing, App Router app/ directory, page.tsx, layout.tsx, and dynamic [slug] routes → ~8.5–9.5
  • Short accurate answer explaining folders define routes and page.tsx renders each route → ~7.0–8.0
  • Vague partial answer ("Next.js is a React framework that supports routing and SSR.") → ~3.0–4.5 (low conceptual/explanation/completeness!)
  • Incorrect answer ("Next.js requires manually configuring every route in react-router-dom XML files.") → ~0.5–2.0
  • Keyword list ("HTML, CSS, JavaScript, React, Next.js, frontend, backend, full stack") → ~0.5–1.2

Respond with ONLY valid JSON (no markdown fences, no commentary outside JSON):
{
  "criteria": {
    "technical_correctness": { "score": 0, "feedback": "specific justification" },
    "conceptual_understanding": { "score": 0, "feedback": "specific justification" },
    "relevance": { "score": 0, "feedback": "specific justification" },
    "explanation_and_reasoning": { "score": 0, "feedback": "specific justification" },
    "completeness": { "score": 0, "feedback": "specific justification" }
  },
  "correct_points": ["specific accurate point made by candidate"],
  "missing_points": ["specific expected concept the candidate omitted"],
  "incorrect_points": ["specific wrong claim or misconception, empty array if none"],
  "improvement_suggestions": ["specific actionable advice tailored to this question"],
  "ideal_answer": "concise, high-quality model answer (3-5 sentences) for this exact question",
  "overall_feedback": "2-3 sentences explaining why this score was awarded and how to improve",
  "resume_consistency": "CONSISTENT" | "POTENTIAL_GAP" | "NOT_APPLICABLE"
}

Do NOT invent a separate arbitrary overall score — the backend computes the final weighted score directly from the 5 criteria scores.`;

  const rc = input.resumeContext;
  const resumeSnippet = rc
    ? `\nCandidate Resume Context:
- Skills/Tech: ${[...(rc.skills || []), ...(rc.technologies || []), ...(rc.frameworks || []), ...(rc.languages || [])].slice(0, 20).join(", ") || "Not provided"}
- Projects: ${
        rc.projects?.length
          ? rc.projects
              .slice(0, 4)
              .map((p) => `${p.name || "Project"}${p.technologies?.length ? ` [${p.technologies.join(", ")}]` : ""}: ${(p.description || "").slice(0, 140)}`)
              .join(" | ")
          : "None listed"
      }
${rc.experienceSummary ? `- Summary: ${rc.experienceSummary.slice(0, 250)}` : ""}`
    : "";

  const userPrompt = `Question: "${input.question}"
Category: ${category}
Topic: "${input.topic || "General CS"}"
Difficulty: ${difficulty}${input.durationSeconds ? `\nResponse Duration: ${input.durationSeconds}s` : ""}${resumeSnippet}

Candidate's Answer:
"""
${input.answer.trim()}
"""

Evaluate strictly against the exact question asked using the 5-criterion rubric and return valid JSON.`;

  return { systemPrompt, userPrompt };
}

// ─── Response Validator & Normalizer ──────────────────────────────────────────

export function validateAndNormalizeEvaluation(
  raw: Record<string, any>,
  keywordCheck?: KeywordOnlyCheckResult
): StructuredEvaluation | null {
  const c = raw?.criteria;
  if (!c || typeof c !== "object") return null;

  const extractCriterion = (key: keyof typeof CRITERIA_WEIGHTS): CriterionScore | null => {
    const entry = c[key];
    if (entry === undefined || entry === null) return null;
    const rawScore = typeof entry === "number" ? entry : Number(entry?.score);
    if (!Number.isFinite(rawScore)) return null;
    return {
      score: clampScore(rawScore),
      weight: CRITERIA_WEIGHTS[key],
      feedback:
        typeof entry === "object" && typeof entry?.feedback === "string" && entry.feedback.trim()
          ? entry.feedback.trim()
          : "Evaluated against the question rubric.",
    };
  };

  const tc = extractCriterion("technical_correctness");
  const cu = extractCriterion("conceptual_understanding");
  const rel = extractCriterion("relevance");
  const exp = extractCriterion("explanation_and_reasoning");
  const comp = extractCriterion("completeness");

  if (!tc || !cu || !rel || !exp || !comp) return null;

  const criteria: EvaluationCriteria = {
    technical_correctness: tc,
    conceptual_understanding: cu,
    relevance: rel,
    explanation_and_reasoning: exp,
    completeness: comp,
  };

  // Off-topic safeguard: if relevance is near zero, prevent other criteria from inflating score
  if (criteria.relevance.score <= 1.0) {
    criteria.technical_correctness.score = Math.min(criteria.technical_correctness.score, 2.0);
    criteria.conceptual_understanding.score = Math.min(criteria.conceptual_understanding.score, 1.5);
    criteria.explanation_and_reasoning.score = Math.min(criteria.explanation_and_reasoning.score, 1.5);
    criteria.completeness.score = Math.min(criteria.completeness.score, 1.0);
  }

  // Keyword-only safeguard: even if LLM was called, cap inflated scores
  if (keywordCheck?.isKeywordOnly || keywordCheck?.isQuestionEcho) {
    criteria.technical_correctness.score = Math.min(criteria.technical_correctness.score, 1.5);
    criteria.conceptual_understanding.score = Math.min(criteria.conceptual_understanding.score, 1.0);
    criteria.relevance.score = Math.min(criteria.relevance.score, 2.0);
    criteria.explanation_and_reasoning.score = Math.min(criteria.explanation_and_reasoning.score, 0.5);
    criteria.completeness.score = Math.min(criteria.completeness.score, 1.0);
  }

  const score = calculateWeightedScore(criteria);
  const grade = getGradeLabel(score);

  const consistency = raw.resume_consistency;
  const resume_consistency: StructuredEvaluation["resume_consistency"] =
    consistency === "CONSISTENT" || consistency === "POTENTIAL_GAP" || consistency === "NOT_APPLICABLE"
      ? consistency
      : score < 4
      ? "POTENTIAL_GAP"
      : "CONSISTENT";

  return {
    score,
    grade,
    evaluationSource: "ai",
    isZeroScore: score === 0,
    isKeywordOnly: Boolean(keywordCheck?.isKeywordOnly || keywordCheck?.isQuestionEcho),
    criteria,
    correct_points: sanitizeStringArray(raw.correct_points),
    missing_points: sanitizeStringArray(raw.missing_points),
    incorrect_points: sanitizeStringArray(raw.incorrect_points),
    improvement_suggestions: sanitizeStringArray(raw.improvement_suggestions),
    ideal_answer: typeof raw.ideal_answer === "string" ? raw.ideal_answer.trim() : "",
    overall_feedback:
      typeof raw.overall_feedback === "string" && raw.overall_feedback.trim()
        ? raw.overall_feedback.trim()
        : typeof raw.feedback === "string" && raw.feedback.trim()
        ? raw.feedback.trim()
        : `Evaluated at ${score}/10 (${grade}) based on weighted rubric criteria.`,
    resume_consistency,
  };
}

// ─── Main Evaluator Entrypoint ────────────────────────────────────────────────

export async function evaluateInterviewAnswer(input: EvaluationInput): Promise<StructuredEvaluation> {
  const trimmedAnswer = (input.answer || "").trim();

  // 1. Deterministic zero/invalid answer check (empty, evasion, gibberish, spam)
  const zeroCheck = detectZeroOrInvalidAnswer(trimmedAnswer);
  if (zeroCheck.isZero) {
    return {
      score: 0,
      grade: getGradeLabel(0),
      evaluationSource: "deterministic_check",
      isZeroScore: true,
      isKeywordOnly: false,
      criteria: makeZeroCriteria(zeroCheck.reason),
      correct_points: [],
      missing_points: [`Explain the core concept asked in: "${input.question}"`],
      incorrect_points: [zeroCheck.reason],
      improvement_suggestions: [
        "Provide a clear, direct explanation addressing what the question asks.",
        "If unsure, share your reasoning about the fundamentals rather than skipping.",
      ],
      ideal_answer: "",
      overall_feedback: zeroCheck.feedback,
      resume_consistency: "POTENTIAL_GAP",
    };
  }

  // 2. Deterministic keyword-only / question-echo check (blocks score inflation before LLM)
  const keywordCheck = detectKeywordOnlyAnswer(trimmedAnswer, input.question);
  if (keywordCheck.isKeywordOnly || keywordCheck.isQuestionEcho) {
    return buildKeywordOnlyEvaluation(keywordCheck, input.question, input.topic || "this topic");
  }

  // 3. Question-aware AI evaluation with low temperature (0.1) for consistency + 1 retry
  const { systemPrompt, userPrompt } = buildEvaluationPrompts({
    ...input,
    answer: trimmedAnswer,
  });

  let lastFailureReason = "AI provider did not return a valid evaluation response.";

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const llmRes = await callLLM(systemPrompt, userPrompt, {
        temperature: 0.1,
        maxOutputTokens: 1600,
        timeoutMs: 12000,
      });

      if (llmRes.json) {
        const normalized = validateAndNormalizeEvaluation(llmRes.json, keywordCheck);
        if (normalized) {
          return normalized;
        }
        lastFailureReason = "AI provider returned an incomplete evaluation schema.";
      } else if (llmRes.error) {
        lastFailureReason = llmRes.error;
      }
    } catch (err) {
      lastFailureReason = err instanceof Error ? err.message : "AI evaluation request failed.";
    }
  }

  // 4. Honest failure response — NEVER fabricate an arbitrary score like 5.5!
  return {
    score: null,
    grade: "Unavailable",
    evaluationSource: "unavailable",
    isZeroScore: false,
    isKeywordOnly: false,
    criteria: null,
    correct_points: [],
    missing_points: [],
    incorrect_points: [],
    improvement_suggestions: ["Retry submitting your answer once the AI evaluation service responds."],
    ideal_answer: "",
    overall_feedback:
      "Evaluation could not be completed because the AI grading provider is currently unavailable or returned an invalid response. No fabricated score was assigned — please retry.",
    resume_consistency: "NOT_APPLICABLE",
    error: lastFailureReason,
  };
}
