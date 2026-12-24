"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  GraduationCap,
  UserCheck,
} from "lucide-react";
import { BRAND } from "@/lib/config/brand";
import { ProvenaLogoMark } from "@/components/ProvenaLogo";
import { ScrollReveal } from "@/components/ScrollReveal";

const DEMO_SLIPS = [
  {
    role: "student" as const,
    roleTitle: "Student Workspace",
    person: "Rahul Mehta",
    meta: "CSE 2027 · CGPA 7.4 · 1 backlog",
    line: "Verify SQL, inspect evidence threads, and plan for Infosys.",
    dest: "/student/today",
    Icon: GraduationCap,
  },
  {
    role: "officer" as const,
    roleTitle: "T&P Officer Desk",
    person: "Dr. Kavita Deshmukh",
    meta: "Harbour Institute of Technology, Mumbai",
    line: "Review AI proposals, set eligibility rules, and audit fairness.",
    dest: "/officer/desk",
    Icon: Building2,
  },
  {
    role: "recruiter" as const,
    roleTitle: "Recruiter Portal",
    person: "Ananya Nair",
    meta: "Infosys Technologies · Approved",
    line: "Search consented students by verified proof and shortlist.",
    dest: "/recruiter/search",
    Icon: UserCheck,
  },
];

const COMPARISON_TABS = [
  {
    id: "claims",
    label: "Unverified Claims",
    stat: "56%",
    tagline: "employability gap caused by match-by-resume guesswork",
    withoutTitle: "Same Four Words on Every Resume",
    withoutBody: "Two students list Python and SQL — one built five repositories, the other watched one video.",
    withoutResult: "Honest students get screened out",
    withTitle: "Evidence-Backed Skill Ledger",
    withBody: "GitHub commits, LeetCode solves, and 10-question tests stamp every skill with a verifiable trail.",
    withResult: "Proof replaces guesswork",
  },
  {
    id: "spreadsheets",
    label: "Manual Spreadsheets",
    stat: "0",
    tagline: "audit trail when eligibility runs on ad-hoc Excel filters",
    withoutTitle: "Silent Rules & Clashing Drives",
    withoutBody: "Eligibility thresholds shift per drive and nobody can reproduce why a student was dropped.",
    withoutResult: "Appeals have no answer",
    withTitle: "Versioned Rules & Approval Tray",
    withBody: "AI agents prepare eligibility lists against versioned rules; a human officer approves every call.",
    withResult: "Every decision reproducible",
  },
  {
    id: "shortlists",
    label: "Blind Shortlists",
    stat: "100%",
    tagline: "transparent ordering rules with zero hidden black-box scores",
    withoutTitle: "Opaque Ranking & Late Training",
    withoutBody: "Colleges discover missing Docker or SQL skills only after companies arrive on campus.",
    withoutResult: "Reactive workshops arrive late",
    withTitle: "Proactive Roadmaps & Reason Codes",
    withBody: "Students see what to prove before the drive, and recruiters see exact evidence behind every match.",
    withResult: "Fair, explainable hiring",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const heroRef = useRef<HTMLDivElement>(null);
  const [loadingRole, setLoadingRole] = useState<string | null>(null);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [activeTabId, setActiveTabId] = useState("claims");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("rahul.mehta@hit.edu.in");
  const [password, setPassword] = useState("provena-demo");
  const [branch, setBranch] = useState("CSE");
  const [dob, setDob] = useState("2005-05-12");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".hero-stagger", {
        y: 12,
        duration: 0.5,
        stagger: 0.07,
        ease: "power2.out",
        clearProps: "transform",
      });
    }, heroRef);
    return () => ctx.revert();
  }, []);

  async function enterAsRole(role: "student" | "officer" | "recruiter", dest: string) {
    setLoadingRole(role);
    setError(null);
    try {
      const res = await fetch("/api/auth/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        const d = await res.json();
        setError(d.error ?? "Could not sign in");
        return;
      }
      router.push(dest);
      router.refresh();
    } finally {
      setLoadingRole(null);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoadingRole("email");
    try {
      const endpoint = mode === "signin" ? "/api/auth/login" : "/api/auth/signup";
      const payload =
        mode === "signin" ? { email, password } : { name, email, password, branch, dob };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Authentication failed");
        return;
      }
      if (data.redirectTo) {
        router.push(data.redirectTo);
      } else {
        const dest =
          data.role === "officer"
            ? "/officer/desk"
            : data.role === "recruiter"
              ? "/recruiter/search"
              : "/student/today";
        router.push(dest);
      }
      router.refresh();
    } finally {
      setLoadingRole(null);
    }
  }

  const activeComp = COMPARISON_TABS.find((t) => t.id === activeTabId) ?? COMPARISON_TABS[0];

  return (
    <div ref={heroRef} className="min-h-screen pb-16">
      {/* Floating Capsule Navbar */}
      <div className="fixed top-3 left-0 right-0 z-50 px-4 sm:px-6 lg:px-8 flex justify-center pointer-events-none">
        <header className="pointer-events-auto w-full max-w-7xl bg-white/95 backdrop-blur-md border border-[#DDD6C7] rounded-full py-2.5 px-5 sm:px-7 shadow-[0_4px_16px_rgba(0,0,0,0.05)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ProvenaLogoMark className="w-8 h-8 shadow-xs rounded-[7px]" />
            <span className="text-[20px] font-extrabold tracking-tight text-[#15201A]">
              {BRAND.name}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="pill-stone font-mono-proof">
              {BRAND.demoTag}
            </span>
            <button
              type="button"
              onClick={() => enterAsRole("student", "/student/today")}
              className="btn-emerald py-1.5 px-4 text-[14px] min-h-[38px]"
            >
              Launch Demo
            </button>
          </div>
        </header>
      </div>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 sm:pt-32 pb-10">
        <div className="max-w-4xl mx-auto text-center space-y-5">
          <div className="hero-stagger inline-flex items-center gap-2 px-4 py-1.5 bg-emerald-50 border border-emerald-200 rounded-full shadow-xs">
            <span className="w-2 h-2 bg-emerald-500 rounded-full animate-telemetry-pulse" />
            <span className="text-[14px] font-semibold text-emerald-700">
              Evidence-Backed Campus Placement Intelligence
            </span>
          </div>

          <h1 className="hero-stagger text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-[#15201A] leading-[1.1]">
            Your skills, with{" "}
            <span className="font-serif-accent italic text-[#1E4D3B]">proof</span> — never unverified claims
          </h1>

          <p className="hero-stagger text-[17px] sm:text-[18px] text-[#5C6860] max-w-2xl mx-auto leading-relaxed">
            Turn GitHub code, LeetCode solves, and quick verification tests into one student-owned ledger that placement officers and recruiters can trust.
          </p>

          <div className="hero-stagger pt-2 flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              disabled={loadingRole !== null}
              onClick={() => enterAsRole("student", "/student/today")}
              className="btn-emerald"
            >
              <span>Enter as Rahul Mehta (Student)</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowEmailForm((v) => !v)}
              className="btn-moondust"
            >
              {showEmailForm ? "Hide email sign-in" : "Sign in with college email"}
            </button>
          </div>
        </div>

        {/* 4-Column Tradeverse Stats Bar */}
        <div className="hero-stagger mt-10 bg-[#F0EDE4] border border-[#E5E0D5] rounded-2xl p-5 shadow-xs max-w-5xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            <div>
              <div className="font-mono-proof text-2xl font-extrabold text-[#1E4D3B]">55</div>
              <div className="text-[14px] font-medium text-[#5C6860]">Taxonomy Skills</div>
            </div>
            <div className="md:border-l border-[#E5E0D5]">
              <div className="font-mono-proof text-2xl font-extrabold text-[#1E4D3B]">5 States</div>
              <div className="text-[14px] font-medium text-[#5C6860]">Claimed to Verified</div>
            </div>
            <div className="md:border-l border-[#E5E0D5]">
              <div className="font-mono-proof text-2xl font-extrabold text-[#1E4D3B]">100%</div>
              <div className="text-[14px] font-medium text-[#5C6860]">Human-Approved Decisions</div>
            </div>
            <div className="md:border-l border-[#E5E0D5]">
              <div className="font-mono-proof text-2xl font-extrabold text-[#1E4D3B]">DPDP 2023</div>
              <div className="text-[14px] font-medium text-[#5C6860]">Consent &amp; RLS Isolation</div>
            </div>
          </div>
        </div>
      </section>

      {/* Email Form Modal/Panel if opened */}
      {showEmailForm && (
        <section className="max-w-xl mx-auto px-4 mb-10 animate-archetype-fade">
          <form onSubmit={handleEmailSubmit} className="studio-desk p-6 space-y-4">
            <div className="flex gap-4 border-b border-[#E5E0D5] pb-2">
              <button
                type="button"
                onClick={() => setMode("signin")}
                className={`text-[15px] font-semibold pb-1 cursor-pointer ${
                  mode === "signin" ? "border-b-2 border-[#C27824] text-[#15201A]" : "text-[#5C6860]"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => setMode("signup")}
                className={`text-[15px] font-semibold pb-1 cursor-pointer ${
                  mode === "signup" ? "border-b-2 border-[#C27824] text-[#15201A]" : "text-[#5C6860]"
                }`}
              >
                New student sign up
              </button>
            </div>

            {mode === "signup" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-[14px] font-semibold">Full name</span>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Riya Deshmukh"
                    className="mt-1 w-full min-h-[44px] px-3 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
                  />
                </label>
                <label className="block">
                  <span className="text-[14px] font-semibold">Branch</span>
                  <select
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="mt-1 w-full min-h-[44px] px-3 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
                  >
                    <option value="CSE">CSE</option>
                    <option value="IT">IT</option>
                    <option value="ECE">ECE</option>
                    <option value="Mechanical">Mechanical</option>
                  </select>
                </label>
              </div>
            )}

            <label className="block">
              <span className="text-[14px] font-semibold">College email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full min-h-[44px] px-3 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-[14px] font-semibold">Password</span>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full min-h-[44px] px-3 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
                />
              </label>

              {mode === "signup" && (
                <label className="block">
                  <span className="text-[14px] font-semibold">Date of birth</span>
                  <input
                    type="date"
                    required
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="mt-1 w-full min-h-[44px] px-3 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
                  />
                </label>
              )}
            </div>

            {error && <p className="text-[15px] text-rose-700 font-semibold">{error}</p>}

            <button type="submit" disabled={loadingRole !== null} className="btn-emerald">
              {mode === "signin" ? "Sign in" : "Create account & review consent"}
            </button>
          </form>
        </section>
      )}

      {/* Three Workspace Entry Cards */}
      <ScrollReveal direction="up">
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="section-heading">Pick a workspace to enter</h2>
            <span className="text-[14px] text-[#5C6860]">1-click demo switch</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {DEMO_SLIPS.map((slip) => {
              const Icon = slip.Icon;
              return (
                <button
                  key={slip.role}
                  type="button"
                  disabled={loadingRole !== null}
                  onClick={() => enterAsRole(slip.role, slip.dest)}
                  className="studio-desk p-6 text-left hover:border-[#1E4D3B] hover:-translate-y-0.5 transition-all cursor-pointer group"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[#1E4D3B]">
                      <Icon className="w-4 h-4" />
                      <span>{slip.roleTitle}</span>
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#5C6860] group-hover:text-[#1E4D3B] group-hover:translate-x-1 transition-all" />
                  </div>
                  <p className="mt-3 text-[22px] font-extrabold text-[#15201A]">{slip.person}</p>
                  <p className="mt-0.5 font-mono-proof text-[14px] text-[#5C6860]">{slip.meta}</p>
                  <p className="mt-3 text-[15px] text-[#15201A]">{slip.line}</p>
                </button>
              );
            })}
          </div>
        </section>
      </ScrollReveal>

      {/* Tradeverse-Style Interactive Comparison Desk */}
      <ScrollReveal direction="up" delay={80}>
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="studio-desk">
            <div className="bg-[#F5F6FA] border-b border-[#DDE1EC] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex bg-[#E7ECF5] p-1 rounded-2xl border border-[#D4DAE6] gap-1">
                {COMPARISON_TABS.map((tab) => {
                  const active = tab.id === activeTabId;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTabId(tab.id)}
                      className={`px-4 py-2 rounded-xl text-[14px] font-semibold transition-all cursor-pointer ${
                        active
                          ? "bg-[#1E4D3B] text-white shadow-xs"
                          : "text-[#525866] hover:text-[#15201A]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="pill-emerald font-mono-proof">
                <span className="text-[#4F6B5D] font-semibold">Benchmark</span>
                <span className="font-extrabold text-[#1E4D3B]">{activeComp.stat}</span>
              </div>
            </div>

            <div key={activeComp.id} className="p-6 sm:p-8 animate-archetype-fade">
              <p className="text-[16px] text-[#5C6860] mb-5">{activeComp.tagline}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="rounded-2xl bg-rose-50/70 border border-rose-200 p-5 space-y-2">
                  <div className="inline-flex items-center gap-2 text-[14px] font-bold text-rose-700">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Without Provena</span>
                  </div>
                  <h3 className="text-[20px] font-bold text-[#15201A]">{activeComp.withoutTitle}</h3>
                  <p className="text-[15px] text-[#5C6860]">{activeComp.withoutBody}</p>
                  <p className="pt-1 font-mono-proof text-[14px] font-semibold text-rose-700">
                    Outcome: {activeComp.withoutResult}
                  </p>
                </div>

                <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-5 space-y-2">
                  <div className="inline-flex items-center gap-2 text-[14px] font-bold text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>With Provena</span>
                  </div>
                  <h3 className="text-[20px] font-bold text-[#15201A]">{activeComp.withTitle}</h3>
                  <p className="text-[15px] text-[#5C6860]">{activeComp.withBody}</p>
                  <p className="pt-1 font-mono-proof text-[14px] font-semibold text-emerald-700">
                    Outcome: {activeComp.withResult}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </ScrollReveal>
    </div>
  );
}
