import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function mapReadinessToLevel(readinessLevel?: string | null): "low" | "mid" | "high" {
  if (!readinessLevel) return "mid";
  const r = readinessLevel.toLowerCase();
  if (r.includes("start") || r.includes("basic") || r.includes("beginner")) return "low";
  if (r.includes("ready") || r.includes("advance")) return "high";
  return "mid";
}

function computeWeakAreas(coreStrength?: string | null): string[] {
  const allCores = ["DSA", "DBMS", "OS", "Networking"];
  if (!coreStrength || coreStrength.toLowerCase() === "none") {
    return allCores;
  }
  const strengthClean = coreStrength.trim().toLowerCase();
  return allCores.filter((c) => c.toLowerCase() !== strengthClean);
}

export async function GET() {
  try {
    const cookieStore = await cookies();
    const userEmail = cookieStore.get("user_email")?.value;

    if (!userEmail) {
      return NextResponse.json({ hasProfiling: false, profiling: null, profile: null }, { status: 200 });
    }

    const user = await prisma.user.findUnique({
      where: { email: userEmail },
      select: {
        name: true,
        domainInterest: true,
        preferredLang: true,
        projects: true,
        coreCsStrength: true,
        targetCompany: true,
        codingPlatform: true,
        aptitude: true,
        communication: true,
        dailyStudyTime: true,
        placementTimeline: true,
        readinessLevel: true,
        readinessScore: true,
        currentDay: true,
        academicYear: true,
        resumes: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { parsedData: true },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ hasProfiling: false, profiling: null, profile: null }, { status: 200 });
    }

    const hasProfiling = Boolean(user.domainInterest || user.readinessLevel || user.preferredLang);
    const mappedLevel = mapReadinessToLevel(user.readinessLevel);
    const weakAreas = computeWeakAreas(user.coreCsStrength);

    // Try to get rich data from last uploaded resume
    let resumeParsed: Record<string, unknown> | null = null;
    if (user.resumes?.[0]?.parsedData) {
      try {
        resumeParsed = JSON.parse(user.resumes[0].parsedData);
      } catch {
        // ignore
      }
    }

    const name = user.name || "Candidate";
    const domain = user.domainInterest || "Full Stack";
    const lang = user.preferredLang || "Python";

    const resumeSkills: string[] = Array.isArray(resumeParsed?.skills)
      ? (resumeParsed!.skills as string[])
      : [];
    const resumeTechs: string[] = Array.isArray(resumeParsed?.technologies)
      ? (resumeParsed!.technologies as string[])
      : [];

    const allSkills = [...new Set([...resumeSkills, ...resumeTechs])];

    const csCores = user.coreCsStrength && user.coreCsStrength !== "None"
      ? [user.coreCsStrength]
      : [];

    const skillsLine =
      allSkills.length > 0
        ? allSkills.join(", ")
        : lang
        ? `${lang}, ${csCores.join(", ") || "Data Structures, Algorithms, Problem Solving"}`
        : "Data Structures, Algorithms, System Architecture";

    const resumeProjects: Array<{ name?: string; description?: string }> =
      Array.isArray(resumeParsed?.projects) ? (resumeParsed!.projects as Array<{ name?: string; description?: string }>) : [];

    let projectsText = "";
    if (resumeProjects.length > 0) {
      projectsText =
        "Projects:\n" +
        resumeProjects
          .slice(0, 3)
          .map(
            (p, i) =>
              `${i + 1}. ${p.name || "Project"}${p.description ? " - " + p.description : ""}`
          )
          .join("\n");
    } else if (user.projects) {
      projectsText = `Projects: ${user.projects} practical software engineering projects completed.`;
    }

    const expLine =
      resumeParsed?.experienceLevel
        ? `Experience Level: ${resumeParsed.experienceLevel}`
        : user.academicYear
        ? `Academic Context: ${user.academicYear}`
        : "";

    const lines = [
      `${name} — ${domain} Track`,
      `Target Role: ${domain} Developer (${user.targetCompany || "Product-based"} companies)`,
      `Primary Language: ${lang} | Core Strength: ${user.coreCsStrength || "General CS"} | Diagnostic Weak Areas: ${weakAreas.join(", ")}`,
      `Skills: ${skillsLine}`,
      projectsText,
      expLine,
    ]
      .filter(Boolean)
      .join("\n");

    return NextResponse.json({
      hasProfiling,
      profiling: {
        name,
        domainInterest: domain,
        readinessLevel: user.readinessLevel || "Actively Practicing",
        preferredLang: lang,
        coreCsStrength: user.coreCsStrength || "DSA",
        targetCompany: user.targetCompany || "Product-based",
        projects: user.projects || "2+ projects",
        aptitude: user.aptitude || "Good",
        communication: user.communication || "Fairly Confident",
        readinessScore: user.readinessScore || 0,
        currentDay: user.currentDay || 1,
        mappedLevel,
        weakAreas,
      },
      profile: lines,
    }, { status: 200 });
  } catch (err: unknown) {
    console.error("user-profile fetch error:", err);
    return NextResponse.json({ hasProfiling: false, profiling: null, profile: null }, { status: 200 });
  }
}
