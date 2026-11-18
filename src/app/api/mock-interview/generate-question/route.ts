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

interface GenerateQuestionRequest {
  resumeProfile: ResumeProfile;
  level: InterviewLevel;
  questionHistory: Array<{ question: string; topic: string }>;
  lastQuestion?: string;
  lastCandidateAnswer?: string;
  profilingContext?: {
    domainInterest?: string;
    preferredLang?: string;
    coreCsStrength?: string;
    weakAreas?: string[];
    targetCompany?: string;
    readinessLevel?: string;
  };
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
      profilingContext,
    } = body;

    if (!resumeProfile) {
      return NextResponse.json(
        { error: "Missing candidate resume context." },
        { status: 400 }
      );
    }

    // Check for newly introduced technical terms
    const allKnownSkills = [
      ...(resumeProfile.skills || []),
      ...(resumeProfile.frameworks || []),
      ...(resumeProfile.languages || []),
      ...(resumeProfile.tools || []),
    ];

    let followUpTerm: string | undefined = undefined;
    if (lastCandidateAnswer && lastCandidateAnswer.trim().length > 10) {
      const detectedNew = extractNewTechnicalTerms(lastCandidateAnswer, allKnownSkills);
      if (detectedNew.length > 0) {
        // Pick the first new term not already heavily questioned
        const askedTopics = questionHistory.map((q) => q.topic.toLowerCase());
        const unasked = detectedNew.find(
          (t) => !askedTopics.some((at) => at.includes(t.toLowerCase()))
        );
        if (unasked) {
          followUpTerm = unasked;
        }
      }
    }

    // Build profiling context instructions
    const profilingSnippet = profilingContext ? `
Candidate Profiling Context (from Diagnostic Assessment):
- Target Domain Track: ${profilingContext.domainInterest || "General"}
- Preferred Programming Language: ${profilingContext.preferredLang || "Any"}
- Core CS Strength: ${profilingContext.coreCsStrength || "General CS"}
- Diagnostic Weak Areas (Needs Remediation): ${profilingContext.weakAreas?.join(", ") || "None"}
- Target Company: ${profilingContext.targetCompany || "Product-based"}
- Readiness Level: ${profilingContext.readinessLevel || level}
` : "";

    // Build LLM prompt
    const systemPrompt = QUESTION_GENERATION_SYSTEM_PROMPT.replace("{level}", level);
    const userPrompt = `
Candidate Profile:
- Skills & Tools: ${allKnownSkills.join(", ")}
- Projects / Summary: ${resumeProfile.summary || "General software engineer"}
- Experience Level: ${resumeProfile.experienceLevel || "Entry"}
- Target Difficulty Level: ${level}
${profilingSnippet}

Previously asked questions:
${questionHistory.length > 0 ? questionHistory.map((q, i) => `${i + 1}. [${q.topic}] ${q.question}`).join("\n") : "None yet."}

${
  lastCandidateAnswer
    ? `Candidate's previous response to "${lastQuestion || "the previous question"}":\n"${lastCandidateAnswer}"\n`
    : ""
}
${
  followUpTerm
    ? `NOTE: The candidate introduced the new technical term/technology "${followUpTerm}" in their latest answer, which was NOT in their resume. Follow up directly on "${followUpTerm}" at ${level} difficulty!`
    : profilingContext?.weakAreas && profilingContext.weakAreas.length > 0 && questionHistory.length === 2
    ? `NOTE: The student's diagnostic profiling indicated weak areas in [${profilingContext.weakAreas.join(", ")}]. Formulate a targeted conceptual question to evaluate and remediate this diagnostic gap at ${level} difficulty.`
    : "Generate a new question based on the candidate's profiled domain and technical stack."
}

Generate the next question now as JSON:
{"question": "...", "topic": "..."}
`;

    const llmRes = await callLLM(systemPrompt, userPrompt);

    if (llmRes.json && llmRes.json.question && llmRes.json.topic) {
      const generated: AdaptiveQuestion = {
        question: llmRes.json.question,
        topic: llmRes.json.topic,
        followUpOnNewTerm: followUpTerm,
        difficulty: level,
      };
      return NextResponse.json(generated);
    }

    // Fallback deterministic generator
    const fallback = generateFallbackQuestion(
      resumeProfile,
      level,
      questionHistory,
      followUpTerm,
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
  profilingContext?: GenerateQuestionRequest["profilingContext"]
): AdaptiveQuestion {
  const askedQuestions = new Set(history.map((h) => h.question));

  if (followUpTerm) {
    const term = followUpTerm.charAt(0).toUpperCase() + followUpTerm.slice(1);
    if (level === "low") {
      return {
        question: `You mentioned ${term} in your previous answer. Can you define what ${term} is, its primary purpose, and when you would choose to use it?`,
        topic: `${term} (Candidate-Introduced)`,
        followUpOnNewTerm: followUpTerm,
        difficulty: level,
      };
    } else if (level === "mid") {
      return {
        question: `In your last response you brought up ${term}. How have you practically integrated or configured ${term} in a project, and what specific problem did it solve?`,
        topic: `${term} (Candidate-Introduced)`,
        followUpOnNewTerm: followUpTerm,
        difficulty: level,
      };
    } else {
      return {
        question: `You referenced ${term}. Can you discuss the underlying architecture, concurrency/scaling trade-offs, and failure modes when deploying ${term} in production?`,
        topic: `${term} (Candidate-Introduced)`,
        followUpOnNewTerm: followUpTerm,
        difficulty: level,
      };
    }
  }

  const pool = getQuestionPoolForProfile(profile, level, profilingContext);
  const available = pool.filter((q) => !askedQuestions.has(q.question));

  if (available.length > 0) {
    return available[Math.floor(Math.random() * available.length)];
  }

  // Final fallback
  return {
    question:
      level === "high"
        ? "How do you design a high-throughput, fault-tolerant distributed system with strict consistency requirements?"
        : level === "mid"
        ? "Walk me through how you optimize database queries and handle indexing in a production application."
        : "Can you explain the core fundamentals of RESTful API design and status code conventions?",
    topic: "System Architecture & CS Fundamentals",
    difficulty: level,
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
  ].map((s) => s.toLowerCase());

  const domain = (profilingContext?.domainInterest || "").toLowerCase();
  const lang = (profilingContext?.preferredLang || "").toLowerCase();
  const weakAreas = (profilingContext?.weakAreas || []).map((w) => w.toLowerCase());

  const questions: AdaptiveQuestion[] = [];

  const addQ = (topic: string, lowQ: string, midQ: string, highQ: string) => {
    if (level === "low") questions.push({ question: lowQ, topic, difficulty: "low" });
    if (level === "mid") questions.push({ question: midQ, topic, difficulty: "mid" });
    if (level === "high") questions.push({ question: highQ, topic, difficulty: "high" });
  };

  // 1. Language Specific Questions (from profiling)
  if (lang.includes("java") && !lang.includes("script")) {
    addQ(
      "Java Core & Concurrency",
      "What is the difference between JVM, JRE, and JDK, and how does Garbage Collection work in Java?",
      "Explain the Java Collections Framework hierarchy. When would you use a HashMap vs ConcurrentHashMap in multi-threaded code?",
      "Explain Java memory model, volatile keyword semantics, class loader mechanisms, and synchronization monitor locks."
    );
  } else if (lang.includes("c++") || lang.includes("cpp")) {
    addQ(
      "C++ Architecture & Memory",
      "Explain pointers, references, and how dynamic memory allocation works in C++ using new and delete.",
      "What is RAII (Resource Acquisition Is Initialization) in C++, and how do unique_ptr and shared_ptr prevent memory leaks?",
      "Explain virtual tables (vtable), move semantics (rvalue references), memory alignment, and cache-friendly data structures."
    );
  } else if (lang.includes("python")) {
    addQ(
      "Python Internals",
      "What is the difference between a list and a tuple in Python, and how does dictionary hashing work?",
      "What are Python generators and decorators, and how do they manage memory and execution flow in production scripts?",
      "Explain the Global Interpreter Lock (GIL), its impact on multithreading vs multiprocessing, and memory management via reference counting."
    );
  }

  // 2. Domain Specific Questions
  if (domain.includes("data") || domain.includes("machine") || domain.includes("ai")) {
    addQ(
      "Data Science & ML Engineering",
      "What is the difference between supervised and unsupervised learning, and what is overfitting?",
      "How do you handle class imbalance and missing data in a machine learning pipeline before training?",
      "Explain bias-variance trade-off, gradient descent optimization, regularization (L1/L2), and how you prevent data leakage."
    );
  }

  if (domain.includes("mobile") || domain.includes("android")) {
    addQ(
      "Mobile App Development",
      "Explain the lifecycle of a mobile application and how state changes are handled when an app goes to the background.",
      "How do you manage asynchronous network calls, image caching, and offline data persistence in mobile applications?",
      "Describe how you handle app startup performance, thread pooling for UI vs background tasks, and battery efficiency."
    );
  }

  if (domain.includes("cyber") || domain.includes("security")) {
    addQ(
      "Cybersecurity & Application Security",
      "What is the difference between authentication and authorization, and how does HTTPS encrypt communications?",
      "Explain how SQL Injection, Cross-Site Scripting (XSS), and CSRF attacks work, and how to mitigate them in web applications.",
      "Explain OAuth 2.0 and JWT token architecture, public key cryptography, zero-trust network design, and secure session management."
    );
  }

  if (domain.includes("cloud") || domain.includes("devops") || skills.some((s) => s.includes("docker") || s.includes("aws"))) {
    addQ(
      "Cloud & DevOps Architecture",
      "What is the difference between a Docker container and a Virtual Machine?",
      "How would you architect a zero-downtime CI/CD deployment pipeline with automated rollbacks on AWS/Kubernetes?",
      "Describe how you design multi-region disaster recovery, blue-green deployments, and distributed secret management under high load."
    );
  }

  if (domain.includes("web") || domain.includes("full stack") || skills.some((s) => s.includes("react") || s.includes("next"))) {
    addQ(
      "Frontend & React Architecture",
      "What is the Virtual DOM in React, and how does reconciliation work compared to direct DOM manipulation?",
      "In React/Next.js, how would you prevent unnecessary re-renders in a deeply nested component tree handling live data?",
      "Explain the internal mechanics of React Server Components (RSC) vs Client Components and how SSR streaming serialization is handled."
    );
    addQ(
      "Node.js Backend & API Design",
      "Explain how the Node.js event loop works, including the call stack, microtask queue, and macrotask queue.",
      "How would you design a rate-limiter middleware in Node.js/Express for multi-instance deployments?",
      "How does Node.js handle CPU-bound vs I/O-bound bottlenecks at scale, and what are the trade-offs between Worker Threads and Cluster mode?"
    );
  }

  // 3. Diagnostic Weak Area Questions (remediation from profiling)
  if (weakAreas.includes("os") || weakAreas.includes("operating systems")) {
    addQ(
      "Operating Systems (Remediation)",
      "What is a deadlock in an operating system, and what are the four Coffman conditions required for it to occur?",
      "Explain the difference between a Process and a Thread, and what happens during a CPU context switch.",
      "How does Virtual Memory with Paging work? Explain page faults, the Translation Lookaside Buffer (TLB), and thrashing."
    );
  }

  if (weakAreas.includes("dbms") || weakAreas.includes("database")) {
    addQ(
      "Database Management (Remediation)",
      "What is database normalization? Explain 1NF, 2NF, and 3NF with simple examples.",
      "What are ACID properties in database transactions? Explain how isolation levels protect against dirty reads and phantom reads.",
      "Explain B+ Tree indexing mechanics, query optimization with EXPLAIN, and trade-offs between clustered and non-clustered indexes."
    );
  }

  if (weakAreas.includes("cn") || weakAreas.includes("networking")) {
    addQ(
      "Computer Networks (Remediation)",
      "Explain the TCP 3-way handshake process for establishing a connection and 4-way handshake for termination.",
      "What is the difference between TCP and UDP? Give real-world examples where UDP is preferred over TCP.",
      "Explain the OSI 7-layer model and step-by-step what happens when you type a URL into a browser and press Enter."
    );
  }

  // 4. Default DSA Questions
  addQ(
    "Data Structures & Algorithms",
    "What is the difference between an Array and a Linked List in terms of memory layout and time complexity for search and insertion?",
    "Given a stream of real-time events, what data structure and algorithm would you use to maintain the top K most frequent elements efficiently?",
    "Explain how Dynamic Programming differs from Divide and Conquer, with examples like Knapsack or Longest Common Subsequence."
  );

  return questions;
}
