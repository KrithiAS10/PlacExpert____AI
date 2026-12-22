"use client";

import { useState } from "react";
import { CheckCircle2, AlertTriangle, XCircle, Sparkles, BookOpen, ChevronDown, ChevronUp } from "lucide-react";
import type { EvaluationCriteria } from "@/lib/interview/evaluation-engine";

export interface CriteriaDisplayProps {
  score: number | null;
  grade?: string;
  isZeroScore?: boolean;
  isKeywordOnly?: boolean;
  evaluationSource?: "ai" | "deterministic_check" | "unavailable";
  criteria?: EvaluationCriteria | null;
  overallFeedback?: string;
  correctPoints?: string[];
  missingPoints?: string[];
  incorrectPoints?: string[];
  improvementSuggestions?: string[];
  idealAnswer?: string;
  compact?: boolean;
}

const CRITERIA_META: Array<{
  key: keyof EvaluationCriteria;
  label: string;
  weight: string;
}> = [
  { key: "technical_correctness", label: "Technical Correctness", weight: "30%" },
  { key: "conceptual_understanding", label: "Conceptual Understanding", weight: "25%" },
  { key: "relevance", label: "Relevance", weight: "20%" },
  { key: "explanation_and_reasoning", label: "Explanation & Reasoning", weight: "15%" },
  { key: "completeness", label: "Completeness", weight: "10%" },
];

function scoreBarColor(score: number): string {
  if (score >= 8) return "bg-emerald-400";
  if (score >= 6) return "bg-cyan-400";
  if (score >= 4) return "bg-amber-400";
  return "bg-rose-400";
}

function gradeBadgeClass(score: number | null): string {
  if (score === null) return "border-white/15 bg-white/5 text-neutral-400";
  if (score >= 8) return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  if (score >= 6) return "border-cyan-500/30 bg-cyan-500/10 text-cyan-300";
  if (score >= 4) return "border-amber-500/30 bg-amber-500/10 text-amber-300";
  return "border-rose-500/30 bg-rose-500/10 text-rose-300";
}

export function EvaluationCriteriaPanel({
  score,
  grade,
  isZeroScore,
  isKeywordOnly,
  evaluationSource,
  criteria,
  overallFeedback,
  correctPoints = [],
  missingPoints = [],
  incorrectPoints = [],
  improvementSuggestions = [],
  idealAnswer = "",
  compact = false,
}: CriteriaDisplayProps) {
  const [showIdeal, setShowIdeal] = useState(false);

  return (
    <div className="space-y-4">
      {/* Header score + grade */}
      {!compact && (
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div className="space-y-1">
            <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 block">
              Weighted Rubric Score
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              {grade && (
                <span className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border ${gradeBadgeClass(score)}`}>
                  {grade}
                </span>
              )}
              {evaluationSource === "ai" && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-white/10 bg-white/5 text-neutral-400">
                  AI Evaluated
                </span>
              )}
              {evaluationSource === "deterministic_check" && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-amber-500/20 bg-amber-500/10 text-amber-300">
                  Rule Guardrail
                </span>
              )}
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="font-serif text-3xl font-bold text-white">
              {score !== null ? score.toFixed(1) : "—"}
            </span>
            <span className="text-xs font-sans text-neutral-500"> / 10</span>
          </div>
        </div>
      )}

      {/* Alerts for zero / keyword-only */}
      {isZeroScore && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-950/20 text-xs text-rose-300 flex items-start gap-2">
          <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span><strong>Zero Score:</strong> No substantive technical explanation was provided.</span>
        </div>
      )}

      {isKeywordOnly && (
        <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-950/20 text-xs text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <span>
            <strong>Keyword-Only Answer Detected:</strong> Listing technical terms does not prove understanding. Explain how and why concepts work in complete sentences.
          </span>
        </div>
      )}

      {/* Overall feedback */}
      {overallFeedback && (
        <div className="space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
            Overall Feedback
          </span>
          <p className="text-xs text-neutral-200 leading-relaxed bg-black/30 p-3 rounded-xl border border-white/5">
            {overallFeedback}
          </p>
        </div>
      )}

      {/* 5 Weighted Criteria Breakdown */}
      {criteria && (
        <div className="space-y-2.5 pt-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 block">
            Criteria Breakdown (Weighted)
          </span>
          <div className="space-y-2">
            {CRITERIA_META.map(({ key, label, weight }) => {
              const item = criteria[key];
              if (!item) return null;
              const pct = Math.max(0, Math.min(100, (item.score / 10) * 100));
              return (
                <div key={key} className="rounded-lg border border-white/5 bg-white/[0.02] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-neutral-200 font-medium">
                      {label} <span className="text-neutral-500 font-mono text-[10px]">({weight})</span>
                    </span>
                    <span className="font-mono font-bold text-white shrink-0">
                      {item.score.toFixed(1)}/10
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/5 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${scoreBarColor(item.score)}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {!compact && item.feedback && (
                    <p className="text-[10px] text-neutral-400 leading-snug">{item.feedback}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Correct points */}
      {correctPoints.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" /> Correct Points
          </span>
          <ul className="text-xs text-neutral-300 space-y-1 pl-4 list-disc">
            {correctPoints.map((p, idx) => (
              <li key={idx}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Incorrect points */}
      {incorrectPoints.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5" /> Incorrect / Issues
          </span>
          <ul className="text-xs text-rose-200/90 space-y-1 pl-4 list-disc">
            {incorrectPoints.map((p, idx) => (
              <li key={idx}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Missing points */}
      {missingPoints.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" /> Missing Concepts
          </span>
          <ul className="text-xs text-neutral-300 space-y-1 pl-4 list-disc">
            {missingPoints.map((p, idx) => (
              <li key={idx}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Improvement suggestions */}
      {improvementSuggestions.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> Improvement Suggestions
          </span>
          <ul className="text-xs text-neutral-300 space-y-1 pl-4 list-disc">
            {improvementSuggestions.map((p, idx) => (
              <li key={idx}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Suggested Ideal Answer (expandable) */}
      {idealAnswer && (
        <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/[0.04] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowIdeal((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-2 text-[11px] font-mono uppercase tracking-wider text-cyan-300 hover:bg-cyan-500/10 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" /> Suggested Ideal Answer
            </span>
            {showIdeal ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showIdeal && (
            <div className="px-3 pb-3 pt-1 text-xs text-neutral-200 leading-relaxed border-t border-cyan-500/15">
              {idealAnswer}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
