// src/app/api/mock-interview/generate-question/route.ts
import { NextResponse } from "next/server";
import {
  type ResumeProfile,
  type InterviewLevel,
  type AdaptiveQuestion,
  extractNewTechnicalTerms,
} from "@/lib/adaptive-interview";
import {
  callLLM,
  QUESTION_GENERATION_SYSTEM_PROMPT,
} from "@/lib/llm-service";

export const dynamic = "force-dynamic";

interface LastEvaluationSummary {
  score: number | null;
  grade?: string;
  isKeywordOnly?: boolean;
  correct_points?: string[];
  missing_points?: string[];
  incorrect_points?: string[];
}

interface GenerateQuestionRequest {
  resumeProfile: ResumeProfile;
  level: InterviewLevel;
  questionHistory: Array<{ question: string; topic: string }>;
  lastQuestion?: string;
  lastCandidateAnswer?: string;
  lastEvaluation?: LastEvaluationSummary;
  profilingContext?: {
    domainInterest?: string;
    preferredLang?: string;
    coreCsStrength?: string;
    weakAreas?: string[];
    targetCompany?: string;
    readinessLevel?: string;
  };
}

function chooseAdaptiveStrategy(
  lastEvaluation: LastEvaluationSummary | undefined,
  baseLevel: InterviewLevel,
  followUpTerm?: string
): { strategy: NonNullable<AdaptiveQuestion["strategy"]>; targetLevel: InterviewLevel; directive: string } {
  if (lastEvaluation?.isKeywordOnly) {
    return {
      strategy: "explain_keywords",
      targetLevel: baseLevel === "high" ? "mid" : "low",
      directive:
        "The candidate gave ONLY technical keywords without explaining anything. Ask them to explain the actual working principle or relationship between those terms in plain sentences.",
    };
  }

  if (typeof lastEvaluation?.score === "number") {
    if (lastEvaluation.score >= 7.5) {
      const harder: InterviewLevel = baseLevel === "low" ? "mid" : "high";
      return {
        strategy: followUpTerm ? "new_term_followup" : "harder_followup",
        targetLevel: harder,
        directive: followUpTerm
          ? `The candidate answered strongly (${lastEvaluation.score}/10) and introduced "${followUpTerm}". Ask a deeper follow-up on "${followUpTerm}" trade-offs, internals, or production edge cases.`
          : `The candidate answered strongly (${lastEvaluation.score}/10). Ask a MORE CHALLENGING follow-up testing deeper internals, scaling, architecture trade-offs, or edge cases.`,
      };
    }

    if (lastEvaluation.score >= 4.0) {
      const missing = lastEvaluation.missing_points?.slice(0, 2).join("; ");
      return {
        strategy: "missing_concept_probe",
        targetLevel: baseLevel,
        directive: missing
          ? `The candidate answered partially (${lastEvaluation.score}/10). Missing concepts: [${missing}]. Ask a focused follow-up question that explores one of these missing concepts without giving away the answer.`
          : `The candidate answered partially (${lastEvaluation.score}/10). Ask a follow-up that probes the practical mechanics or missing depth from their last answer.`,
      };
    }

    const wrong = lastEvaluation.incorrect_points?.slice(0, 2).join("; ");
    return {
      strategy: "foundational_check",
      targetLevel: "low",
      directive: wrong
        ? `The candidate's last answer was weak/incorrect (${lastEvaluation.score}/10). Issues: [${wrong}]. Ask a simpler foundational conceptual question to check their basic understanding before advancing.`
        : `The candidate's last answer was weak (${lastEvaluation.score}/10). Ask a simpler foundational question covering core concepts related to their resume stack.`,
    };
  }

  if (followUpTerm) {
    return {
      strategy: "new_term_followup",
      targetLevel: baseLevel,
      directive: `The candidate introduced the new technical term "${followUpTerm}" which was NOT in their resume. Follow up directly on "${followUpTerm}" at ${baseLevel} difficulty.`,
    };
  }

  return {
    strategy: "profile_baseline",
    targetLevel: baseLevel,
    directive:
      "Generate a resume-grounded question based on the candidate's actual projects, architecture decisions, or listed technical stack.",
  };
}

function isNearDuplicate(candidate: string, history: Array<{ question: string }>): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\w\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3);
  const candSet = new Set(norm(candidate));
  if (candSet.size === 0) return false;

  for (const h of history) {
    if (h.question.trim().toLowerCase() === candidate.trim().toLowerCase()) return true;
    const hWords = norm(h.question);
    if (hWords.length === 0) continue;
    const overlap = hWords.filter((w) => candSet.has(w)).length;
    const ratio = overlap / Math.min(candSet.size, hWords.length);
    if (ratio >= 0.78) return true;
  }
  return false;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as GenerateQuestionRequest;
    const {
      resumeProfile,
      level = "mid",
      questionHistory = [],
      lastQuestion,
      lastCandidateAnswer,
      lastEvaluation,
      profilingContext,
    } = body;

    if (!resumeProfile) {
      return NextResponse.json(
        { error: "Missing candidate resume context." },
        { status: 400 }
      );
    }

    const allKnownSkills = Array.from(
      new Set([
        ...(resumeProfile.skills || []),
        ...(resumeProfile.frameworks || []),
        ...(resumeProfile.languages || []),
        ...(resumeProfile.tools || []),
      ])
    );

    let followUpTerm: string | undefined = undefined;
    if (
      lastCandidateAnswer &&
      lastCandidateAnswer.trim().length > 10 &&
      !lastEvaluation?.isKeywordOnly
    ) {
      const detectedNew = extractNewTechnicalTerms(lastCandidateAnswer, allKnownSkills);
      if (detectedNew.length > 0) {
        const askedTopics = questionHistory.map((q) => q.topic.toLowerCase());
        const unasked = detectedNew.find(
          (t) => !askedTopics.some((at) => at.includes(t.toLowerCase()))
        );
        if (unasked) followUpTerm = unasked;
      }
    }

    const { strategy, targetLevel, directive } = chooseAdaptiveStrategy(
      lastEvaluation,
      level,
      followUpTerm
    );

    const projectDetails = resumeProfile.projects?.length
      ? resumeProfile.projects
          .slice(0, 4)
          .map(
            (p) =>
              `- ${p.name}${p.technologies?.length ? ` [${p.technologies.join(", ")}]` : ""}: ${p.description}`
          )
          .join("\n")
      : "Extract projects from the summary/raw resume text below if present.";

    const profilingSnippet = profilingContext
      ? `
Candidate Profiling Context:
- Target Domain Track: ${profilingContext.domainInterest || "General"}
- Preferred Programming Language: ${profilingContext.preferredLang || "Any"}
- Core CS Strength: ${profilingContext.coreCsStrength || "General CS"}
- Diagnostic Weak Areas: ${profilingContext.weakAreas?.join(", ") || "None"}
- Target Company: ${profilingContext.targetCompany || "Product-based"}
- Readiness Level: ${profilingContext.readinessLevel || level}
`
      : "";

    const systemPrompt = QUESTION_GENERATION_SYSTEM_PROMPT.replace("{level}", targetLevel);
    const userPrompt = `
Candidate Resume Profile:
- Skills & Tools: ${allKnownSkills.join(", ")}
- Projects:
${projectDetails}
- Summary: ${resumeProfile.summary || "General software engineer"}
- Experience Level: ${resumeProfile.experienceLevel || "Entry"}
${profilingSnippet}

Previously asked questions (DO NOT repeat or rephrase any of these):
${
  questionHistory.length > 0
    ? questionHistory.map((q, i) => `${i + 1}. [${q.topic}] ${q.question}`).join("\n")
    : "None yet."
}

${
  lastCandidateAnswer
    ? `Candidate's previous answer to "${lastQuestion || "the previous question"}":\n"${lastCandidateAnswer.slice(0, 500)}"\n`
    : ""
}
${
  lastEvaluation && lastEvaluation.score !== null
    ? `Previous Evaluation: Score ${lastEvaluation.score}/10 (${lastEvaluation.grade || "Graded"}) | Keyword-only: ${Boolean(lastEvaluation.isKeywordOnly)}
Missing points: ${lastEvaluation.missing_points?.join("; ") || "None"}
Incorrect points: ${lastEvaluation.incorrect_points?.join("; ") || "None"}\n`
    : ""
}
Adaptive Instruction (${strategy}):
${directive}
${
  strategy === "profile_baseline" &&
  profilingContext?.weakAreas &&
  profilingContext.weakAreas.length > 0 &&
  questionHistory.length === 2
    ? `Also prioritize testing one of their declared weak areas: [${profilingContext.weakAreas.join(", ")}].`
    : ""
}

Generate ONE next question as valid JSON:
{"question": "...", "topic": "...", "category": "Technical|Project|Resume-Based", "reason": "..."}`;

    const llmRes = await callLLM(systemPrompt, userPrompt, {
      temperature: 0.45,
      timeoutMs: 10000,
    });

    if (
      llmRes.json &&
      llmRes.json.question &&
      llmRes.json.topic &&
      !isNearDuplicate(llmRes.json.question, questionHistory)
    ) {
      const generated: AdaptiveQuestion = {
        question: llmRes.json.question,
        topic: llmRes.json.topic,
        category:
          llmRes.json.category === "Project" || llmRes.json.category === "Resume-Based"
            ? llmRes.json.category
            : "Technical",
        followUpOnNewTerm: followUpTerm,
        difficulty: targetLevel,
        strategy,
        reason: typeof llmRes.json.reason === "string" ? llmRes.json.reason : directive,
      };
      return NextResponse.json(generated);
    }

    // Fallback deterministic generator grounded in resume + adaptive strategy
    const fallback = generateFallbackQuestion(
      resumeProfile,
      targetLevel,
      questionHistory,
      followUpTerm,
      lastEvaluation,
      lastCandidateAnswer,
      strategy,
      profilingContext
    );

    return NextResponse.json(fallback);
  } catch (error: any) {
    console.error("Question generation error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to generate question." },
      { status: 500 }
    );
  }
}

function generateFallbackQuestion(
  profile: ResumeProfile,
  level: InterviewLevel,
  history: Array<{ question: string; topic: string }>,
  followUpTerm?: string,
  lastEvaluation?: LastEvaluationSummary,
  lastAnswer?: string,
  strategy: NonNullable<AdaptiveQuestion["strategy"]> = "profile_baseline",
  profilingContext?: GenerateQuestionRequest["profilingContext"]
): AdaptiveQuestion {
  if (strategy === "explain_keywords" && lastAnswer) {
    const terms = lastAnswer
      .split(/[,;\n|]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .slice(0, 3)
      .join(" and ");
    return {
      question: `In your previous response you listed terms like ${terms || "several technologies"} without explaining them. Pick one and explain in complete sentences how it actually works and what problem it solves.`,
      topic: "Conceptual Clarification",
      category: "Technical",
      difficulty: level,
      strategy,
      reason: "Candidate submitted a keyword-only list; probing for actual explanation.",
    };
  }

  if (strategy === "missing_concept_probe" && lastEvaluation?.missing_points?.length) {
    const missing = lastEvaluation.missing_points[0];
    return {
      question: `Building on your last answer, could you specifically explain: ${missing}?`,
      topic: "Follow-up Clarification",
      category: "Technical",
      difficulty: level,
      strategy,
      reason: "Probing missing concept from the previous evaluation.",
    };
  }

  if (followUpTerm) {
    const term = followUpTerm.charAt(0).toUpperCase() + followUpTerm.slice(1);
    const q =
      level === "low"
        ? `You mentioned ${term} in your previous answer. What is ${term}, and when would you choose to use it?`
        : level === "mid"
        ? `In your last response you brought up ${term}. How did you integrate ${term} in a project, and what specific problem did it solve?`
        : `You referenced ${term}. Can you explain its internal architecture, scaling trade-offs, and failure modes in production?`;
    return {
      question: q,
      topic: `${term} (Follow-up)`,
      category: "Technical",
      followUpOnNewTerm: followUpTerm,
      difficulty: level,
      strategy: "new_term_followup",
      reason: `Following up on candidate-introduced term: ${term}`,
    };
  }

  const pool = getQuestionPoolForProfile(profile, level, profilingContext);
  const available = pool.filter((q) => !isNearDuplicate(q.question, history));

  if (available.length > 0) {
    return {
      ...available[0],
      strategy,
      reason: "Selected from resume-matched question pool without repetition.",
    };
  }

  return {
    question:
      level === "high"
        ? "How do you design a high-throughput, fault-tolerant distributed API with strict consistency and rollback guarantees?"
        : level === "mid"
        ? "Walk me through how you optimize a slow database query from identifying the bottleneck to verifying the fix."
        : "Explain how HTTP requests and responses work between a frontend client, a backend server, and a database.",
    topic: "System Architecture & CS Fundamentals",
    category: "Technical",
    difficulty: level,
    strategy,
    reason: "Fallback fundamental question after exhausting pool.",
  };
}

function getQuestionPoolForProfile(
  profile: ResumeProfile,
  level: InterviewLevel,
  profilingContext?: GenerateQuestionRequest["profilingContext"]
): AdaptiveQuestion[] {
  const skills = [
    ...(profile.skills || []),
    ...(profile.frameworks || []),
    ...(profile.languages || []),
    ...(profile.tools || []),
  ].map((s) => s.toLowerCase());

  const domain = (profilingContext?.domainInterest || "").toLowerCase();
  const lang = (profilingContext?.preferredLang || "").toLowerCase();
  const weakAreas = (profilingContext?.weakAreas || []).map((w) => w.toLowerCase());

  const questions: AdaptiveQuestion[] = [];

  const addQ = (
    topic: string,
    lowQ: string,
    midQ: string,
    highQ: string,
    category: AdaptiveQuestion["category"] = "Technical"
  ) => {
    if (level === "low") questions.push({ question: lowQ, topic, category, difficulty: "low" });
    if (level === "mid") questions.push({ question: midQ, topic, category, difficulty: "mid" });
    if (level === "high") questions.push({ question: highQ, topic, category, difficulty: "high" });
  };

  // 1. Project-based questions directly referencing candidate's actual resume projects
  if (profile.projects && profile.projects.length > 0) {
    for (const proj of profile.projects.slice(0, 3)) {
      const tech = proj.technologies?.length ? proj.technologies.join(", ") : "your chosen stack";
      addQ(
        `Project: ${proj.name}`,
        `Walk me through your project "${proj.name}". What problem does it solve and what was your personal contribution?`,
        `In your project "${proj.name}", why did you choose ${tech}, how do the components interact, and what was the toughest technical challenge you solved?`,
        `If "${proj.name}" had to handle 100x more traffic and concurrent writes tomorrow, what architectural bottlenecks would break first and how would you redesign it?`,
        "Project"
      );
    }
  }

  // 2. Next.js / React specific (commonly listed on full-stack resumes)
  if (skills.some((s) => s.includes("next"))) {
    addQ(
      "Next.js Architecture",
      "Explain how routing works in Next.js using the App Router.",
      "Explain the difference between Server Components and Client Components in Next.js, and when you would choose each.",
      "How does React Server Component streaming, caching, and hydration work in Next.js App Router, and what trade-offs exist between SSR, SSG, and ISR?"
    );
  }

  // 3. Language-specific questions (from profiling)
  if (lang.includes("java") && !lang.includes("script")) {
    addQ(
      "Java Core & Concurrency",
      "What is the difference between JVM, JRE, and JDK, and how does Garbage Collection work in Java?",
      "Explain when you would use HashMap vs ConcurrentHashMap in multi-threaded Java code.",
      "Explain the Java Memory Model, volatile semantics, and synchronization monitor locks."
    );
  } else if (lang.includes("c++") || lang.includes("cpp")) {
    addQ(
      "C++ Memory & Architecture",
      "Explain pointers vs references and how dynamic memory allocation works in C++.",
      "What is RAII in C++, and how do unique_ptr and shared_ptr prevent memory leaks?",
      "Explain vtables, move semantics, and cache locality trade-offs in C++."
    );
  } else if (lang.includes("python")) {
    addQ(
      "Python Internals",
      "What is the difference between a list and a tuple in Python, and when should you use each?",
      "How do Python generators and decorators work, and how do they help with memory or code reuse?",
      "Explain the Global Interpreter Lock (GIL) and when to prefer multiprocessing over multithreading."
    );
  }

  // 4. Domain-specific questions
  if (domain.includes("data") || domain.includes("machine") || domain.includes("ai")) {
    addQ(
      "Data Science & ML",
      "What is the difference between supervised and unsupervised learning, and what causes overfitting?",
      "How do you handle class imbalance and prevent data leakage in an ML training pipeline?",
      "Explain bias-variance trade-off and how L1 vs L2 regularization change model weights."
    );
  }

  if (domain.includes("mobile") || domain.includes("android")) {
    addQ(
      "Mobile Development",
      "Explain the lifecycle of a mobile screen/activity when an app moves to the background.",
      "How do you handle async API calls, caching, and offline persistence in mobile apps?",
      "How do you diagnose and optimize mobile app startup time and UI thread jank?"
    );
  }

  if (domain.includes("cyber") || domain.includes("security")) {
    addQ(
      "Application Security",
      "What is the difference between authentication and authorization?",
      "Explain how SQL Injection, XSS, and CSRF attacks work and how to prevent each one.",
      "Compare session cookies vs JWT authentication and explain token revocation trade-offs."
    );
  }

  if (domain.includes("cloud") || domain.includes("devops") || skills.some((s) => s.includes("docker") || s.includes("aws"))) {
    addQ(
      "Cloud & DevOps",
      "What is the difference between a Docker container and a Virtual Machine?",
      "How would you design a zero-downtime CI/CD deployment pipeline with rollback support?",
      "Compare blue-green vs canary deployments and explain how you handle secrets and distributed config."
    );
  }

  if (domain.includes("web") || domain.includes("full stack") || skills.some((s) => s.includes("react"))) {
    addQ(
      "React Rendering",
      "What is the Virtual DOM in React and why does React use keys when rendering lists?",
      "How would you prevent unnecessary re-renders in a deeply nested React component tree?",
      "How does React Fiber scheduling and reconciliation prioritize urgent vs transition updates?"
    );
    addQ(
      "Node.js & Backend APIs",
      "Explain how the Node.js event loop processes async operations.",
      "How would you design a rate-limiter middleware in Node.js for multiple server instances?",
      "Compare Worker Threads vs Cluster mode in Node.js for CPU-bound vs I/O-bound workloads."
    );
  }

  // 5. Weak area remediation
  if (weakAreas.includes("os") || weakAreas.includes("operating systems")) {
    addQ(
      "Operating Systems",
      "What is a deadlock and what are the four Coffman conditions?",
      "Explain the difference between a Process and a Thread and what happens during a context switch.",
      "How do paging, page faults, and the TLB work together in virtual memory?"
    );
  }
  if (weakAreas.includes("dbms") || weakAreas.includes("database")) {
    addQ(
      "Database Management",
      "Explain 1NF, 2NF, and 3NF database normalization with a concrete example.",
      "What are ACID properties, and how do isolation levels prevent dirty reads vs phantom reads?",
      "Explain how B+ Tree indexes speed up range queries and the write amplification trade-off."
    );
  }
  if (weakAreas.includes("cn") || weakAreas.includes("networking")) {
    addQ(
      "Computer Networks",
      "Explain the TCP 3-way handshake and why TCP uses it.",
      "Compare TCP and UDP and give concrete scenarios where each is preferred.",
      "Trace step by step what happens from typing a URL in a browser until the page renders."
    );
  }

  // 6. DSA fallback
  addQ(
    "Data Structures & Algorithms",
    "Compare Arrays and Linked Lists in terms of memory layout and time complexity for lookup and insertion.",
    "Which data structure and algorithm would you use to find the top K most frequent elements in a stream?",
    "Explain when Dynamic Programming applies over Divide and Conquer, using an example like Knapsack or LCS."
  );

  return questions;
}
