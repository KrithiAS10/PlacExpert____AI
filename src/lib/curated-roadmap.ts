// src/lib/curated-roadmap.ts
// Fast, deterministic roadmap generator using verified curated blueprint roadmaps.
// Used when Gemini API is slow, offline, or as instant high-reliability generation.

import { ROLE_ROADMAPS } from "../../backend/constants/roadmaps.js";

export interface CuratedRoadmapParams {
  role: string;
  readiness: string;
  domain: string;
  preferredLang: string;
  placementTimeline: string;
  dailyStudyTime: string;
  weakAreas: string[];
  targetCompany: string;
  coreStrength?: string;
}

export interface GeneratedRoadmapOutput {
  title: string;
  description: string;
  total_days: number;
  phases: Array<{
    name: string;
    focus: string;
    order: number;
  }>;
  tasks: Array<{
    day: number;
    title: string;
    type: string;
    phase: string;
    resource_name: string;
    resource_url: string;
  }>;
}

export function buildCuratedRoadmap(params: CuratedRoadmapParams): GeneratedRoadmapOutput {
  const roleName = resolveMatchingRole(params.role, params.domain, params.preferredLang);
  const rawTasks = (ROLE_ROADMAPS as Record<string, any[]>)[roleName] ||
    (ROLE_ROADMAPS as Record<string, any[]>)["Full Stack Developer"] ||
    (ROLE_ROADMAPS as Record<string, any[]>)["Software Engineer"] || [];

  const totalDays = Math.min(Math.max(rawTasks.length, 30), 45);
  const phase1End = Math.round(totalDays * 0.33); // e.g. Day 15
  const phase2End = Math.round(totalDays * 0.66); // e.g. Day 30

  const phase1Name = "Phase 1: Foundation & Basics";
  const phase2Name = "Phase 2: Deep Dive & Practice";
  const phase3Name = "Phase 3: Mock Tests & Interview Prep";

  const phases = [
    {
      name: phase1Name,
      focus: `Core programming syntax in ${params.preferredLang || "preferred language"}, foundational algorithms, and development environment setup.`,
      order: 1,
    },
    {
      name: phase2Name,
      focus: `Advanced ${params.domain} frameworks, core CS concepts (DBMS, OS, CN), and targeted remediation for ${params.weakAreas.length ? params.weakAreas.join(", ") : "core subjects"}.`,
      order: 2,
    },
    {
      name: phase3Name,
      focus: `System design, company-specific questions for ${params.targetCompany || "Product companies"}, mock interview practice, and placement revision.`,
      order: 3,
    },
  ];

  const tasks = rawTasks.slice(0, totalDays).map((t, index) => {
    const day = index + 1;
    let phase = phase1Name;
    if (day > phase2End) {
      phase = phase3Name;
    } else if (day > phase1End) {
      phase = phase2Name;
    }

    let type = "TOPIC";
    const titleLower = (t.title || "").toLowerCase();
    if (titleLower.includes("dsa:") || titleLower.includes("problem") || titleLower.includes("search") || titleLower.includes("trees") || titleLower.includes("graphs")) {
      type = "PROBLEM";
    } else if (titleLower.includes("project") || titleLower.includes("build") || titleLower.includes("tracker")) {
      type = "PROJECT";
    } else if (titleLower.includes("interview") || titleLower.includes("mock") || titleLower.includes("review")) {
      type = "MOCK";
    } else if (titleLower.includes("aptitude")) {
      type = "TOPIC";
    }

    return {
      day,
      title: t.title,
      type,
      phase,
      resource_name: t.resourceName || "Explore Resource",
      resource_url: t.resourceLink || "https://www.geeksforgeeks.org",
    };
  });

  return {
    title: `${totalDays}-Day ${params.role} Placement Roadmap`,
    description: `A personalized ${totalDays}-day preparation track for ${params.readiness} level targeting ${params.role} roles at ${params.targetCompany || "leading tech companies"}.`,
    total_days: totalDays,
    phases,
    tasks,
  };
}

function resolveMatchingRole(role: string, domain: string, lang = ""): string {
  const r = (role || "").toLowerCase();
  const d = (domain || "").toLowerCase();
  const l = (lang || "").toLowerCase();

  const allRoles = Object.keys(ROLE_ROADMAPS);

  // Exact match
  const exact = allRoles.find((roleKey) => roleKey.toLowerCase() === r);
  if (exact) return exact;

  if (d.includes("full stack") || d.includes("fullstack")) {
    if (l.includes("python")) return "Python Fullstack Developer";
    if (l.includes("java")) return "Java Fullstack Developer";
    return "Full Stack Developer";
  }

  if (d.includes("web")) {
    if (l.includes("react") || l.includes("front")) return "Frontend Developer";
    if (l.includes("node") || l.includes("back")) return "Backend Developer";
    return "Web Developer";
  }

  if (d.includes("data") || d.includes("machine") || d.includes("ai")) {
    if (l.includes("python")) return "AI & Data Scientist";
    return "ML Engineer";
  }

  if (d.includes("cloud") || d.includes("devops")) {
    return "Cloud Engineer";
  }

  if (d.includes("mobile") || d.includes("android")) {
    return "Android Developer";
  }

  if (d.includes("cyber")) {
    return "Cybersecurity";
  }

  if (d.includes("game")) {
    return "Game Developer";
  }

  if (d.includes("blockchain")) {
    return "Blockchain";
  }

  return "Software Engineer";
}

