"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  LogIn,
  Mail,
  UserCheck,
  X,
} from "lucide-react";
import { BRAND } from "@/lib/config/brand";
import { ProvenaLogoMark } from "@/components/ProvenaLogo";
import { ScrollReveal } from "@/components/ScrollReveal";

type PortalKey = "student" | "officer" | "recruiter";

interface PortalConfig {
  key: PortalKey;
  shortLabel: string;
  portalTitle: string;
  person: string;
  meta: string;
  tagline: string;
  email: string;
  password: string;
  dest: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  Icon: typeof GraduationCap;
}

const PORTALS: PortalConfig[] = [
  {
    key: "student",
    shortLabel: "Student",
    portalTitle: "Student Portal",
    person: "Rahul Mehta",
    meta: "CSE 2027 · CGPA 7.4",
    tagline: "Skill proof, company radar, mock drives and roadmaps.",
    email: "rahul.mehta@hit.edu.in",
    password: "provena-demo",
    dest: "/student/today",
    accentBg: "bg-[#EAF2EE]",
    accentText: "text-[#1E4D3B]",
    accentBorder: "border-[#C5DDD2]",
    Icon: GraduationCap,
  },
  {
    key: "officer",
    shortLabel: "Officer",
    portalTitle: "T&P Officer Portal",
    person: "Dr. Kavita Deshmukh",
    meta: "Harbour Institute of Technology",
    tagline: "Versioned rules, approval tray, fairness and audit chain.",
    email: "kavita.deshmukh@hit.edu.in",
    password: "provena-demo",
    dest: "/officer/desk",
    accentBg: "bg-[#FBF3E7]",
    accentText: "text-[#9A5E19]",
    accentBorder: "border-[#EAD4B3]",
    Icon: Building2,
  },
  {
    key: "recruiter",
    shortLabel: "Recruiter",
    portalTitle: "Recruiter Portal",
    person: "Ananya Nair",
    meta: "Infosys Technologies · Approved",
    tagline: "Search consented verified candidates and propose shortlists.",
    email: "ananya.nair@infosys.example",
    password: "provena-demo",
    dest: "/recruiter/search",
    accentBg: "bg-[#EFF4F8]",
    accentText: "text-[#1E3A5F]",
    accentBorder: "border-[#C9D8E8]",
    Icon: UserCheck,
  },
];

const COMPARISON_TABS = [
  {
    id: "claims",
    label: "Unverified PDFs",
    stat: "56%",
    tagline: "Replace resume guesswork with verifiable evidence.",
    withoutTitle: "Same words on every resume",
    withoutBody: "Hard to separate real builds from copied bullet points.",
    withTitle: "Evidence-backed skill ledger",
    withBody: "GitHub, LeetCode, links and tests verify every skill.",
  },
  {
    id: "spreadsheets",
    label: "Manual Excel",
    stat: "100%",
    tagline: "Reproducible rules and full audit history.",
    withoutTitle: "Opaque eligibility filters",
    withoutBody: "Shifting cutoffs leave appeals unanswered.",
    withTitle: "Versioned rules and approval tray",
    withBody: "Agents propose lists; officers approve or override with logs.",
  },
  {
    id: "shortlists",
    label: "Blind Shortlists",
    stat: "4/5ths",
    tagline: "Explainable ordering with built-in fairness checks.",
    withoutTitle: "Black-box screening",
    withoutBody: "Gaps surface only after companies arrive on campus.",
    withTitle: "Proactive roadmaps and fair matching",
    withBody: "Skill radars guide prep; fairness checks flag disparities.",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const heroRef = useRef<HTMLDivElement>(null);

  const [portalOpen, setPortalOpen] = useState(false);
  const [selectedPortal, setSelectedPortal] = useState<PortalKey>("student");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState(PORTALS[0].email);
  const [password, setPassword] = useState(PORTALS[0].password);
  const [showPassword, setShowPassword] = useState(false);
  const [branch, setBranch] = useState("CSE");
  const [dob, setDob] = useState("2005-05-12");
  const [loadingRole, setLoadingRole] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTabId, setActiveTabId] = useState("claims");

  const activePortalIndex = Math.max(
    0,
    PORTALS.findIndex((p) => p.key === selectedPortal)
  );
  const activePortal = PORTALS[activePortalIndex];
  const ActiveIcon = activePortal.Icon;

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".hero-stagger", {
        y: 12,
        opacity: 0,
        duration: 0.45,
        stagger: 0.06,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });
    }, heroRef);
    return () => ctx.revert();
  }, []);

  useEffect(() => {
    if (!portalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPortalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [portalOpen]);

  function openPortal(portalKey: PortalKey = selectedPortal) {
    selectPortal(portalKey);
    setPortalOpen(true);
  }

  function selectPortal(portalKey: PortalKey) {
    const cfg = PORTALS.find((p) => p.key === portalKey) ?? PORTALS[0];
    setSelectedPortal(portalKey);
    setMode("signin");
    setEmail(cfg.email);
    setPassword(cfg.password);
    setError(null);
  }

  async function enterAsRole(role: PortalKey, dest: string) {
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
    } finally {
      setLoadingRole(null);
    }
  }

  async function handlePortalSubmit(e: React.FormEvent) {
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
      setPortalOpen(false);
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
    } finally {
      setLoadingRole(null);
    }
  }

  const activeComp = COMPARISON_TABS.find((t) => t.id === activeTabId) ?? COMPARISON_TABS[0];

  return (
    <div ref={heroRef} className="min-h-screen pb-16">
      {/* Floating Capsule Navbar with Portal Login Trigger */}
      <div className="fixed top-3 left-0 right-0 z-50 px-4 sm:px-6 lg:px-8 flex justify-center pointer-events-none">
        <header className="pointer-events-auto w-full max-w-7xl bg-white/95 backdrop-blur-md border border-[#DDD6C7] rounded-full py-2 px-5 sm:px-7 shadow-[0_4px_16px_rgba(0,0,0,0.05)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ProvenaLogoMark className="w-8 h-8 shadow-xs rounded-[7px]" />
            <span className="text-[20px] font-extrabold tracking-tight text-[#15201A]">
              {BRAND.name}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => openPortal("student")}
              className="btn-outline py-1.5 px-4 text-[14px] min-h-[38px] rounded-full"
            >
              <LogIn className="w-4 h-4 text-[#1E4D3B]" />
              <span>Login Portal</span>
            </button>
            <button
              type="button"
              onClick={() => enterAsRole("student", "/student/today")}
              className="btn-emerald py-1.5 px-4 text-[14px] min-h-[38px] rounded-full"
            >
              Launch Demo
            </button>
          </div>
        </header>
      </div>

      {/* Animated 3-Portal Sign-In Modal (triggered from Navbar) */}
      {portalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#15201A]/35 backdrop-blur-xs animate-archetype-fade"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPortalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Portal sign in"
            className="studio-desk w-full max-w-md p-6 sm:p-7 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ProvenaLogoMark className="w-7 h-7 rounded-[6px]" />
                <span className="text-[17px] font-extrabold text-[#15201A]">
                  Sign in to Provena
                </span>
              </div>
              <button
                type="button"
                aria-label="Close sign in"
                onClick={() => setPortalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#5C6860] hover:bg-[#F2EFE7] hover:text-[#15201A] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sliding Segmented Portal Selector */}
            <div
              className="relative grid grid-cols-3 bg-[#F2EFE7] border border-[#E2DCD0] p-1 rounded-xl"
              role="tablist"
              aria-label="Select sign-in portal"
            >
              <div
                aria-hidden="true"
                className="absolute top-1 bottom-1 w-[calc((100%-8px)/3)] rounded-lg bg-[#1E4D3B] shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  left: "4px",
                  transform: `translateX(${activePortalIndex * 100}%)`,
                }}
              />
              {PORTALS.map((portal) => {
                const Icon = portal.Icon;
                const isActive = selectedPortal === portal.key;
                return (
                  <button
                    key={portal.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => selectPortal(portal.key)}
                    className={`relative z-10 min-h-[40px] px-2 rounded-lg inline-flex items-center justify-center gap-1.5 text-[13.5px] font-bold transition-colors duration-200 cursor-pointer ${
                      isActive ? "text-white" : "text-[#525866] hover:text-[#15201A]"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{portal.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Animated Portal Form */}
            <div
              key={`${activePortal.key}-${mode}`}
              className="animate-archetype-fade space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${activePortal.accentBg} ${activePortal.accentBorder} ${activePortal.accentText}`}
                  >
                    <ActiveIcon className="w-5 h-5" />
                  </span>
                  <div>
                    <h2 className="text-[18px] font-extrabold text-[#15201A] leading-tight">
                      {mode === "signup" ? "Create student account" : activePortal.portalTitle}
                    </h2>
                    <p className="text-[13px] text-[#5C6860]">{activePortal.person}</p>
                  </div>
                </div>
                {mode === "signin" && (
                  <span className="text-[12px] font-semibold px-2.5 py-1 rounded-full bg-[#EAF2EE] border border-[#C5DDD2] text-[#1E4D3B]">
                    Autofilled
                  </span>
                )}
              </div>

              <form onSubmit={handlePortalSubmit} className="space-y-3.5">
                {mode === "signup" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[13px] font-semibold text-[#15201A]">Full name</span>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Riya Deshmukh"
                        className="w-full min-h-[42px] px-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14.5px] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[13px] font-semibold text-[#15201A]">Branch</span>
                      <select
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        className="w-full min-h-[42px] px-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14.5px] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                      >
                        <option value="CSE">CSE</option>
                        <option value="IT">IT</option>
                        <option value="ECE">ECE</option>
                        <option value="Mechanical">Mechanical</option>
                      </select>
                    </label>
                  </div>
                )}

                <label className="block space-y-1">
                  <span className="text-[13px] font-semibold text-[#15201A]">
                    {activePortal.key === "recruiter" ? "Work email" : "College email"}
                  </span>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#5C6860] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full min-h-[44px] pl-10 pr-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14.5px] text-[#15201A] focus:bg-white focus:border-[#1E4D3B] focus:outline-none transition-colors"
                    />
                  </div>
                </label>

                <div className={`grid grid-cols-1 gap-3 ${mode === "signup" ? "sm:grid-cols-2" : ""}`}>
                  <label className="block space-y-1">
                    <span className="text-[13px] font-semibold text-[#15201A]">Password</span>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#5C6860] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full min-h-[44px] pl-10 pr-10 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14.5px] text-[#15201A] focus:bg-white focus:border-[#1E4D3B] focus:outline-none transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5C6860] hover:text-[#15201A] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </label>

                  {mode === "signup" && (
                    <label className="block space-y-1">
                      <span className="text-[13px] font-semibold text-[#15201A]">Date of birth</span>
                      <input
                        type="date"
                        required
                        value={dob}
                        onChange={(e) => setDob(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14px] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                      />
                    </label>
                  )}
                </div>

                {error && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-[13.5px] font-semibold text-rose-700">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loadingRole !== null}
                  className="btn-emerald w-full"
                >
                  <span>
                    {loadingRole === "email"
                      ? "Signing in..."
                      : mode === "signup"
                        ? "Create account"
                        : `Sign in to ${activePortal.portalTitle}`}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="flex items-center justify-between pt-2 border-t border-[#E5E0D5] text-[13px]">
                {activePortal.key === "student" ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (mode === "signin") {
                        setMode("signup");
                        setEmail("");
                        setPassword("");
                      } else {
                        selectPortal("student");
                      }
                    }}
                    className="font-semibold text-[#1E4D3B] hover:text-[#C27824] cursor-pointer"
                  >
                    {mode === "signin" ? "New student? Sign up" : "Back to sign in"}
                  </button>
                ) : (
                  <span className="text-[#5C6860]">Testing credentials ready</span>
                )}
                <span className="text-[#5C6860] text-[12.5px]">{activePortal.shortLabel} access</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Clean Centered Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 sm:pt-36 pb-10">
        <div className="max-w-3xl mx-auto text-center space-y-6">
          <div className="hero-stagger inline-flex pill-emerald text-[13px]">
            Evidence-Backed Placement Intelligence
          </div>

          <h1 className="hero-stagger text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-[#15201A] leading-[1.1]">
            Your skills, with{" "}
            <span className="font-serif-accent italic text-[#1E4D3B]">proof</span>
            <br />
            never unverified claims
          </h1>

          <p className="hero-stagger text-[17px] text-[#5C6860] max-w-2xl mx-auto leading-relaxed">
            GitHub, LeetCode, and quick verification tests compiled into one tamper-evident ledger for students, officers, and recruiters.
          </p>

          <div className="hero-stagger pt-2 flex flex-wrap items-center justify-center gap-3.5">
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
              onClick={() => openPortal("student")}
              className="btn-moondust"
            >
              Open Login Portal
            </button>
          </div>
        </div>

        {/* Clean Metrics Strip (proportional sans typography) */}
        <div className="hero-stagger mt-12 max-w-4xl mx-auto rounded-2xl bg-[#F0EDE4]/85 border border-[#E5E0D5] px-6 py-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            <div>
              <div className="text-2xl font-extrabold text-[#1E4D3B]">55 Skills</div>
              <div className="text-[13.5px] font-medium text-[#5C6860]">Verified Taxonomy</div>
            </div>
            <div className="md:border-l border-[#DDD6C7]">
              <div className="text-2xl font-extrabold text-[#1E4D3B]">5 States</div>
              <div className="text-[13.5px] font-medium text-[#5C6860]">Claimed to Verified</div>
            </div>
            <div className="md:border-l border-[#DDD6C7]">
              <div className="text-2xl font-extrabold text-[#C27824]">100%</div>
              <div className="text-[13.5px] font-medium text-[#5C6860]">Human Review</div>
            </div>
            <div className="md:border-l border-[#DDD6C7]">
              <div className="text-2xl font-extrabold text-[#1E4D3B]">DPDP Ready</div>
              <div className="text-[13.5px] font-medium text-[#5C6860]">Tenant Isolation</div>
            </div>
          </div>
        </div>
      </section>

      {/* Three Workspace Entry Cards */}
      <ScrollReveal direction="up">
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="section-heading">Choose a portal</h2>
            <span className="text-[13.5px] text-[#5C6860]">Quick access</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {PORTALS.map((portal) => {
              const Icon = portal.Icon;
              return (
                <button
                  key={portal.key}
                  type="button"
                  disabled={loadingRole !== null}
                  onClick={() => enterAsRole(portal.key, portal.dest)}
                  className="studio-card hover-lift p-6 text-left cursor-pointer group flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[13px] font-bold px-2.5 py-1 rounded-full border ${portal.accentBg} ${portal.accentBorder} ${portal.accentText}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {portal.portalTitle}
                      </span>
                      <ArrowRight className="w-4 h-4 text-[#5C6860] group-hover:text-[#1E4D3B] group-hover:translate-x-1 transition-all" />
                    </div>
                    <div>
                      <p className="text-[20px] font-extrabold text-[#15201A]">{portal.person}</p>
                      <p className="text-[13.5px] text-[#5C6860]">{portal.meta}</p>
                    </div>
                    <p className="text-[14.5px] text-[#15201A] leading-relaxed">{portal.tagline}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </ScrollReveal>

      {/* Compact Comparison Desk */}
      <ScrollReveal direction="up" delay={60}>
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="studio-desk">
            <div className="bg-[#FAF9F6] border-b border-[#E5E0D5] px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex bg-[#F2EFE7] p-1 rounded-xl border border-[#E2DCD0] gap-1">
                {COMPARISON_TABS.map((tab) => {
                  const active = tab.id === activeTabId;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTabId(tab.id)}
                      className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-semibold transition-all cursor-pointer ${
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

              <div className="pill-emerald">
                <span className="text-[#4F6B5D] font-semibold">Impact</span>
                <span className="font-extrabold text-[#1E4D3B]">{activeComp.stat}</span>
              </div>
            </div>

            <div key={activeComp.id} className="p-6 animate-archetype-fade">
              <p className="text-[14.5px] text-[#5C6860] mb-4">{activeComp.tagline}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-rose-50/70 border border-rose-200 p-4 space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[12.5px] font-bold uppercase text-rose-700">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Without Provena</span>
                  </div>
                  <h3 className="text-[17px] font-bold text-[#15201A]">{activeComp.withoutTitle}</h3>
                  <p className="text-[14px] text-[#5C6860]">{activeComp.withoutBody}</p>
                </div>

                <div className="rounded-xl bg-[#EAF2EE]/70 border border-[#C5DDD2] p-4 space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[12.5px] font-bold uppercase text-[#1E4D3B]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>With Provena</span>
                  </div>
                  <h3 className="text-[17px] font-bold text-[#15201A]">{activeComp.withTitle}</h3>
                  <p className="text-[14px] text-[#5C6860]">{activeComp.withBody}</p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </ScrollReveal>
    </div>
  );
}
