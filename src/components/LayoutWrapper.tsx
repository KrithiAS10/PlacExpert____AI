"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Sidebar } from "@/components/Sidebar";
import { Navbar } from "@/components/Navbar";
import { X, Zap, Mail, Lock, User, Phone, ArrowRight, ShieldCheck, CheckCircle2, Flame, Calendar, Bell } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

function LayoutWrapperContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  
  // Exclude /login, /signup, and /admin routes from student session checks
  const isAuthPage = pathname === "/login" || pathname === "/signup" || pathname?.startsWith("/admin");
  
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [authMode, setAuthMode] = useState<"register" | "login">("register");

  // ── Streak / Day-Advance Notification ──
  const [streakNotification, setStreakNotification] = useState<{
    message: string;
    newDay: number;
    totalDays: number;
    streak: number;
  } | null>(null);
  const [notifVisible, setNotifVisible] = useState(false);
  const notifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // Form states
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Initialize sidebar collapsed state based on initial screen width
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 1024) {
        setSidebarOpen(false);
      } else {
        setSidebarOpen(true);
      }
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  async function fetchUser() {
    try {
      const res = await fetch("/api/roadmap");
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          setUser({
            ...data.user,
            weakAreas: data.weakAreas || [],
          });

          // ── Show streak notification if day advanced ──
          if (data.streakInfo) {
            const todayKey = `streak-notif-${new Date().toDateString()}`;
            if (!sessionStorage.getItem(todayKey)) {
              sessionStorage.setItem(todayKey, "1");
              setStreakNotification(data.streakInfo);
              setNotifVisible(true);
              if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
              notifTimerRef.current = setTimeout(() => {
                setNotifVisible(false);
                setTimeout(() => setStreakNotification(null), 400);
              }, 6000);
            }
          }
        } else {
          setUser(null);
        }
      } else {
        setUser(null);
      }
    } catch (err) {
      console.error("Failed to fetch user in LayoutWrapper:", err);
      setUser(null);
    } finally {
      setSessionChecked(true);
    }
  }

  useEffect(() => {
    if (isAuthPage) {
      setSessionChecked(true);
      return;
    }
    fetchUser();
  }, [pathname, isAuthPage]);

  // Show Google OAuth errors from query params
  useEffect(() => {
    const googleError = searchParams?.get("google_error");
    if (googleError) {
      const messages: Record<string, string> = {
        not_configured: "Google Sign-In is not configured yet. Please contact support.",
        token_exchange_failed: "Google authentication failed. Please try again.",
        profile_fetch_failed: "Could not retrieve your Google profile. Please try again.",
        no_email: "Your Google account does not have a verified email address.",
        server_error: "An unexpected error occurred during Google Sign-In.",
        access_denied: "Google Sign-In was cancelled.",
      };
      setErrorMsg(messages[googleError] || "Google Sign-In failed. Please try again.");
    }
  }, [searchParams]);

  // Handle Form Submit
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    const endpoint = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
    const body = authMode === "register" 
      ? { name, username, email, phone, password }
      : { identifier: email, password }; // email field functions as identifier in login UI

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Authentication failed");
      }

      setSuccessMsg(authMode === "register" ? "Registered successfully!" : "Signed in successfully!");
      
      // Clear forms
      setName("");
      setUsername("");
      setEmail("");
      setPhone("");
      setPassword("");

      // Fetch user data to update state
      await fetchUser();
      
      // Redirect to profiling if it's a new user and doesn't have a roadmap yet
      if (authMode === "register") {
        router.push("/profiling");
      } else {
        router.refresh();
      }
    } catch (err: any) {
      setErrorMsg(err.message || "An unexpected error occurred");
    }
  };

  // Real Google OAuth — redirect to server-side OAuth flow
  const handleGoogleSignIn = () => {
    setErrorMsg("");
    window.location.href = "/api/auth/google";
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/");
  };

  return (
    <div className="flex min-h-screen">

      {/* ── Global Day-Advance / Streak Notification Toast ── */}
      <AnimatePresence>
        {streakNotification && notifVisible && (
          <motion.div
            initial={{ opacity: 0, x: 80, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 80, scale: 0.95 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="fixed top-5 right-5 z-[99999] w-80 max-w-[calc(100vw-2rem)]"
          >
            <div className="relative overflow-hidden rounded-2xl border border-brand-cyan/30 bg-dark-card/95 backdrop-blur-xl shadow-2xl p-4">
              {/* Gradient glow bar at top */}
              <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-brand-cyan via-brand-blue to-brand-purple" />
              {/* Background glow */}
              <div className="absolute -top-8 -right-8 w-32 h-32 bg-brand-cyan/10 blur-2xl pointer-events-none rounded-full" />

              <div className="flex items-start gap-3 relative">
                {/* Icon */}
                <div className="shrink-0 w-10 h-10 rounded-xl bg-gradient-to-br from-brand-cyan/20 to-brand-blue/20 border border-brand-cyan/30 flex items-center justify-center">
                  {streakNotification.streak >= 7
                    ? <Flame className="w-5 h-5 text-orange-400" />
                    : streakNotification.streak >= 3
                    ? <Zap className="w-5 h-5 text-brand-cyan" />
                    : <Bell className="w-5 h-5 text-brand-cyan" />}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-[10px] font-bold text-brand-cyan uppercase tracking-widest">Day Update</span>
                    <span className="text-[9px] text-gray-500 bg-white/5 border border-white/10 px-1.5 py-0.5 rounded-md font-bold">
                      Day {streakNotification.newDay} of {streakNotification.totalDays}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-white leading-tight">{streakNotification.message}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="flex items-center gap-1 text-[10px] text-gray-400">
                      <Flame className="w-3 h-3 text-orange-400" />
                      <span><strong className="text-white">{streakNotification.streak}</strong> day streak</span>
                    </div>
                    <span className="text-white/20">·</span>
                    <div className="flex items-center gap-1 text-[10px] text-gray-400">
                      <Calendar className="w-3 h-3 text-brand-cyan" />
                      <span>Day <strong className="text-white">{streakNotification.newDay}/{streakNotification.totalDays}</strong></span>
                    </div>
                  </div>

                  {/* Progress strip for 6s auto-dismiss */}
                  <div className="mt-2.5 h-0.5 w-full bg-white/10 rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-brand-cyan rounded-full"
                      initial={{ width: "100%" }}
                      animate={{ width: "0%" }}
                      transition={{ duration: 6, ease: "linear" }}
                    />
                  </div>
                </div>

                {/* Close button */}
                <button
                  onClick={() => {
                    setNotifVisible(false);
                    if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
                    setTimeout(() => setStreakNotification(null), 400);
                  }}
                  className="shrink-0 w-6 h-6 flex items-center justify-center rounded-lg text-gray-500 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar - hidden if auth page or no logged in user */}
      {!isAuthPage && user && (
        <>
          {/* Mobile backdrop overlay */}
          {sidebarOpen && (
            <div
              className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
              onClick={() => setSidebarOpen(false)}
            />
          )}

          {/* Sidebar — animated translate based on sidebarOpen state */}
          <div className={`fixed left-0 top-0 h-screen z-50 transition-transform duration-300 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}>
            {/* Close button on mobile views */}
            <button
              onClick={() => setSidebarOpen(false)}
              className="absolute top-4 -right-12 p-2 bg-dark-card border border-dark-border rounded-xl text-gray-400 hover:text-white transition-colors lg:hidden"
            >
              <X className="w-5 h-5" />
            </button>
            <Sidebar user={user} />
          </div>
        </>
      )}

      {/* Main content wrapper — padding adapts if sidebar is opened/closed */}
      <div className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ${!isAuthPage && sidebarOpen && user ? "lg:ml-64" : "lg:ml-0"}`}>
        {!isAuthPage && user && (
          <Navbar user={user} onMenuClick={() => setSidebarOpen(!sidebarOpen)} onLogout={handleLogout} />
        )}
        
        <main className={`flex-1 ${!isAuthPage && user ? "p-4 sm:p-6 lg:p-8" : ""}`}>
          {!sessionChecked ? (
            // Full screen loader while checking session
            <div className="min-h-screen flex flex-col items-center justify-center space-y-4">
              <div className="w-12 h-12 border-4 border-brand-cyan/20 border-t-brand-cyan rounded-full animate-spin" />
              <p className="text-gray-400 text-sm font-medium">Loading PlacExpert-AI...</p>
            </div>
          ) : !isAuthPage && !user ? (
            // Blurry background container to show dashboard layout beneath popup
            <div className="relative min-h-[85vh] filter blur-md select-none pointer-events-none p-4 sm:p-8 max-w-7xl mx-auto opacity-40">
              {children}
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Modern Glassmorphism Onboarding Registration/Login Popup Modal */}
      <AnimatePresence>
        {sessionChecked && !isAuthPage && !user && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="w-full max-w-lg bg-dark-card/90 border border-white/10 rounded-[32px] p-6 sm:p-10 shadow-2xl relative overflow-hidden my-8"
            >
              {/* Background Glows */}
              <div className="absolute top-0 left-0 w-full h-full pointer-events-none">
                <div className="absolute -top-12 -left-12 w-48 h-48 bg-brand-cyan/10 blur-[80px] rounded-full" />
                <div className="absolute -bottom-12 -right-12 w-48 h-48 bg-brand-purple/10 blur-[80px] rounded-full" />
              </div>

              {/* Logo / Brand Header */}
              <div className="flex flex-col items-center text-center mb-8 relative z-10">
                <div className="w-12 h-12 bg-brand-cyan rounded-2xl flex items-center justify-center shadow-glow-cyan mb-4">
                  <Zap className="w-6 h-6 text-white fill-white" />
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">PlacExpert-AI</h2>
                <p className="text-gray-400 text-sm mt-2 max-w-xs">
                  AI-Powered prep roadmap built to help you land top tech roles.
                </p>
              </div>

              {/* Authentication Mode Switcher */}
              <div className="flex border-b border-dark-border mb-6 relative z-10">
                <button
                  onClick={() => { setAuthMode("register"); setErrorMsg(""); setSuccessMsg(""); }}
                  className={`flex-1 pb-3 text-sm font-bold uppercase tracking-wider transition-colors ${
                    authMode === "register" ? "text-brand-cyan border-b-2 border-brand-cyan" : "text-gray-500 hover:text-white"
                  }`}
                >
                  Create Account
                </button>
                <button
                  onClick={() => { setAuthMode("login"); setErrorMsg(""); setSuccessMsg(""); }}
                  className={`flex-1 pb-3 text-sm font-bold uppercase tracking-wider transition-colors ${
                    authMode === "login" ? "text-brand-cyan border-b-2 border-brand-cyan" : "text-gray-500 hover:text-white"
                  }`}
                >
                  Sign In
                </button>
              </div>

              {/* Error and Success Banners */}
              {errorMsg && (
                <div className="p-3 mb-5 rounded-xl bg-brand-red/10 border border-brand-red/20 text-brand-red text-xs font-semibold relative z-10">
                  {errorMsg}
                </div>
              )}
              {successMsg && (
                <div className="p-3 mb-5 rounded-xl bg-brand-green/10 border border-brand-green/20 text-brand-green text-xs font-semibold flex items-center gap-2 relative z-10">
                  <CheckCircle2 className="w-4 h-4" /> {successMsg}
                </div>
              )}

              {/* Authentication Form */}
              <form onSubmit={handleAuthSubmit} className="space-y-4 relative z-10">
                {authMode === "register" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest ml-1">Full Name</label>
                      <div className="relative group">
                        <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 group-focus-within:text-brand-cyan transition-colors" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="John Doe"
                          className="w-full bg-dark-bg border border-dark-border rounded-xl py-2.5 pl-10 pr-4 text-xs text-white focus:outline-none focus:border-brand-cyan/50 transition-all"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest ml-1">Username</label>
                      <div className="relative group">
                        <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 group-focus-within:text-brand-cyan transition-colors" />
                        <input
                          type="text"
                          required
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="johndoe"
                          className="w-full bg-dark-bg border border-dark-border rounded-xl py-2.5 pl-10 pr-4 text-xs text-white focus:outline-none focus:border-brand-cyan/50 transition-all"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest ml-1">
                    {authMode === "register" ? "Email Address" : "Username / Email / Phone"}
                  </label>
                  <div className="relative group">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 group-focus-within:text-brand-cyan transition-colors" />
                    <input
                      type="text"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={authMode === "register" ? "name@example.com" : "Enter email, username, or phone"}
                      className="w-full bg-dark-bg border border-dark-border rounded-xl py-2.5 pl-10 pr-4 text-xs text-white focus:outline-none focus:border-brand-cyan/50 transition-all"
                    />
                  </div>
                </div>

                {authMode === "register" && (
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest ml-1">Phone Number (Optional)</label>
                    <div className="relative group">
                      <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 group-focus-within:text-brand-cyan transition-colors" />
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+1 (555) 000-0000"
                        className="w-full bg-dark-bg border border-dark-border rounded-xl py-2.5 pl-10 pr-4 text-xs text-white focus:outline-none focus:border-brand-cyan/50 transition-all"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest ml-1">Password</label>
                  <div className="relative group">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 group-focus-within:text-brand-cyan transition-colors" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-dark-bg border border-dark-border rounded-xl py-2.5 pl-10 pr-4 text-xs text-white focus:outline-none focus:border-brand-cyan/50 transition-all"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 bg-brand-cyan text-dark-bg font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-brand-cyan/90 transition-all shadow-glow-cyan text-xs mt-4"
                >
                  {authMode === "register" ? "Register & Setup Profile" : "Sign In to Dashboard"} <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              {/* Divider */}
              <div className="relative my-6 z-10">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-dark-border"></span>
                </div>
                <div className="relative flex justify-center text-[10px]">
                  <span className="bg-dark-card px-4 text-gray-500 font-bold uppercase tracking-widest">Or continue with</span>
                </div>
              </div>

              {/* Google Sign In Option */}
              <div className="relative z-10">
                <button
                  onClick={handleGoogleSignIn}
                  className="w-full flex items-center justify-center gap-3 py-3 bg-dark-bg border border-dark-border rounded-xl text-xs text-white font-bold hover:bg-white/5 transition-all"
                >
                  {/* Official Google G logo */}
                  <svg className="w-4 h-4" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  Sign In with Google
                </button>
              </div>

              {/* Privacy Footer */}
              <div className="mt-6 p-4 rounded-2xl bg-brand-cyan/5 border border-brand-cyan/10 flex items-center gap-3 relative z-10">
                <ShieldCheck className="w-5 h-5 text-brand-cyan shrink-0" />
                <p className="text-[9px] text-gray-400 leading-relaxed">
                  Your data is protected. All profiles start from scratch ("Yet to start") with no dummy records.
                </p>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
export function LayoutWrapper({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div>Loading PlacExpert-AI...</div>}>
      <LayoutWrapperContent>{children}</LayoutWrapperContent>
    </Suspense>
  );
}