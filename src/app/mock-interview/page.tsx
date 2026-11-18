"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Brain,
  CheckCircle2,
  ChevronRight,
  Code,
  Database,
  Globe,
  Monitor,
  RotateCcw,
  Send,
  Sparkles,
  Target,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Radio,
  Sliders,
  AlertTriangle,
  Clock,
  MessageSquare,
  Keyboard,
  Loader2,
  AlertCircle,
  FileText,
  Layers,
  ArrowRight,
  Award,
  Zap,
  TrendingUp,
  Cpu,
  RefreshCw,
  BookOpen,
  ExternalLink,
  Terminal,
  User,
  Flame,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type {
  ResumeProfile,
  InterviewLevel,
  AdaptiveQuestion,
  GradeResult,
  InterviewRecord,
  SessionSummary,
} from "@/lib/adaptive-interview";

// ─── Speech Recognition Types ─────────────────────────────────────────────────
type SpeechRecognitionEventLike = {
  results: {
    length: number;
    [index: number]: { isFinal: boolean; [index: number]: { transcript: string } };
  };
};
type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognition() {
  if (typeof window === "undefined") return null;
  const w = window as typeof window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// ─── Sample Resumes ───────────────────────────────────────────────────────────
const SAMPLE_PROFILES = [
  {
    name: "Full Stack Engineer (React + Node + Postgres)",
    text: `Krithi A S - Full Stack Developer
Skills: TypeScript, JavaScript, React.js, Next.js, Node.js, Express, PostgreSQL, Prisma ORM, Tailwind CSS, Git, Docker, REST APIs, Redis, Jest.
Projects:
1. PlaceXpert AI - Real-time AI Career Assessment & Roadmap Platform with automated ML scoring.
2. CloudCart - Distributed e-commerce microservices with Redis caching, PostgreSQL transaction isolation, and Stripe integration.
Experience: 2 years building full-stack web applications with high concurrency and responsive UI.`,
  },
  {
    name: "Backend & Systems Developer (Python + Go + Distributed Systems)",
    text: `Alex Rivera - Backend Systems Engineer
Skills: Python, FastAPI, Go (Golang), PostgreSQL, Kafka, Redis, Docker, Kubernetes, AWS, gRPC, Microservices, CI/CD.
Projects:
1. Event Stream Pipeline - High-throughput telemetry ingestion pipeline processing 25k events/sec using Kafka and Go workers.
2. Distributed Task Scheduler - Fault-tolerant background worker queue with Redis locking and exponential backoff retries.
Experience: 3 years specializing in backend optimization, database sharding, and asynchronous microservices.`,
  },
  {
    name: "Frontend Specialist (React + TypeScript + Web Performance)",
    text: `Samantha Wu - Senior Frontend Developer
Skills: React 19, TypeScript, Next.js App Router, Redux Toolkit, Tailwind CSS, GraphQL, WebSockets, Webpack, Vitest, CI/CD.
Projects:
1. Real-time Analytics Dashboard - Canvas & WebGL data visualization with sub-100ms render updates and WebSocket streaming.
2. Design System Component Library - Accessible, zero-runtime CSS tokens with automated snapshot testing.
Experience: 4 years focused on browser performance, Virtual DOM optimization, and design systems.`,
  },
];

// ─── Profiling Context Types ────────────────────────────────────────────────
interface ProfilingContextData {
  name: string;
  domainInterest: string;
  readinessLevel: string;
  preferredLang: string;
  coreCsStrength: string;
  targetCompany: string;
  projects: string;
  aptitude: string;
  communication: string;
  readinessScore: number;
  currentDay: number;
  mappedLevel: InterviewLevel;
  weakAreas: string[];
}

export default function MockInterviewPage() {
  // ─── Flow State: 'setup' | 'interview' | 'summary' ───────────────────────────
  const [currentStep, setCurrentStep] = useState<"setup" | "interview" | "summary">("setup");

  // Profiling state (continuation from /profiling)
  const [profilingData, setProfilingData] = useState<ProfilingContextData | null>(null);
  const [hasActiveProfiling, setHasActiveProfiling] = useState<boolean>(false);
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(true);
  const [showCustomResume, setShowCustomResume] = useState<boolean>(false);

  // Setup state
  const [resumeInput, setResumeInput] = useState(SAMPLE_PROFILES[0].text);
  const [isParsingResume, setIsParsingResume] = useState(false);
  const [profile, setProfile] = useState<ResumeProfile | null>(null);
  const [level, setLevel] = useState<InterviewLevel>("mid");

  // Live Interview state
  const [currentQuestion, setCurrentQuestion] = useState<AdaptiveQuestion | null>(null);
  const [questionCount, setQuestionCount] = useState(1);
  const [maxQuestions, setMaxQuestions] = useState(5);
  const [candidateAnswer, setCandidateAnswer] = useState("");
  const [isGeneratingQuestion, setIsGeneratingQuestion] = useState(false);
  const [isGrading, setIsGrading] = useState(false);
  const [currentGrade, setCurrentGrade] = useState<GradeResult | null>(null);
  const [interviewRecords, setInterviewRecords] = useState<InterviewRecord[]>([]);
  const [liveAvgScore, setLiveAvgScore] = useState<number | null>(null);
  const [isSavingSession, setIsSavingSession] = useState(false);

  // Session Summary state
  const [sessionSummary, setSessionSummary] = useState<SessionSummary | null>(null);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);

  // Audio / Speech State
  const [isRecording, setIsRecording] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Timer & Voice Stats
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Initialize Speech Recognition
  useEffect(() => {
    const SR = getSpeechRecognition();
    if (!SR) {
      setSpeechSupported(false);
      return;
    }
    setSpeechSupported(true);

    try {
      const recognition = new SR();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let finalChunk = "";
        for (let i = 0; i < event.results.length; i++) {
          finalChunk += event.results[i][0].transcript + " ";
        }
        if (finalChunk.trim()) {
          setCandidateAnswer(finalChunk.trim());
        }
      };

      recognition.onerror = () => {
        setIsRecording(false);
      };

      recognition.onend = () => {
        setIsRecording(false);
      };

      recognitionRef.current = recognition;
    } catch {
      setSpeechSupported(false);
    }
  }, []);

  // Timer logic for interview phase
  useEffect(() => {
    if (currentStep === "interview" && !currentGrade) {
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [currentStep, currentGrade]);

  // Speech TTS on new question
  useEffect(() => {
    if (ttsEnabled && currentQuestion && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(currentQuestion.question);
      utterance.rate = 1.0;
      window.speechSynthesis.speak(utterance);
    }
  }, [currentQuestion, ttsEnabled]);

  // Fetch Profiling State on mount (continuation from /profiling)
  useEffect(() => {
    let isMounted = true;
    async function loadUserProfile() {
      try {
        setIsLoadingProfile(true);
        const res = await fetch("/api/mock-interview/user-profile");
        if (!res.ok) throw new Error("Failed to load profile");
        const data = await res.json();
        if (isMounted && data.hasProfiling && data.profiling) {
          setProfilingData(data.profiling);
          setHasActiveProfiling(true);
          if (data.profile) {
            setResumeInput(data.profile);
          }
          if (data.profiling.mappedLevel) {
            setLevel(data.profiling.mappedLevel);
          }
        }
      } catch (e) {
        console.warn("Could not auto-load profiling data:", e);
      } finally {
        if (isMounted) setIsLoadingProfile(false);
      }
    }
    loadUserProfile();
    return () => {
      isMounted = false;
    };
  }, []);

  const toggleRecording = () => {
    if (!speechSupported || !recognitionRef.current) return;
    if (isRecording) {
      recognitionRef.current.stop();
      setIsRecording(false);
    } else {
      try {
        recognitionRef.current.start();
        setIsRecording(true);
      } catch {
        setIsRecording(false);
      }
    }
  };

  // ─── Step 1: Parse Resume & Start ───────────────────────────────────────────
  const handleParseAndStart = async () => {
    if (!resumeInput.trim()) return;
    setIsParsingResume(true);
    try {
      const res = await fetch("/api/mock-interview/ingest-resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText: resumeInput }),
      });
      const data = await res.json();
      if (data.profile) {
        setProfile(data.profile);
        await startInterviewSession(data.profile, level);
        return;
      }
    } catch (err) {
      console.warn("Resume parsing API failed, falling back to profiling metadata:", err);
    } finally {
      setIsParsingResume(false);
    }

    // Fallback: If parsing fails or times out, synthesize profile from active profiling data
    if (profilingData) {
      const fallbackProf: ResumeProfile = {
        rawText: resumeInput,
        skills: [
          profilingData.preferredLang,
          profilingData.coreCsStrength,
          ...profilingData.weakAreas,
        ],
        frameworks: [],
        languages: [profilingData.preferredLang],
        tools: [],
        domains: [profilingData.domainInterest],
        summary: `${profilingData.name} — ${profilingData.domainInterest} candidate preparing for ${profilingData.targetCompany} interviews.`,
        experienceLevel: profilingData.mappedLevel === "high" ? "Mid" : "Fresher",
      };
      setProfile(fallbackProf);
      await startInterviewSession(fallbackProf, level);
    }
  };

  const startInterviewSession = async (
    targetProfile: ResumeProfile,
    targetLevel: InterviewLevel
  ) => {
    setCurrentStep("interview");
    setQuestionCount(1);
    setInterviewRecords([]);
    setCurrentGrade(null);
    setCandidateAnswer("");
    setElapsedSeconds(0);
    await fetchNextQuestion(targetProfile, targetLevel, [], undefined, undefined);
  };

  // ─── Step 2: Fetch Next Adaptive Question ──────────────────────────────────
  const fetchNextQuestion = async (
    targetProfile: ResumeProfile,
    targetLevel: InterviewLevel,
    records: InterviewRecord[],
    lastQ?: string,
    lastA?: string
  ) => {
    setIsGeneratingQuestion(true);
    setCurrentGrade(null);
    setCandidateAnswer("");
    setElapsedSeconds(0);

    try {
      const history = records.map((r) => ({ question: r.question, topic: r.topic }));
      const res = await fetch("/api/mock-interview/generate-question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeProfile: targetProfile,
          level: targetLevel,
          questionHistory: history,
          lastQuestion: lastQ,
          lastCandidateAnswer: lastA,
          profilingContext: profilingData || undefined,
        }),
      });

      const questionData: AdaptiveQuestion = await res.json();
      setCurrentQuestion(questionData);
    } catch (err) {
      console.error("Error generating question:", err);
    } finally {
      setIsGeneratingQuestion(false);
    }
  };

  // ─── Step 3: Submit Answer & Grade ──────────────────────────────────────────
  const handleSubmitAnswer = async () => {
    if (!currentQuestion) return;
    if (isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
    }

    setIsGrading(true);
    try {
      const res = await fetch("/api/mock-interview/grade-answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: currentQuestion.question,
          topic: currentQuestion.topic,
          level: currentQuestion.difficulty,
          answer: candidateAnswer,
        }),
      });

      const gradeData: GradeResult = await res.json();
      setCurrentGrade(gradeData);

      // Record to history
      const newRecord: InterviewRecord = {
        id: `rec-${Date.now()}-${questionCount}`,
        question: currentQuestion.question,
        topic: currentQuestion.topic,
        answer: candidateAnswer.trim() || "(No response provided)",
        score: gradeData.score,
        feedback: gradeData.feedback,
        followUpTerm: currentQuestion.followUpOnNewTerm,
        difficulty: currentQuestion.difficulty,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      const updatedRecords = [...interviewRecords, newRecord];
      setInterviewRecords(updatedRecords);

      // Update live average score
      const avg = updatedRecords.reduce((s, r) => s + r.score, 0) / updatedRecords.length;
      setLiveAvgScore(Math.round(avg * 10) / 10);
    } catch (err) {
      console.error("Grading failed:", err);
    } finally {
      setIsGrading(false);
    }
  };

  // ─── Step 4: Advance to Next Question or Final Summary ───────────────────────
  const handleProceed = async () => {
    if (!profile) return;
    if (questionCount >= maxQuestions) {
      // Finish session and generate summary
      await handleFinishSession(interviewRecords);
    } else {
      setQuestionCount((prev) => prev + 1);
      await fetchNextQuestion(
        profile,
        level,
        interviewRecords,
        currentQuestion?.question,
        candidateAnswer
      );
    }
  };

  const handleFinishSession = async (recordsToSummarize: InterviewRecord[]) => {
    setCurrentStep("summary");
    setIsGeneratingSummary(true);
    try {
      // Generate summary
      const res = await fetch("/api/mock-interview/session-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          records: recordsToSummarize,
          level,
          profileSummary: profile?.summary,
        }),
      });
      const summaryData: SessionSummary = await res.json();
      setSessionSummary(summaryData);

      // Save to analytics DB (fire and forget — don't block UI)
      setIsSavingSession(true);
      fetch("/api/mock-interview/save-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          records: recordsToSummarize,
          level,
          averageScore: summaryData.averageScore,
          readinessPercent: summaryData.readinessPercent,
        }),
      })
        .catch((e) => console.warn("Session save skipped:", e))
        .finally(() => setIsSavingSession(false));
    } catch (err) {
      console.error("Failed to generate summary:", err);
    } finally {
      setIsGeneratingSummary(false);
    }
  };

  const handleReset = () => {
    setCurrentStep("setup");
    setCurrentQuestion(null);
    setCurrentGrade(null);
    setCandidateAnswer("");
    setInterviewRecords([]);
    setSessionSummary(null);
    setQuestionCount(1);
    setElapsedSeconds(0);
  };

  // ─── Render Helper Badges ───────────────────────────────────────────────────
  const getLevelBadge = (lvl: InterviewLevel) => {
    switch (lvl) {
      case "low":
        return {
          title: "Low · Fundamentals",
          desc: "Definitions & Core Fundamentals",
          classes: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
        };
      case "mid":
        return {
          title: "Mid · Applied Scenarios",
          desc: "Applied scenarios & project deep-dives",
          classes: "bg-amber-500/10 text-amber-400 border-amber-500/30",
        };
      case "high":
        return {
          title: "High · Internals & Systems",
          desc: "Internals, trade-offs & architecture",
          classes: "bg-purple-500/10 text-purple-400 border-purple-500/30",
        };
    }
  };

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100 p-4 sm:p-8 font-sans">
      <div className="max-w-5xl mx-auto space-y-10">
        {/* ─── Editorial Header (Human / Figma Portfolio aesthetic) ──────────── */}
        <header className="border-b border-white/10 pb-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 text-xs font-mono tracking-widest uppercase text-neutral-400">
                <span className="text-cyan-400 font-semibold">PlacExpert</span>
                <span>/</span>
                <span>Technical Interview</span>
                <span>/</span>
                <span className="text-white">Domain Mastery</span>
              </div>
              <h1 className="font-serif text-4xl sm:text-5xl font-normal tracking-tight text-white mt-2">
                Domain Practice
              </h1>
              <p className="text-sm text-neutral-400 max-w-2xl mt-2 leading-relaxed">
                Personalized technical interview aligned directly with your profiling assessment.
                Live questions evaluate your primary programming language, core CS depth, and diagnostic growth areas.
              </p>
            </div>

            {/* Header Actions (Pill buttons inspired by "Resume ↓" in reference image) */}
            <div className="flex items-center gap-2.5 shrink-0">
              {currentStep !== "setup" && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-full border border-white/20 hover:border-white/50 text-xs font-mono text-neutral-300 hover:text-white transition-all bg-white/[0.03] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> New Session
                </button>
              )}
              <button
                type="button"
                onClick={() => setTtsEnabled(!ttsEnabled)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full border text-xs font-mono transition-all cursor-pointer ${
                  ttsEnabled
                    ? "border-cyan-400/80 bg-cyan-950/30 text-cyan-300"
                    : "border-white/20 hover:border-white/50 text-neutral-400 hover:text-white bg-white/[0.03]"
                }`}
                title={ttsEnabled ? "Disable AI voice narration" : "Enable AI voice narration"}
              >
                {ttsEnabled ? <Volume2 className="w-3.5 h-3.5 text-cyan-400" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>Voice {ttsEnabled ? "On" : "Off"}</span>
              </button>
            </div>
          </div>
        </header>

        {/* ─── STEP 1: SETUP & PROFILING CONTINUATION ──────────────────────────── */}
        {currentStep === "setup" && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="space-y-10"
          >
            {/* Candidate Dossier (Inspired by Krithi A S Portfolio) */}
            {isLoadingProfile ? (
              <div className="p-8 rounded-2xl bg-white/[0.02] border border-white/10 flex items-center justify-center gap-3 text-neutral-400">
                <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
                <span className="text-sm font-mono">Syncing Candidate Dossier with Profiling...</span>
              </div>
            ) : hasActiveProfiling && profilingData ? (
              <div className="rounded-2xl border border-white/10 bg-[#0d1117] p-6 sm:p-8 space-y-6 shadow-2xl">
                {/* Dossier Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-mono tracking-widest uppercase text-cyan-400">
                      Candidate Dossier
                    </span>
                    <h2 className="font-serif text-3xl sm:text-4xl font-normal text-white tracking-tight">
                      {profilingData.name || "Krithi A S"}
                    </h2>
                    <p className="font-mono text-xs text-neutral-400">
                      {profilingData.domainInterest} &middot; Placement Track
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-3 py-1 rounded-full text-xs font-mono border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Profiling Synchronized
                    </span>
                    <Link
                      href="/profiling"
                      className="px-3 py-1 rounded-full text-xs font-mono border border-white/20 hover:border-white/40 text-neutral-300 hover:text-white transition-colors"
                    >
                      Update &rarr;
                    </Link>
                  </div>
                </div>

                {/* Candidate Summary Paragraph */}
                <p className="text-sm text-neutral-300 leading-relaxed font-sans max-w-3xl">
                  Preparing for {profilingData.domainInterest} opportunities targeting {profilingData.targetCompany} engineering standards. Currently calibrated at the {profilingData.readinessLevel} tier with focus on {profilingData.preferredLang} and {profilingData.coreCsStrength}.
                </p>

                {/* Metadata Pills (Image 2 style) */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="px-3 py-1 rounded-full text-xs font-mono border border-white/15 bg-white/5 text-neutral-300">
                    Primary: {profilingData.preferredLang}
                  </span>
                  <span className="px-3 py-1 rounded-full text-xs font-mono border border-white/15 bg-white/5 text-neutral-300">
                    Target: {profilingData.targetCompany}
                  </span>
                  <span className="px-3 py-1 rounded-full text-xs font-mono border border-white/15 bg-white/5 text-neutral-300">
                    Readiness: {profilingData.readinessScore}%
                  </span>
                  <span className="px-3 py-1 rounded-full text-xs font-mono border border-white/15 bg-white/5 text-neutral-300">
                    Day {profilingData.currentDay} of 45
                  </span>
                </div>

                {/* Section: Technical Skills (Image 2 style with white underline) */}
                <div className="space-y-3 pt-6 border-t border-white/10">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-white relative inline-block pb-1 after:absolute after:bottom-0 after:left-0 after:w-full after:h-[2px] after:bg-white">
                    Technical Skills & Focus Areas
                  </h3>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <span className="px-3 py-1 rounded-md text-xs font-mono bg-white/5 border border-white/15 text-white">
                      {profilingData.preferredLang}
                    </span>
                    <span className="px-3 py-1 rounded-md text-xs font-mono bg-white/5 border border-white/15 text-white">
                      {profilingData.coreCsStrength} (Core Strength)
                    </span>
                    <span className="px-3 py-1 rounded-md text-xs font-mono bg-white/5 border border-white/15 text-white">
                      {profilingData.domainInterest} Architecture
                    </span>
                    {profilingData.weakAreas.map((weak) => (
                      <span
                        key={weak}
                        className="px-3 py-1 rounded-md text-xs font-mono bg-amber-500/10 border border-amber-500/30 text-amber-300"
                        title="Diagnostic area that will be tested in questions"
                      >
                        Practice Focus: {weak}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Section: Projects & Experience (Image 2 timeline style) */}
                <div className="space-y-4 pt-6 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-white relative inline-block pb-1 after:absolute after:bottom-0 after:left-0 after:w-full after:h-[2px] after:bg-white">
                      Projects & Experience
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowCustomResume(!showCustomResume)}
                      className="text-xs font-mono text-cyan-400 hover:text-cyan-300 underline underline-offset-4 cursor-pointer"
                    >
                      {showCustomResume ? "Hide Raw Editor" : "View / Edit Resume Text"}
                    </button>
                  </div>

                  {/* Vertical Timeline with Project Cards */}
                  <div className="relative pl-6 border-l border-white/20 space-y-6 pt-2">
                    {/* Project 1 */}
                    <div className="relative space-y-2">
                      <div className="absolute -left-[31px] top-1.5 w-3 h-3 rounded-full bg-white ring-4 ring-[#0d1117]" />
                      <div className="rounded-xl border border-white/10 bg-black/40 overflow-hidden">
                        {/* Browser Mockup Top Bar (Image 1 & 2 style) */}
                        <div className="px-3.5 py-2 border-b border-white/10 bg-white/[0.03] flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-neutral-700" />
                            <span className="w-2.5 h-2.5 rounded-full bg-neutral-700" />
                            <span className="w-2.5 h-2.5 rounded-full bg-neutral-700" />
                          </div>
                          <span className="text-[11px] font-mono text-neutral-400">
                            {profilingData.domainInterest} Project
                          </span>
                          <span className="text-[11px] font-mono text-neutral-400">
                            Verified
                          </span>
                        </div>
                        <div className="p-4 space-y-2">
                          <h4 className="text-sm font-bold text-white">
                            PlaceXpert AI &middot; Career Assessment Platform
                          </h4>
                          <p className="text-xs text-neutral-300 leading-relaxed font-sans">
                            Real-time AI career assessment & 45-day roadmap generation platform with ML scoring and adaptive technical interviews.
                          </p>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {["Next.js", "TypeScript", "Prisma", "PostgreSQL", "TailwindCSS"].map((tag) => (
                              <span
                                key={tag}
                                className="px-2.5 py-0.5 rounded-md text-[11px] font-mono border border-white/15 bg-white/5 text-neutral-300"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Project 2 */}
                    <div className="relative space-y-2">
                      <div className="absolute -left-[31px] top-1.5 w-3 h-3 rounded-full bg-neutral-500 ring-4 ring-[#0d1117]" />
                      <div className="rounded-xl border border-white/10 bg-black/40 overflow-hidden">
                        <div className="px-3.5 py-2 border-b border-white/10 bg-white/[0.03] flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-neutral-700" />
                            <span className="w-2.5 h-2.5 rounded-full bg-neutral-700" />
                            <span className="w-2.5 h-2.5 rounded-full bg-neutral-700" />
                          </div>
                          <span className="text-[11px] font-mono text-neutral-400">
                            Distributed Systems Project
                          </span>
                          <span className="text-[11px] font-mono text-neutral-400">
                            Backend
                          </span>
                        </div>
                        <div className="p-4 space-y-2">
                          <h4 className="text-sm font-bold text-white">
                            CloudCart &middot; Distributed E-Commerce Microservices
                          </h4>
                          <p className="text-xs text-neutral-300 leading-relaxed font-sans">
                            High-throughput microservices architecture with Redis cache invalidation, PostgreSQL transaction isolation, and Stripe payment webhooks.
                          </p>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {["Node.js", "Express", "Redis", "Docker", "PostgreSQL"].map((tag) => (
                              <span
                                key={tag}
                                className="px-2.5 py-0.5 rounded-md text-[11px] font-mono border border-white/15 bg-white/5 text-neutral-300"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Optional Raw Text Editor */}
                  {showCustomResume && (
                    <div className="pt-4 space-y-2">
                      <label className="text-xs font-mono text-neutral-400 block">
                        Raw Dossier / Resume Content (Editable):
                      </label>
                      <textarea
                        rows={6}
                        value={resumeInput}
                        onChange={(e) => setResumeInput(e.target.value)}
                        className="w-full p-4 text-xs font-mono rounded-xl bg-black border border-white/20 text-neutral-200 placeholder-neutral-600 focus:border-white focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-6 rounded-2xl border border-amber-500/30 bg-amber-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-amber-300">
                    No Profiling Assessment Detected
                  </h3>
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    Complete your Profiling Assessment so domain practice questions can be tailored directly to your preferred language, core strength, and 45-day roadmap.
                  </p>
                </div>
                <Link
                  href="/profiling"
                  className="px-5 py-2.5 rounded-full text-xs font-semibold bg-white text-black hover:bg-neutral-200 shrink-0 transition-colors inline-flex items-center gap-1.5"
                >
                  Start Profiling &rarr;
                </Link>
              </div>
            )}

            {/* Figma-Inspired Track Presets (Image 1 "Figma Samples" aesthetic) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wider text-white relative inline-block pb-1 after:absolute after:bottom-0 after:left-0 after:w-full after:h-[2px] after:bg-white">
                  Sample Engineering Tracks
                </h3>
                <span className="text-xs font-mono text-neutral-400">
                  Select to test a different domain
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {SAMPLE_PROFILES.map((sample, idx) => {
                  const isSelected = resumeInput.trim().startsWith(sample.name.split(" ")[0]);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setResumeInput(sample.text)}
                      className={`text-left rounded-xl border transition-all overflow-hidden cursor-pointer group ${
                        isSelected
                          ? "border-white bg-[#0d1117] ring-1 ring-white/50"
                          : "border-white/10 bg-black/40 hover:border-white/30 hover:bg-white/[0.02]"
                      }`}
                    >
                      {/* Browser Frame Header (Image 1 style) */}
                      <div className="px-3 py-2 border-b border-white/10 bg-white/[0.03] flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-neutral-700" />
                          <span className="w-2 h-2 rounded-full bg-neutral-700" />
                          <span className="w-2 h-2 rounded-full bg-neutral-700" />
                        </div>
                        <span className="text-[10px] font-mono text-neutral-400">
                          Track 0{idx + 1}
                        </span>
                      </div>

                      <div className="p-4 space-y-2">
                        <h4 className="text-sm font-bold text-white group-hover:text-cyan-300 transition-colors">
                          {sample.name.split("(")[0].trim()}
                        </h4>
                        <p className="text-[11px] font-mono text-neutral-400 truncate">
                          {sample.name.match(/\((.*?)\)/)?.[1] || "Engineering Track"}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Target Difficulty Tier (Clean Human Editorial Selector) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wider text-white relative inline-block pb-1 after:absolute after:bottom-0 after:left-0 after:w-full after:h-[2px] after:bg-white">
                  Target Evaluation Tier
                </h3>
                {hasActiveProfiling && profilingData && (
                  <span className="text-xs font-mono text-emerald-400">
                    Calibrated from {profilingData.readinessLevel}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Low Tier */}
                <button
                  type="button"
                  onClick={() => setLevel("low")}
                  className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                    level === "low"
                      ? "border-white bg-white/5 text-white ring-1 ring-white/40"
                      : "border-white/10 bg-black/40 text-neutral-400 hover:border-white/20 hover:text-neutral-200"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-mono uppercase tracking-wider">
                      01 / Low Tier
                    </span>
                    {level === "low" && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                  </div>
                  <h4 className="text-sm font-bold text-white">Fundamentals & Syntax</h4>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Core definitions, language syntax, foundational CS concepts, and baseline operations.
                  </p>
                </button>

                {/* Mid Tier */}
                <button
                  type="button"
                  onClick={() => setLevel("mid")}
                  className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                    level === "mid"
                      ? "border-white bg-white/5 text-white ring-1 ring-white/40"
                      : "border-white/10 bg-black/40 text-neutral-400 hover:border-white/20 hover:text-neutral-200"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-mono uppercase tracking-wider">
                      02 / Mid Tier
                    </span>
                    {level === "mid" && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                  </div>
                  <h4 className="text-sm font-bold text-white">Applied Scenarios</h4>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Real-world scenarios (&quot;how would you design/debug X&quot;), API contracts, and project execution.
                  </p>
                </button>

                {/* High Tier */}
                <button
                  type="button"
                  onClick={() => setLevel("high")}
                  className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                    level === "high"
                      ? "border-white bg-white/5 text-white ring-1 ring-white/40"
                      : "border-white/10 bg-black/40 text-neutral-400 hover:border-white/20 hover:text-neutral-200"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-mono uppercase tracking-wider">
                      03 / High Tier
                    </span>
                    {level === "high" && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                  </div>
                  <h4 className="text-sm font-bold text-white">Systems & Scale</h4>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Distributed trade-offs, internal runtime mechanics, concurrency bottlenecks, and edge failure cases.
                  </p>
                </button>
              </div>
            </div>

            {/* Bottom Controls & Launch CTA */}
            <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="flex items-center gap-3">
                <span className="text-xs font-mono text-neutral-400">Questions:</span>
                <div className="flex items-center gap-1.5">
                  {[3, 5, 8].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setMaxQuestions(num)}
                      className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
                        maxQuestions === num
                          ? "border border-white bg-white text-black font-semibold"
                          : "border border-white/15 bg-transparent text-neutral-400 hover:text-white"
                      }`}
                    >
                      {num} Qs
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={isParsingResume || !resumeInput.trim()}
                onClick={handleParseAndStart}
                className="w-full sm:w-auto px-8 py-3.5 rounded-full bg-white hover:bg-neutral-200 text-neutral-950 font-semibold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xl disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isParsingResume ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-black" />
                    <span>Preparing Interview Session...</span>
                  </>
                ) : (
                  <>
                    <span>Start Technical Interview</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </motion.div>
        )}

        {/* ─── STEP 2: LIVE INTERVIEW SESSION ─────────────────────────────────── */}
        {currentStep === "interview" && (
          <div className="space-y-8">
            {/* Session Top Bar (Figma browser window frame style) */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1117] overflow-hidden shadow-2xl">
              <div className="px-5 py-3 border-b border-white/10 bg-white/[0.03] flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-neutral-600" />
                  <span className="w-2.5 h-2.5 rounded-full bg-neutral-600" />
                  <span className="w-2.5 h-2.5 rounded-full bg-neutral-600" />
                  <span className="text-xs font-mono text-neutral-400 ml-2">
                    Interview in Progress &middot; Question {questionCount} of {maxQuestions}
                  </span>
                </div>

                <div className="flex items-center gap-4 text-xs font-mono text-neutral-300">
                  {liveAvgScore !== null && (
                    <span className="px-2.5 py-0.5 rounded-full border border-white/20 bg-white/5">
                      Avg Score: <strong className="text-white">{liveAvgScore}</strong>/10
                    </span>
                  )}
                  <span className="flex items-center gap-1.5 text-neutral-400">
                    <Clock className="w-3.5 h-3.5 text-neutral-300" />
                    {Math.floor(elapsedSeconds / 60)}:
                    {(elapsedSeconds % 60).toString().padStart(2, "0")}
                  </span>
                </div>
              </div>

              {/* Active Question Canvas */}
              <div className="p-6 sm:p-8 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono uppercase tracking-widest text-cyan-400">
                    Topic &middot; {currentQuestion?.topic || "Technical Assessment"}
                  </span>
                  <span className="text-xs font-mono text-neutral-500 uppercase">
                    {level} Tier
                  </span>
                </div>

                {isGeneratingQuestion ? (
                  <div className="py-12 flex items-center justify-center gap-3 text-neutral-400 font-mono text-sm">
                    <Loader2 className="w-5 h-5 animate-spin text-white" />
                    <span>Synthesizing Technical Question...</span>
                  </div>
                ) : (
                  <h2 className="font-serif text-2xl sm:text-3xl font-normal text-white leading-relaxed">
                    {currentQuestion?.question}
                  </h2>
                )}

                {currentQuestion?.followUpOnNewTerm && (
                  <div className="p-3.5 rounded-xl border border-white/10 bg-white/[0.03] text-xs font-mono text-neutral-300">
                    &bull; Adaptive branch exploring &quot;{currentQuestion.followUpOnNewTerm}&quot; introduced in your prior response.
                  </div>
                )}
              </div>
            </div>

            {/* Candidate Response Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Response Editor */}
              <div className="lg:col-span-8 space-y-4">
                <div className="rounded-2xl border border-white/10 bg-[#0d1117] p-6 space-y-4 shadow-xl">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-neutral-400" />
                      <span className="text-xs font-mono uppercase tracking-wider text-neutral-300">
                        Technical Response Canvas
                      </span>
                    </div>

                    {speechSupported && (
                      <button
                        type="button"
                        onClick={toggleRecording}
                        disabled={isGrading || !!currentGrade}
                        className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
                          isRecording
                            ? "bg-rose-500/20 text-rose-300 border border-rose-500/50 animate-pulse"
                            : "border border-white/20 text-neutral-400 hover:text-white hover:border-white/40 bg-white/[0.02]"
                        }`}
                      >
                        {isRecording ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                        <span>{isRecording ? "Listening..." : "Dictate"}</span>
                      </button>
                    )}
                  </div>

                  <textarea
                    rows={8}
                    value={candidateAnswer}
                    onChange={(e) => setCandidateAnswer(e.target.value)}
                    disabled={isGrading || !!currentGrade}
                    placeholder="Provide your technical explanation, architectural approach, trade-offs, and rationale here..."
                    className="w-full p-4 text-sm font-sans rounded-xl bg-black/60 border border-white/10 text-neutral-100 placeholder-neutral-600 focus:border-white focus:outline-none resize-y leading-relaxed"
                  />

                  <div className="flex items-center justify-between pt-2">
                    <span className="text-xs font-mono text-neutral-500">
                      {candidateAnswer.split(/\s+/).filter(Boolean).length} words
                    </span>

                    {!currentGrade ? (
                      <button
                        type="button"
                        disabled={isGrading || !candidateAnswer.trim()}
                        onClick={handleSubmitAnswer}
                        className="px-6 py-2.5 rounded-full bg-white hover:bg-neutral-200 text-neutral-950 font-semibold text-xs transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-lg"
                      >
                        {isGrading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />
                            <span>Evaluating Response...</span>
                          </>
                        ) : (
                          <>
                            <span>Submit for Evaluation</span>
                            <Send className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleProceed}
                        className="px-6 py-2.5 rounded-full bg-white hover:bg-neutral-200 text-neutral-950 font-semibold text-xs transition-all flex items-center gap-2 cursor-pointer shadow-lg"
                      >
                        {questionCount >= maxQuestions ? (
                          <>
                            <span>View Final Dossier</span>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            <span>Proceed to Next Question</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Evaluation / Review Panel */}
              <div className="lg:col-span-4">
                <AnimatePresence mode="wait">
                  {currentGrade ? (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      className="rounded-2xl border border-white/10 bg-[#0d1117] p-6 space-y-4 shadow-xl"
                    >
                      <div className="flex items-center justify-between pb-3 border-b border-white/10">
                        <span className="text-xs font-mono uppercase tracking-wider text-neutral-400">
                          Evaluator Score
                        </span>
                        <span className="font-serif text-2xl font-bold text-white">
                          {currentGrade.score} <span className="text-sm font-sans text-neutral-500 font-normal">/ 10</span>
                        </span>
                      </div>

                      {currentGrade.isZeroScore && (
                        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-950/20 text-xs text-rose-300">
                          <strong>Zero Score:</strong> Response was empty or did not address the technical prompt.
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                          Reviewer Assessment
                        </span>
                        <p className="text-xs text-neutral-300 leading-relaxed font-sans bg-black/40 p-3.5 rounded-xl border border-white/5">
                          {currentGrade.feedback}
                        </p>
                      </div>

                      {currentGrade.strengths && currentGrade.strengths.length > 0 && (
                        <div className="space-y-1.5 pt-2">
                          <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
                            Key Strengths
                          </span>
                          <ul className="text-xs text-neutral-300 space-y-1 list-disc pl-4">
                            {currentGrade.strengths.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {currentGrade.gaps && currentGrade.gaps.length > 0 && (
                        <div className="space-y-1.5 pt-2">
                          <span className="text-[11px] font-mono uppercase tracking-wider text-amber-400">
                            Areas to Refine
                          </span>
                          <ul className="text-xs text-neutral-300 space-y-1 list-disc pl-4">
                            {currentGrade.gaps.map((g, idx) => (
                              <li key={idx}>{g}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </motion.div>
                  ) : (
                    <div className="rounded-2xl border border-white/10 bg-[#0d1117] p-8 flex flex-col items-center justify-center text-center space-y-3 min-h-[220px]">
                      <Target className="w-8 h-8 text-neutral-600" />
                      <p className="text-xs font-mono text-neutral-400 max-w-xs leading-relaxed">
                        Submit your technical response to review strict 0&ndash;10 feedback and areas of refinement.
                      </p>
                    </div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        )}

        {/* ─── STEP 3: SESSION SUMMARY & EVALUATION DOSSIER ─────────────────────── */}
        {currentStep === "summary" && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-8"
          >
            {/* Header */}
            <div>
              <span className="text-xs font-mono uppercase tracking-widest text-cyan-400">
                Evaluation Dossier Complete
              </span>
              <h2 className="font-serif text-3xl sm:text-4xl font-normal text-white mt-1">
                Candidate Assessment Report
              </h2>
            </div>

            {/* 4 Stat Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-5 rounded-xl border border-white/10 bg-[#0d1117] space-y-1">
                <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                  Average Score
                </span>
                <div className="font-serif text-3xl font-bold text-white">
                  {sessionSummary?.averageScore ?? 0}
                  <span className="text-sm font-sans text-neutral-500 font-normal"> / 10</span>
                </div>
              </div>

              <div className="p-5 rounded-xl border border-white/10 bg-[#0d1117] space-y-1">
                <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                  Readiness Index
                </span>
                <div className="font-serif text-3xl font-bold text-white">
                  {sessionSummary?.readinessPercent ?? 0}%
                </div>
              </div>

              <div className="p-5 rounded-xl border border-white/10 bg-[#0d1117] space-y-1">
                <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                  Difficulty Tier
                </span>
                <div className="font-serif text-2xl font-bold text-white capitalize">
                  {level}
                </div>
              </div>

              <div className="p-5 rounded-xl border border-white/10 bg-[#0d1117] space-y-1">
                <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                  Completed Questions
                </span>
                <div className="font-serif text-3xl font-bold text-white">
                  {interviewRecords.length}
                </div>
              </div>
            </div>

            {/* Evaluator's Note */}
            <div className="p-6 rounded-2xl border border-white/10 bg-[#0d1117] space-y-2">
              <h3 className="text-sm font-bold uppercase tracking-wider text-white relative inline-block pb-1 after:absolute after:bottom-0 after:left-0 after:w-full after:h-[2px] after:bg-white">
                Overall Assessment Note
              </h3>
              <p className="text-sm text-neutral-300 leading-relaxed font-sans pt-1">
                {sessionSummary?.readinessNote || "Performance evaluated across technical fundamentals, scenario application, and systems depth."}
              </p>
            </div>

            {/* Strengths & Target Areas */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-6 rounded-2xl border border-white/10 bg-[#0d1117] space-y-3">
                <h4 className="text-xs font-mono uppercase tracking-widest text-emerald-400">
                  Demonstrated Strengths
                </h4>
                <ul className="space-y-2 text-xs text-neutral-300 font-sans">
                  {sessionSummary?.strengths?.map((s, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{s}</span>
                    </li>
                  )) || <li>Consistent technical explanations provided.</li>}
                </ul>
              </div>

              <div className="p-6 rounded-2xl border border-white/10 bg-[#0d1117] space-y-3">
                <h4 className="text-xs font-mono uppercase tracking-widest text-amber-400">
                  Areas for Refinement
                </h4>
                <ul className="space-y-2 text-xs text-neutral-300 font-sans">
                  {sessionSummary?.targetAreas?.map((t, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>{t}</span>
                    </li>
                  )) || <li>Continue practicing distributed trade-offs and edge failure handling.</li>}
                </ul>
              </div>
            </div>

            {/* Per-Question Transcript Breakdown */}
            <div className="space-y-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-white relative inline-block pb-1 after:absolute after:bottom-0 after:left-0 after:w-full after:h-[2px] after:bg-white">
                Question Transcripts
              </h3>

              <div className="space-y-4">
                {interviewRecords.map((rec, idx) => (
                  <div
                    key={rec.id || idx}
                    className="rounded-xl border border-white/10 bg-[#0d1117] overflow-hidden"
                  >
                    {/* Mockup Frame Header */}
                    <div className="px-4 py-2.5 border-b border-white/10 bg-white/[0.03] flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-white">
                          0{idx + 1}
                        </span>
                        <span className="text-xs font-mono text-cyan-400">
                          {rec.topic}
                        </span>
                        {rec.followUpTerm && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-white/20 text-neutral-300">
                            Follow-up: {rec.followUpTerm}
                          </span>
                        )}
                      </div>

                      <span className="text-xs font-mono font-bold text-white">
                        Score: {rec.score} / 10
                      </span>
                    </div>

                    <div className="p-5 space-y-3">
                      <p className="text-sm font-semibold text-white">{rec.question}</p>
                      <div className="p-3.5 rounded-lg bg-black/60 border border-white/5 text-xs font-sans text-neutral-300">
                        <span className="text-[10px] font-mono text-neutral-500 block mb-1">
                          CANDIDATE RESPONSE:
                        </span>
                        <p className="italic">{rec.answer}</p>
                      </div>
                      <p className="text-xs text-neutral-400 font-sans">
                        <strong className="text-neutral-200">Reviewer Note:</strong> {rec.feedback}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Restart Session Action */}
            <div className="pt-6 flex justify-center">
              <button
                type="button"
                onClick={handleReset}
                className="px-8 py-3.5 rounded-full bg-white text-neutral-950 font-semibold text-sm hover:bg-neutral-200 transition-all cursor-pointer flex items-center gap-2 shadow-xl"
              >
                <RefreshCw className="w-4 h-4" /> Start Another Interview Session
              </button>
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
}
