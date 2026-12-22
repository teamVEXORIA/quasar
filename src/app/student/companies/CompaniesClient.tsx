"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Calendar, CheckCircle2, FileText, Sparkles, XCircle } from "lucide-react";
import { SkillRibbon, type RibbonSegment } from "@/components/SkillRibbon";
import { ScrollReveal } from "@/components/ScrollReveal";
import type { RoleGapAnalysis } from "@/lib/match/gap";

export interface CompanyFitCard {
  driveId: string;
  roleId: string;
  companyName: string;
  title: string;
  stage: string;
  mode: string;
  packageRange: string;
  minCgpa: number;
  maxBacklogs: number;
  windowStartIso: string;
  matchScore: number;
  verifiedCount: number;
  partialCount: number;
  missingCount: number;
  totalRequired: number;
  mustMet: number;
  mustTotal: number;
  ribbonSegments: RibbonSegment[];
  hasActiveRoadmap: boolean;
  eligibility: {
    eligible: boolean;
    ruleVersion: number;
    failed: string[];
  } | null;
}

interface JdExtractResponse {
  ok: boolean;
  usedFixture: boolean;
  skills: Array<{
    skillId: string;
    skillName: string;
    importance: "must" | "should" | "nice";
    level: "basic" | "working" | "strong";
  }>;
  gap: RoleGapAnalysis | null;
}

export function CompaniesClient({ companies }: { companies: CompanyFitCard[] }) {
  const [jdOpen, setJdOpen] = useState(false);
  const [jdText, setJdText] = useState("");
  const [jdLoading, setJdLoading] = useState(false);
  const [jdError, setJdError] = useState<string | null>(null);
  const [jdResult, setJdResult] = useState<JdExtractResponse | null>(null);

  async function handleExtractJd(e: React.FormEvent) {
    e.preventDefault();
    setJdError(null);
    setJdLoading(true);
    try {
      const res = await fetch("/api/jd/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jdText }),
      });
      const json = await res.json();
      if (!res.ok) {
        setJdError(json.error ?? "Could not analyze this job description.");
      } else {
        setJdResult(json as JdExtractResponse);
      }
    } catch {
      setJdError("Network error while analyzing the job description.");
    } finally {
      setJdLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & JD Analyzer toggle */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
            Match Layer · Best-Fit Ranking
          </p>
          <h1 className="page-title mt-1">Companies that fit you</h1>
          <p className="mt-1.5 text-[16px] text-[#5C6860] max-w-2xl">
            Ranked by your verified skill proof. Open any role to read the full JD, inspect the 4-block gap breakdown, and build a dated roadmap.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setJdOpen((prev) => !prev)}
          className={jdOpen ? "btn-moondust" : "btn-emerald"}
        >
          <Sparkles className="w-4 h-4" />
          <span>{jdOpen ? "Hide JD Analyzer" : "Analyze pasted JD"}</span>
        </button>
      </div>

      {/* Optional External JD Analyzer */}
      {jdOpen && (
        <section className="studio-desk p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="section-heading">Check your fit against any job description</h2>
              <p className="mt-1 text-[15px] text-[#5C6860]">
                Paste text from an off-campus or internship JD. We extract required skills and compute your live gap without modifying your profile.
              </p>
            </div>
          </div>

          <form onSubmit={handleExtractJd} className="space-y-4">
            <textarea
              value={jdText}
              onChange={(e) => setJdText(e.target.value)}
              rows={5}
              required
              minLength={15}
              placeholder="Example: Hiring Backend Engineers with strong Python, PostgreSQL, SQL, and Docker experience. Redis and Kubernetes are a plus."
              className="w-full rounded-2xl border border-[#DDD6C7] bg-white px-4 py-3 text-[15px] text-[#15201A] placeholder:text-[#8E9690] focus:outline-none focus:ring-2 focus:ring-[#1E4D3B]/30 focus:border-[#1E4D3B]"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={jdLoading} className="btn-emerald disabled:opacity-60">
                <FileText className="w-4 h-4" />
                <span>{jdLoading ? "Analyzing..." : "Extract skills & score fit"}</span>
              </button>
              {jdError && <p className="text-[14px] font-semibold text-rose-700">{jdError}</p>}
            </div>
          </form>

          {jdResult && jdResult.gap && (
            <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono-proof text-[14px] text-[#5C6860]">
                    {jdResult.skills.length} skills extracted{jdResult.usedFixture ? " · deterministic matcher" : ""}
                  </p>
                  <h3 className="text-[20px] font-extrabold text-[#15201A]">
                    Estimated fit: {jdResult.gap.matchScore}%
                  </h3>
                </div>
                <div className="bg-[#111114] text-white px-4 py-1.5 rounded-full font-mono-proof text-[14px] font-bold">
                  {jdResult.gap.verifiedCount} / {jdResult.gap.totalRequired} verified
                </div>
              </div>

              {jdResult.gap.ribbonSegments.length > 0 && (
                <SkillRibbon segments={jdResult.gap.ribbonSegments} />
              )}

              <div className="flex flex-wrap gap-2">
                {jdResult.skills.map((sk) => (
                  <span
                    key={sk.skillId}
                    className={`px-3 py-1 rounded-full text-[14px] font-semibold border ${
                      sk.importance === "must"
                        ? "bg-white border-[#1E4D3B] text-[#1E4D3B]"
                        : sk.importance === "nice"
                          ? "bg-[#F0EDE4] border-[#DDD6C7] text-[#5C6860]"
                          : "bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]"
                    }`}
                  >
                    {sk.skillName} · {sk.importance}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Ranked Best-Fit Cards */}
      <div className="grid grid-cols-1 gap-5">
        {companies.map((item, idx) => {
          const visitDate = new Date(item.windowStartIso).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
          });

          return (
            <ScrollReveal key={item.driveId} direction="up" delay={idx * 60}>
              <article className="studio-desk p-6 sm:p-7 space-y-5 hover:border-[#1E4D3B]/60 transition-colors">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-proof text-[14px] px-2.5 py-0.5 rounded-full bg-[#F0EDE4] border border-[#E5E0D5] text-[#5C6860]">
                        Rank #{idx + 1}
                      </span>
                      <span className="font-mono-proof text-[14px] text-[#5C6860]">
                        {item.packageRange}
                      </span>
                      <span className="text-[14px] text-[#5C6860]">· {item.mode}</span>
                      {item.hasActiveRoadmap && (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[14px] font-semibold">
                          Roadmap active
                        </span>
                      )}
                    </div>
                    <h2 className="text-[24px] font-extrabold tracking-tight text-[#15201A]">
                      {item.companyName} — {item.title}
                    </h2>
                    <p className="inline-flex items-center gap-1.5 text-[15px] text-[#5C6860]">
                      <Calendar className="w-4 h-4 text-[#C27824]" />
                      <span>
                        Visit {visitDate} · Min CGPA {item.minCgpa.toFixed(1)} · Max backlogs {item.maxBacklogs}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3 bg-[#111114] border border-[#3F3F46] px-4 py-2.5 rounded-2xl text-white shrink-0">
                    <span className="text-[14px] text-[#A1A1AA] font-semibold">Fit</span>
                    <span className="font-mono-proof text-[20px] font-extrabold text-emerald-400">
                      {item.matchScore}%
                    </span>
                  </div>
                </div>

                {/* Weighted Skill Ribbon */}
                <SkillRibbon segments={item.ribbonSegments} />

                {/* Metrics & Actions */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#E5E0D5]">
                  <div className="flex flex-wrap items-center gap-4 text-[14px] font-mono-proof text-[#5C6860]">
                    <span>
                      <strong className="text-emerald-700">{item.verifiedCount}</strong> verified
                    </span>
                    <span>
                      <strong className="text-[#C27824]">{item.partialCount}</strong> partial
                    </span>
                    <span>
                      <strong className="text-[#15201A]">{item.missingCount}</strong> missing
                    </span>
                    <span>
                      Must-haves: <strong className="text-[#15201A]">{item.mustMet}/{item.mustTotal}</strong>
                    </span>
                    {item.eligibility && (
                      <span
                        className={`inline-flex items-center gap-1 font-sans font-semibold ${
                          item.eligibility.eligible ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {item.eligibility.eligible ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <XCircle className="w-4 h-4" />
                        )}
                        {item.eligibility.eligible
                          ? `Eligible (v${item.eligibility.ruleVersion})`
                          : `Rule v${item.eligibility.ruleVersion}: ${item.eligibility.failed[0] ?? "Not eligible"}`}
                      </span>
                    )}
                  </div>

                  <Link href={`/student/companies/${item.roleId}`} className="btn-emerald">
                    <span>Open gap analysis</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </article>
            </ScrollReveal>
          );
        })}

        {companies.length === 0 && (
          <div className="studio-desk p-8 text-center space-y-2">
            <p className="text-[18px] font-bold text-[#15201A]">No campus drives scheduled yet</p>
            <p className="text-[15px] text-[#5C6860]">
              When your T&amp;P office publishes drives, they will appear here ranked by your verified skills.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
