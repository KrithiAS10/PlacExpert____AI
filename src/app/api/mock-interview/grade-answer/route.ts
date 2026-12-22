// src/app/api/mock-interview/grade-answer/route.ts
import { NextResponse } from "next/server";
import {
  type GradeResult,
  type InterviewLevel,
  type ResumeProfile,
} from "@/lib/adaptive-interview";
import { evaluateInterviewAnswer } from "@/lib/interview/evaluation-engine";

export const dynamic = "force-dynamic";

interface GradeAnswerRequest {
  question: string;
  topic?: string;
  category?: string;
  level?: InterviewLevel;
  answer: string;
  resumeProfile?: ResumeProfile;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as GradeAnswerRequest;
    const {
      question,
      topic = "General CS",
      category = "Technical",
      level = "mid",
      answer,
      resumeProfile,
    } = body;

    if (!question || !question.trim()) {
      return NextResponse.json(
        { error: "Question is required for evaluation." },
        { status: 400 }
      );
    }

    const evaluation = await evaluateInterviewAnswer({
      question,
      topic,
      category,
      difficulty: level,
      answer: answer || "",
      resumeContext: resumeProfile
        ? {
            skills: resumeProfile.skills,
            frameworks: resumeProfile.frameworks,
            languages: resumeProfile.languages,
            tools: resumeProfile.tools,
            projects: resumeProfile.projects,
            experienceSummary: resumeProfile.summary,
          }
        : undefined,
    });

    // If the AI provider failed on a substantive answer, do NOT return a fabricated score.
    if (evaluation.evaluationSource === "unavailable") {
      const unavailableResult: GradeResult = {
        score: null,
        grade: "Unavailable",
        evaluationSource: "unavailable",
        isZeroScore: false,
        isKeywordOnly: false,
        criteria: null,
        correct_points: [],
        missing_points: [],
        incorrect_points: [],
        improvement_suggestions: evaluation.improvement_suggestions,
        ideal_answer: "",
        overall_feedback: evaluation.overall_feedback,
        feedback: evaluation.overall_feedback,
        strengths: [],
        gaps: [],
        resume_consistency: "NOT_APPLICABLE",
        error: evaluation.error || "AI evaluation provider unavailable.",
      };
      return NextResponse.json(unavailableResult, { status: 503 });
    }

    const result: GradeResult = {
      score: evaluation.score,
      grade: evaluation.grade,
      evaluationSource: evaluation.evaluationSource,
      isZeroScore: evaluation.isZeroScore,
      isKeywordOnly: evaluation.isKeywordOnly,
      criteria: evaluation.criteria,
      correct_points: evaluation.correct_points,
      missing_points: evaluation.missing_points,
      incorrect_points: evaluation.incorrect_points,
      improvement_suggestions: evaluation.improvement_suggestions,
      ideal_answer: evaluation.ideal_answer,
      overall_feedback: evaluation.overall_feedback,
      // Backward-compatible fields consumed by existing UI/history views
      feedback: evaluation.overall_feedback,
      strengths: evaluation.correct_points,
      gaps: [...evaluation.incorrect_points, ...evaluation.missing_points].slice(0, 6),
      resume_consistency: evaluation.resume_consistency,
    };

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("Grading error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to grade answer." },
      { status: 500 }
    );
  }
}
