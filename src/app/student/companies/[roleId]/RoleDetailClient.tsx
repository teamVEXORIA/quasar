"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  GitBranch,
  Map as MapIcon,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { SkillRibbon } from "@/components/SkillRibbon";
import { LedgerLine } from "@/components/LedgerLine";
import { RoleSkillBulletChart } from "@/components/StudentCharts";
import type { RoleGapAnalysis } from "@/lib/match/gap";

export interface RoleDetailPayload {
  role: {
    roleId: string;
    title: string;
    jdText: string;
    packageRange: string;
    minCgpa: number;
    maxBacklogs: number;
    companyName: string;
    contactName: string;
    contactEmail: string;
    notes: string;
  };
  drive: {
    id: string;
    stage: string;
    mode: string;
    windowStartIso: string;
    windowEndIso: string;
  } | null;
  eligibility: {
    id: string;
    eligible: boolean;
    ruleVersion: number;
    passed: string[];
    failed: string[];
    appeal: {
      id: string;
      status: string;
      message: string;
      officerNote: string | null;
    } | null;
  } | null;
  gap: RoleGapAnalysis;
  initialRoadmap: {
    id: string;
    createdAtIso: string;
    steps: RoadmapStepView[];
  } | null;
}

export interface RoadmapStepView {
  id: string;
  stepOrder: number;
  kind: string;
  skillId: string | null;
  title: string;
  producesProof: string;
  hours: number;
  dueOnIso: string;
  status: string;
  resource: {
    href?: string;
    ctaLabel?: string;
    reason?: string;
  };
}

const STEP_KIND_BADGE: Record<string, string> = {
  prove: "bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]",
  retake: "bg-rose-50 border-rose-200 text-rose-700",
  learn: "bg-amber-50 border-amber-200 text-[#C27824]",
  build: "bg-emerald-50 border-emerald-200 text-emerald-800",
};

export function RoleDetailClient({ data }: { data: RoleDetailPayload }) {
  const [roadmap, setRoadmap] = useState(data.initialRoadmap);
  const [generating, setGenerating] = useState(false);
  const [updatingStepId, setUpdatingStepId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appealState, setAppealState] = useState(data.eligibility?.appeal ?? null);
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealMessage, setAppealMessage] = useState("");
  const [appealBusy, setAppealBusy] = useState(false);
  const [appealFeedback, setAppealFeedback] = useState<string | null>(null);

  const { role, drive, gap, eligibility } = data;

  async function handleFileAppeal(e: React.FormEvent) {
    e.preventDefault();
    if (!eligibility) return;
    setError(null);
    setAppealFeedback(null);
    setAppealBusy(true);
    try {
      const res = await fetch("/api/student/appeals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decisionId: eligibility.id, message: appealMessage }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not file appeal.");
      } else {
        setAppealState({
          id: json.appealId,
          status: "pending",
          message: appealMessage,
          officerNote: null,
        });
        setAppealOpen(false);
        setAppealMessage("");
        setAppealFeedback("Appeal sent to the T&P Officer Approval Tray.");
      }
    } catch {
      setError("Network error while filing appeal.");
    } finally {
      setAppealBusy(false);
    }
  }

  async function handleGenerateRoadmap() {
    setError(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/roadmaps/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleId: role.roleId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not generate roadmap.");
      } else {
        setRoadmap({
          id: json.roadmap.id,
          createdAtIso: new Date(json.roadmap.createdAt).toISOString(),
          steps: (json.roadmap.steps as Array<Record<string, unknown>>).map((s) => ({
            id: String(s.id),
            stepOrder: Number(s.stepOrder),
            kind: String(s.kind),
            skillId: s.skillId ? String(s.skillId) : null,
            title: String(s.title),
            producesProof: String(s.producesProof),
            hours: Number(s.hours),
            dueOnIso: new Date(String(s.dueOn)).toISOString(),
            status: String(s.status),
            resource: (s.resource ?? {}) as RoadmapStepView["resource"],
          })),
        });
      }
    } catch {
      setError("Network error while generating roadmap.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleToggleStepStatus(step: RoadmapStepView) {
    const nextStatus =
      step.status === "pending"
        ? "waiting_for_proof"
        : step.status === "waiting_for_proof"
          ? "completed"
          : "pending";
    setError(null);
    setUpdatingStepId(step.id);
    try {
      const res = await fetch(`/api/roadmaps/steps/${step.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not update step status.");
      } else if (roadmap) {
        setRoadmap({
          ...roadmap,
          steps: roadmap.steps.map((s) =>
            s.id === step.id ? { ...s, status: nextStatus } : s
          ),
        });
      }
    } catch {
      setError("Network error while updating step.");
    } finally {
      setUpdatingStepId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Back link */}
      <div>
        <Link href="/student/companies" className="btn-text inline-flex items-center gap-1.5">
          <ArrowLeft className="w-4 h-4" />
          <span>All matching companies</span>
        </Link>
      </div>

      {/* Role Header & JD Reader */}
      <section className="studio-desk">
        <div className="bg-[#F5F6FA] border-b border-[#DDE1EC] px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono-proof text-[14px] font-bold uppercase tracking-wider text-[#5C6860]">
              {role.companyName}
            </span>
            {drive && (
              <span className="inline-flex items-center gap-1.5 font-mono-proof text-[14px] text-[#5C6860]">
                <Calendar className="w-4 h-4 text-[#C27824]" />
                {new Date(drive.windowStartIso).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}{" "}
                · {drive.mode}
              </span>
            )}
          </div>
          <div className="pill-emerald">
            <span className="text-[13px] text-[#4F6B5D]">Fit score</span>
            <span className="font-mono-proof text-[16px] font-extrabold text-[#1E4D3B]">
              {gap.matchScore}%
            </span>
          </div>
        </div>

        <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-5">
            <div>
              <h1 className="page-title">{role.title}</h1>
              <p className="mt-1 font-mono-proof text-[15px] text-[#1E4D3B] font-semibold">
                {role.packageRange}
              </p>
            </div>

            <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-5 space-y-2">
              <h2 className="section-heading">Job Description</h2>
              <p className="text-[16px] text-[#15201A] leading-relaxed">{role.jdText}</p>
            </div>

            <div className="space-y-2">
              <h2 className="section-heading">Required Skills Ribbon</h2>
              <SkillRibbon segments={gap.ribbonSegments} />
            </div>
          </div>

          <aside className="lg:col-span-4 space-y-4">
            <div className="studio-card p-5 space-y-2">
              <h2 className="section-heading">Drive &amp; Eligibility</h2>
              <LedgerLine label="Min CGPA" value={role.minCgpa.toFixed(1)} />
              <LedgerLine label="Max backlogs" value={String(role.maxBacklogs)} />
              <LedgerLine label="Must-haves verified" value={`${gap.mustMet} / ${gap.mustTotal}`} highlight={gap.mustMet === gap.mustTotal ? "leaf" : "default"} />
              <LedgerLine label="Recruiter contact" value={role.contactName} />
              {eligibility && (
                <div className="pt-2 space-y-2.5">
                  <div
                    className={`rounded-xl px-3.5 py-2.5 border text-[14px] font-semibold flex items-start gap-2 ${
                      eligibility.eligible
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-rose-50 border-rose-200 text-rose-700"
                    }`}
                  >
                    {eligibility.eligible ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>
                      {eligibility.eligible
                        ? `Eligible under Rule v${eligibility.ruleVersion}`
                        : `Not eligible (Rule v${eligibility.ruleVersion}): ${eligibility.failed[0] ?? "See criteria"}`}
                    </span>
                  </div>

                  {!eligibility.eligible && !appealState && (
                    <button
                      type="button"
                      onClick={() => setAppealOpen((prev) => !prev)}
                      className="btn-outline w-full text-[14px]"
                    >
                      {appealOpen ? "Cancel appeal" : "File eligibility appeal"}
                    </button>
                  )}

                  {appealOpen && (
                    <form onSubmit={handleFileAppeal} className="space-y-2">
                      <textarea
                        value={appealMessage}
                        onChange={(e) => setAppealMessage(e.target.value)}
                        rows={3}
                        required
                        minLength={10}
                        placeholder="Share updated backlog clearance or supporting proof for the T&P officer..."
                        className="w-full rounded-xl border border-[#DDD6C7] bg-white px-3 py-2 text-[14px]"
                      />
                      <button
                        type="submit"
                        disabled={appealBusy}
                        className="btn-emerald w-full disabled:opacity-60"
                      >
                        {appealBusy ? "Submitting..." : "Submit appeal to officer"}
                      </button>
                    </form>
                  )}

                  {appealState && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[14px] text-[#15201A]">
                      <p className="font-semibold text-[#C27824] capitalize">
                        Appeal {appealState.status}
                      </p>
                      {appealState.officerNote && (
                        <p className="mt-0.5 text-[#5C6860]">{appealState.officerNote}</p>
                      )}
                    </div>
                  )}

                  {appealFeedback && (
                    <p className="text-[14px] font-semibold text-emerald-700">{appealFeedback}</p>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleGenerateRoadmap}
              disabled={generating}
              className="btn-emerald w-full disabled:opacity-60"
            >
              {roadmap ? <RefreshCw className="w-4 h-4" /> : <MapIcon className="w-4 h-4" />}
              <span>
                {generating
                  ? "Building roadmap..."
                  : roadmap
                    ? "Regenerate dated roadmap"
                    : "Generate dated roadmap"}
              </span>
            </button>
            {error && <p className="text-[14px] font-semibold text-rose-700">{error}</p>}
          </aside>
        </div>
      </section>

      {/* Quantitative Bullet Chart comparing current confidence vs role targets */}
      <RoleSkillBulletChart
        roleTitle={role.title}
        skills={[
          ...gap.blocks.matched,
          ...gap.blocks.partial,
          ...gap.blocks.missing,
        ].map((sk) => ({
          skillId: sk.skillId,
          skillName: sk.skillName,
          importance: sk.importance,
          studentConfidence: sk.confidence,
          targetConfidence:
            sk.level === "strong" ? 0.85 : sk.level === "basic" ? 0.45 : 0.7,
          state: sk.state,
        }))}
      />

      {/* 4-Block Gap Analysis */}
      <section className="space-y-4">
        <div>
          <h2 className="text-[20px] font-extrabold text-[#15201A]">Gap breakdown</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Block 1: Matched */}
          <div className="studio-card p-5 space-y-3 border-emerald-200/80">
            <div className="flex items-center justify-between">
              <h3 className="section-heading text-emerald-800">1. Matched (Verified)</h3>
              <span className="font-mono-proof text-[14px] font-bold text-emerald-700">
                {gap.blocks.matched.length}
              </span>
            </div>
            {gap.blocks.matched.length === 0 ? (
              <p className="text-[15px] text-[#5C6860]">No required skills are Verified yet.</p>
            ) : (
              <div className="space-y-2.5">
                {gap.blocks.matched.map((sk) => (
                  <div
                    key={sk.skillId}
                    className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-[#15201A]">{sk.skillName}</p>
                      <p className="font-mono-proof text-[14px] text-[#5C6860]">
                        {sk.importance} · confidence {sk.confidence.toFixed(2)}
                      </p>
                    </div>
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Block 2: Partial / Needs Refresh */}
          <div className="studio-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="section-heading text-[#C27824]">2. Partly Proved / Needs Refresh</h3>
              <span className="font-mono-proof text-[14px] font-bold text-[#C27824]">
                {gap.blocks.partial.length}
              </span>
            </div>
            {gap.blocks.partial.length === 0 ? (
              <p className="text-[15px] text-[#5C6860]">No partial or expired skills for this role.</p>
            ) : (
              <div className="space-y-2.5">
                {gap.blocks.partial.map((sk) => (
                  <div
                    key={sk.skillId}
                    className="rounded-xl bg-amber-50/60 border border-amber-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-[#15201A]">{sk.skillName}</p>
                      <p className="font-mono-proof text-[14px] text-[#5C6860]">
                        {sk.importance} · {sk.state} ({sk.confidence.toFixed(2)})
                      </p>
                    </div>
                    <Link href={sk.actionHref} className="btn-text text-[14px]">
                      Prove now →
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Block 3: Missing */}
          <div className="studio-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="section-heading">3. Missing from Profile</h3>
              <span className="font-mono-proof text-[14px] font-bold text-[#5C6860]">
                {gap.blocks.missing.length}
              </span>
            </div>
            {gap.blocks.missing.length === 0 ? (
              <p className="text-[15px] text-[#5C6860]">Every required skill is already on your profile.</p>
            ) : (
              <div className="space-y-2.5">
                {gap.blocks.missing.map((sk) => (
                  <div
                    key={sk.skillId}
                    className="rounded-xl bg-[#F5F6FA] border border-[#DDE1EC] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-[#15201A]">{sk.skillName}</p>
                      <p className="text-[14px] text-[#5C6860]">
                        {sk.importance} · {sk.actionHint}
                      </p>
                    </div>
                    <Link href={sk.actionHref} className="btn-text text-[14px]">
                      Add proof →
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Block 4: Stack Adjacency */}
          <div className="studio-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="section-heading inline-flex items-center gap-1.5">
                <GitBranch className="w-4 h-4 text-[#1E4D3B]" />
                <span>4. Implied / Adjacent Skills</span>
              </h3>
              <span className="font-mono-proof text-[14px] font-bold text-[#1E4D3B]">
                {gap.blocks.adjacent.length}
              </span>
            </div>
            {gap.blocks.adjacent.length === 0 ? (
              <p className="text-[15px] text-[#5C6860]">No extra implied skills beyond the listed JD.</p>
            ) : (
              <div className="space-y-2.5">
                {gap.blocks.adjacent.map((adj) => (
                  <div
                    key={adj.skillId}
                    className="rounded-xl bg-[#F6F4EE] border border-[#E5E0D5] px-4 py-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-[#15201A]">
                        {adj.skillName}{" "}
                        <span className="font-mono-proof text-[14px] font-normal text-[#5C6860]">
                          via {adj.impliedBySkillName}
                        </span>
                      </p>
                      <span
                        className={`font-mono-proof text-[14px] font-semibold ${
                          adj.state === "verified" ? "text-emerald-700" : "text-[#C27824]"
                        }`}
                      >
                        {adj.state}
                      </span>
                    </div>
                    <p className="text-[14px] text-[#5C6860]">{adj.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Dated Roadmap */}
      <section className="studio-desk p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[22px] font-extrabold text-[#15201A]">Dated Prep Roadmap</h2>
            <p className="text-[15px] text-[#5C6860]">
              {roadmap
                ? `Generated ${new Date(roadmap.createdAtIso).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · ${roadmap.steps.filter((s) => s.status === "completed").length} of ${roadmap.steps.length} steps completed.`
                : "Generate a step-by-step plan paced to your target drive date. Each step produces new verifiable proof."}
            </p>
          </div>
          {!roadmap && (
            <button
              type="button"
              onClick={handleGenerateRoadmap}
              disabled={generating}
              className="btn-emerald disabled:opacity-60"
            >
              <MapIcon className="w-4 h-4" />
              <span>{generating ? "Building..." : "Generate roadmap"}</span>
            </button>
          )}
        </div>

        {roadmap && roadmap.steps.length === 0 && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 text-emerald-900 font-semibold">
            All role and implied skills are already Verified. You are ready for this drive!
          </div>
        )}

        {roadmap && roadmap.steps.length > 0 && (
          <div className="space-y-3">
            {roadmap.steps.map((step) => {
              const dueStr = new Date(step.dueOnIso).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
              });
              const isDone = step.status === "completed";
              const isWaiting = step.status === "waiting_for_proof";
              const badgeClass = STEP_KIND_BADGE[step.kind] ?? STEP_KIND_BADGE.learn;

              return (
                <div
                  key={step.id}
                  className={`rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4 transition-colors ${
                    isDone
                      ? "bg-emerald-50/50 border-emerald-200"
                      : "bg-white border-[#DDE1EC]"
                  }`}
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-proof text-[14px] font-bold text-[#5C6860]">
                        #{step.stepOrder}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full border text-[14px] font-semibold uppercase tracking-wide ${badgeClass}`}>
                        {step.kind}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-proof text-[14px] text-[#5C6860]">
                        <Clock className="w-3.5 h-3.5" />
                        Due {dueStr} · ~{step.hours}h
                      </span>
                    </div>
                    <h3 className={`text-[18px] font-bold ${isDone ? "line-through text-[#5C6860]" : "text-[#15201A]"}`}>
                      {step.title}
                    </h3>
                    <p className="text-[14px] text-[#5C6860]">
                      <strong className="text-[#15201A]">Produces proof:</strong> {step.producesProof}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      disabled={updatingStepId === step.id}
                      onClick={() => handleToggleStepStatus(step)}
                      className={`px-3.5 py-2 rounded-xl border text-[14px] font-semibold transition-colors cursor-pointer ${
                        isDone
                          ? "bg-emerald-700 border-emerald-700 text-white"
                          : isWaiting
                            ? "bg-amber-50 border-amber-300 text-[#C27824]"
                            : "bg-[#F6F4EE] border-[#DDD6C7] text-[#15201A] hover:border-[#1E4D3B]"
                      }`}
                    >
                      {isDone
                        ? "Completed"
                        : isWaiting
                          ? "Waiting for proof"
                          : "Mark progress"}
                    </button>
                    {step.resource?.href && (
                      <Link href={step.resource.href} className="btn-moondust">
                        <span>{step.resource.ctaLabel ?? "Open"}</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
