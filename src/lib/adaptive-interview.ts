// src/lib/adaptive-interview.ts

import type { EvaluationCriteria, EvaluationSource } from "./interview/evaluation-engine";

export type InterviewLevel = "low" | "mid" | "high";

export interface ResumeProject {
  name: string;
  description: string;
  technologies: string[];
}

export interface ResumeProfile {
  rawText?: string;
  skills: string[];
  frameworks: string[];
  languages: string[];
  tools: string[];
  domains: string[];
  projects?: ResumeProject[];
  summary: string;
  experienceLevel: "Entry" | "Mid" | "Senior" | "Fresher";
}

export interface AdaptiveQuestion {
  question: string;
  topic: string;
  category?: "Technical" | "Project" | "Resume-Based";
  followUpOnNewTerm?: string;
  difficulty: InterviewLevel;
  strategy?: "harder_followup" | "missing_concept_probe" | "foundational_check" | "explain_keywords" | "new_term_followup" | "profile_baseline";
  reason?: string;
}

export interface GradeResult {
  score: number | null;
  grade?: string;
  evaluationSource?: EvaluationSource;
  isKeywordOnly?: boolean;
  criteria?: EvaluationCriteria | null;
  correct_points?: string[];
  missing_points?: string[];
  incorrect_points?: string[];
  improvement_suggestions?: string[];
  ideal_answer?: string;
  overall_feedback?: string;
  feedback: string;
  strengths?: string[];
  gaps?: string[];
  isZeroScore: boolean;
  resume_consistency?: "CONSISTENT" | "POTENTIAL_GAP" | "NOT_APPLICABLE";
  error?: string;
}

export interface InterviewRecord {
  id: string;
  question: string;
  topic: string;
  answer: string;
  score: number;
  grade?: string;
  criteria?: EvaluationCriteria | null;
  correct_points?: string[];
  missing_points?: string[];
  incorrect_points?: string[];
  improvement_suggestions?: string[];
  ideal_answer?: string;
  evaluationSource?: EvaluationSource;
  isKeywordOnly?: boolean;
  feedback: string;
  followUpTerm?: string;
  difficulty: InterviewLevel;
  timestamp: string;
}

export interface SessionSummary {
  averageScore: number;
  readinessPercent: number;
  readinessNote: string;
  totalQuestions: number;
  records: InterviewRecord[];
  strengths: string[];
  targetAreas: string[];
  level: InterviewLevel;
}

// Known common CS and tech keywords for term detection
export const COMMON_TECH_TERMS = [
  "react", "next.js", "nextjs", "vue", "angular", "svelte", "typescript", "javascript",
  "python", "django", "flask", "fastapi", "golang", "go", "rust", "c++", "c#", "java", "spring", "spring boot",
  "nodejs", "express", "nestjs", "graphql", "rest", "grpc", "websockets", "microservices",
  "docker", "kubernetes", "k8s", "terraform", "aws", "gcp", "azure", "ci/cd", "github actions",
  "postgresql", "postgres", "mysql", "mongodb", "redis", "cassandra", "dynamodb", "elasticsearch", "kafka", "rabbitmq",
  "prisma", "drizzle", "typeorm", "hibernate", "sql", "nosql", "acid", "cap theorem",
  "jwt", "oauth", "cors", "csrf", "sso", "ssl", "tls", "rate limiting", "load balancing",
  "redux", "zustand", "mobx", "tailwind", "styled-components", "sass", "webpack", "vite",
  "sharding", "replication", "caching", "cdn", "index", "b-tree", "bloom filter", "consistent hashing",
  "event-driven", "pub/sub", "cqrs", "event sourcing", "saga pattern", "concurrency", "multithreading", "async/await"
];

// Helper to extract newly introduced technical terms not in the resume skills
export function extractNewTechnicalTerms(answerText: string, knownResumeSkills: string[]): string[] {
  if (!answerText) return [];
  const lowerAnswer = answerText.toLowerCase();
  const normalizedKnown = new Set(
    knownResumeSkills.map((s) => s.toLowerCase().trim().replace(/[^a-z0-9]/g, ""))
  );

  const foundNewTerms: string[] = [];

  for (const term of COMMON_TECH_TERMS) {
    const cleanTerm = term.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!normalizedKnown.has(cleanTerm)) {
      const regex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      if (regex.test(lowerAnswer)) {
        foundNewTerms.push(term);
      }
    }
  }

  return Array.from(new Set(foundNewTerms));
}

// Fast heuristic fallback for resume parsing (also extracts projects cleanly)
export function parseResumeHeuristic(text: string): ResumeProfile {
  const lower = text.toLowerCase();
  const foundSkills: string[] = [];
  const foundLanguages: string[] = [];
  const foundFrameworks: string[] = [];
  const foundTools: string[] = [];
  const foundDomains: string[] = [];
  const foundProjects: ResumeProject[] = [];

  const languagesList = ["javascript", "typescript", "python", "java", "c++", "c#", "golang", "go", "rust", "php", "ruby", "sql", "html", "css"];
  const frameworksList = ["react", "next.js", "nextjs", "vue", "angular", "node.js", "nodejs", "express", "fastapi", "django", "flask", "spring boot", "tailwind", "redux"];
  const toolsList = ["docker", "kubernetes", "aws", "gcp", "azure", "git", "github", "linux", "postgresql", "postgres", "mongodb", "mysql", "redis", "prisma", "kafka"];
  const domainsList = ["full stack", "frontend", "backend", "machine learning", "data science", "devops", "cloud computing", "distributed systems", "cybersecurity", "mobile development"];

  const escapeRegExp = (string: string) => string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  languagesList.forEach((lang) => {
    if (new RegExp(`(^|[^a-zA-Z0-9+#])${escapeRegExp(lang)}($|[^a-zA-Z0-9+#])`, "i").test(lower)) {
      foundLanguages.push(lang);
      foundSkills.push(lang);
    }
  });

  frameworksList.forEach((fw) => {
    if (new RegExp(`(^|[^a-zA-Z0-9+#])${escapeRegExp(fw)}($|[^a-zA-Z0-9+#])`, "i").test(lower)) {
      foundFrameworks.push(fw);
      foundSkills.push(fw);
    }
  });

  toolsList.forEach((tool) => {
    if (new RegExp(`(^|[^a-zA-Z0-9+#])${escapeRegExp(tool)}($|[^a-zA-Z0-9+#])`, "i").test(lower)) {
      foundTools.push(tool);
      foundSkills.push(tool);
    }
  });

  domainsList.forEach((dom) => {
    if (lower.includes(dom)) {
      foundDomains.push(dom);
    }
  });

  // Extract projects section if present
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const projIdx = lines.findIndex((l) => /^projects?\s*:?/i.test(l));
  if (projIdx !== -1) {
    for (let i = projIdx + 1; i < Math.min(projIdx + 12, lines.length); i++) {
      const line = lines[i];
      if (/^(experience|education|skills|certifications|achievements|summary)\s*:?/i.test(line)) break;
      const cleaned = line.replace(/^\d+[\).\s-]+|^[-•*]\s*/, "").trim();
      if (cleaned.length < 6) continue;
      const [namePart, ...rest] = cleaned.split(/\s+[-–:]\s+/);
      const description = rest.join(" - ").trim();
      const projTech = Array.from(
        new Set(
          foundSkills.filter((s) =>
            new RegExp(`(^|[^a-zA-Z0-9+#])${escapeRegExp(s)}($|[^a-zA-Z0-9+#])`, "i").test(cleaned)
          )
        )
      );
      foundProjects.push({
        name: namePart.trim(),
        description: description || cleaned,
        technologies: projTech,
      });
    }
  }

  if (foundSkills.length === 0) {
    foundSkills.push("JavaScript", "React", "Node.js", "SQL", "Git");
    foundLanguages.push("JavaScript", "SQL");
    foundFrameworks.push("React", "Node.js");
  }

  let experienceLevel: ResumeProfile["experienceLevel"] = "Fresher";
  if (lower.includes("senior") || lower.includes("lead") || lower.includes("5+ years") || lower.includes("architect")) {
    experienceLevel = "Senior";
  } else if (lower.includes("mid-level") || lower.includes("3+ years") || lower.includes("2 years") || lower.includes("software engineer")) {
    experienceLevel = "Mid";
  } else if (lower.includes("junior") || lower.includes("intern") || lower.includes("entry")) {
    experienceLevel = "Entry";
  }

  const snippet = lines.slice(0, 3).join(". ");
  const summary = snippet.length > 30
    ? snippet
    : `Candidate profile specializing in ${foundDomains[0] || "Software Engineering"} with core competencies in ${foundSkills.slice(0, 4).join(", ")}.`;

  return {
    rawText: text,
    skills: Array.from(new Set(foundSkills)),
    frameworks: Array.from(new Set(foundFrameworks)),
    languages: Array.from(new Set(foundLanguages)),
    tools: Array.from(new Set(foundTools)),
    domains: foundDomains.length ? Array.from(new Set(foundDomains)) : ["Full Stack Development"],
    projects: foundProjects.slice(0, 6),
    summary,
    experienceLevel,
  };
}
