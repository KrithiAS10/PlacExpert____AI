// ─── Answer Evaluator Service ─────────────────────────────────────────────────
// Delegates to the unified question-aware, 5-criterion weighted evaluation engine.
// Never fabricates arbitrary scores (e.g. 5.5) when the AI provider is unavailable.

import { evaluateInterviewAnswer } from "./evaluation-engine";
import type { AnswerEvaluation, ParsedResume, GeneratedQuestion } from "./types";

export async function evaluateAnswer(
  question: GeneratedQuestion,
  answer: string,
  resume: ParsedResume,
  durationSeconds = 0
): Promise<AnswerEvaluation> {
  const result = await evaluateInterviewAnswer({
    question: question.question,
    topic: question.topic,
    category: question.category,
    difficulty: question.difficulty,
    answer,
    durationSeconds,
    resumeContext: {
      skills: resume.skills,
      technologies: resume.technologies,
      projects: resume.projects,
      experienceSummary: resume.experience
        ?.map((e) => `${e.title || ""} at ${e.company || ""}`.trim())
        .filter(Boolean)
        .join("; "),
    },
  });

  if (result.evaluationSource === "unavailable" || result.score === null) {
    return {
      score: 0,
      grade: "Unavailable",
      evaluationSource: "unavailable",
      isZeroScore: false,
      isKeywordOnly: false,
      criteria: null,
      technicalCorrectness: 0,
      relevance: 0,
      clarity: 0,
      completeness: 0,
      confidence: 0,
      strengths: [],
      weaknesses: [],
      knowledgeGaps: [],
      correct_points: [],
      missing_points: [],
      incorrect_points: [],
      improvement_suggestions: result.improvement_suggestions,
      ideal_answer: "",
      overall_feedback: result.overall_feedback,
      feedback: result.overall_feedback,
      resumeConsistency: "NOT_APPLICABLE",
      error: result.error || "AI evaluation could not be completed.",
    };
  }

  const c = result.criteria;
  const weaknesses = Array.from(
    new Set([...result.incorrect_points, ...result.missing_points])
  ).slice(0, 6);

  return {
    score: result.score,
    grade: result.grade,
    evaluationSource: result.evaluationSource,
    isZeroScore: result.isZeroScore,
    isKeywordOnly: result.isKeywordOnly,
    criteria: c,
    technicalCorrectness: c?.technical_correctness.score ?? result.score,
    relevance: c?.relevance.score ?? result.score,
    clarity: c?.explanation_and_reasoning.score ?? result.score,
    completeness: c?.completeness.score ?? result.score,
    confidence: c?.conceptual_understanding.score ?? result.score,
    strengths: result.correct_points,
    weaknesses,
    knowledgeGaps: result.missing_points,
    correct_points: result.correct_points,
    missing_points: result.missing_points,
    incorrect_points: result.incorrect_points,
    improvement_suggestions: result.improvement_suggestions,
    ideal_answer: result.ideal_answer,
    overall_feedback: result.overall_feedback,
    feedback: result.overall_feedback,
    resumeConsistency: result.resume_consistency ?? "NOT_APPLICABLE",
  };
}
