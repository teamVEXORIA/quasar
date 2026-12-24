"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Scale,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { DossierStrip } from "@/components/DossierStrip";
import {
  AgentPipelineStepper,
  HiringFunnelChart,
  MatchScoreRing,
  SkillPoolCoverageChart,
  type RecruiterFunnelData,
  type SkillCoverageItem,
} from "@/components/RecruiterCharts";

export interface RecruiterCandidateView {
  id: string;
  name: string;
  rollNo: string;
  branch: string;
  batch: number;
  cgpa: number;
  activeBacklogs: number;
  verifiedSkills: Array<{ skillId: string; skillName: string; confidence: number }>;
  matchedSkillCount: number;
  requiredSkillCount: number;
  matchScore: number;
  meetsEligibility: boolean;
  missingMustSkills: string[];
  recommended: boolean;
  applicationStage: string | null;
}

export interface AllowedDriveOption {
  driveId: string;
  companyName: string;
  roleTitle: string;
  packageRange: string;
  minCgpa: number;
  maxBacklogs: number;
  stage: string;
}

interface RoleSummary {
  driveId: string;
  companyName: string;
  roleTitle: string;
  packageRange: string;
  minCgpa: number;
  maxBacklogs: number;
  requiredSkills: SkillCoverageItem[];
}

export function RecruiterSearchClient({
  allowedDrives,
  skillOptions,
  accessStatus,
}: {
  allowedDrives: AllowedDriveOption[];
  skillOptions: Array<{ id: string; name: string }>;
  accessStatus: string;
}) {
  const [driveId, setDriveId] = useState("");
  const [roleSummary, setRoleSummary] = useState<RoleSummary | null>(null);
  const [candidates, setCandidates] = useState<RecruiterCandidateView[]>([]);
  const [funnel, setFunnel] = useState<RecruiterFunnelData | null>(null);
  const [fairness, setFairness] = useState<{
    status: "pass" | "flagged" | "insufficient";
    summary: string;
  } | null>(null);

  const [showFilters, setShowFilters] = useState(false);
  const [branch, setBranch] = useState("All");
  const [selectedSkill, setSelectedSkill] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pipelineStep, setPipelineStep] = useState(0);
  const [runningAgent, setRunningAgent] = useState(false);
  const [proposing, setProposing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (accessStatus !== "Approved") {
    return (
      <div className="studio-desk p-8 max-w-2xl space-y-3">
        <h1 className="page-title">Access {accessStatus}</h1>
        <p className="text-[15px] text-[#5C6860]">
          Ask the T&amp;P office to approve your recruiter access before matching candidates.
        </p>
      </div>
    );
  }

  async function runAutomatedDiscovery(
    targetDriveId: string,
    opts?: { branch?: string; skill?: string }
  ) {
    if (!targetDriveId) {
      setRoleSummary(null);
      setCandidates([]);
      setFunnel(null);
      setFairness(null);
      setPipelineStep(0);
      return;
    }

    setError(null);
    setNotice(null);
    setRunningAgent(true);
    setSelectedIds([]);
    setPipelineStep(1);

    try {
      const qs = new URLSearchParams({ driveId: targetDriveId });
      const b = opts?.branch ?? branch;
      const sk = opts?.skill ?? selectedSkill;
      if (b && b !== "All") qs.set("branch", b);
      if (sk) qs.set("skills", sk);

      // Visual cadence through automation pipeline stages
      setTimeout(() => setPipelineStep(2), 180);
      const res = await fetch(`/api/recruiter/search?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Automated candidate discovery failed.");
        setPipelineStep(0);
        return;
      }

      setPipelineStep(3);
      setRoleSummary(json.roleSummary ?? null);
      setCandidates(json.candidates ?? []);
      setFunnel(json.funnel ?? null);
      setFairness(json.fairnessPreCheck ?? null);
      setTimeout(() => setPipelineStep(4), 160);
    } catch {
      setError("Network error while running automated candidate matching.");
      setPipelineStep(0);
    } finally {
      setTimeout(() => setRunningAgent(false), 260);
    }
  }

  async function handleRoleChange(nextDriveId: string) {
    setDriveId(nextDriveId);
    setBranch("All");
    setSelectedSkill("");
    await runAutomatedDiscovery(nextDriveId, { branch: "All", skill: "" });
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function runAutoShortlist() {
    if (!driveId) return;
    setError(null);
    setNotice(null);
    setProposing(true);
    try {
      const res = await fetch("/api/recruiter/auto-shortlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driveId, topN: 5 }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Auto-shortlist agent failed.");
      } else {
        setNotice(json.message ?? `Queued ${json.proposedCount} candidate(s) for officer approval.`);
        await runAutomatedDiscovery(driveId);
      }
    } catch {
      setError("Network error running auto-shortlist agent.");
    } finally {
      setProposing(false);
    }
  }

  async function proposeShortlist() {
    if (!driveId || selectedIds.length === 0) return;
    setError(null);
    setNotice(null);
    setProposing(true);
    try {
      const res = await fetch("/api/recruiter/shortlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driveId, studentIds: selectedIds }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not propose shortlist.");
      } else {
        setNotice(
          `Shortlist proposal (${json.proposedCount} candidate(s)) sent to the T&P Officer Approval Tray.`
        );
        setSelectedIds([]);
        await runAutomatedDiscovery(driveId);
      }
    } catch {
      setError("Network error proposing shortlist.");
    } finally {
      setProposing(false);
    }
  }

  return (
    <div className="space-y-6 animate-archetype-fade">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wider text-[#5C6860] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#1E4D3B]" />
            <span>Automated Discovery · Consented Verified Pool</span>
          </p>
          <h1 className="page-title mt-1">Candidate search</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/recruiter/requirement" className="btn-outline">
            <Settings2 className="w-4 h-4" />
            <span>Edit hiring info</span>
          </Link>
          {driveId && selectedIds.length > 0 && (
            <button
              type="button"
              disabled={proposing}
              onClick={proposeShortlist}
              className="btn-moondust disabled:opacity-50"
            >
              <span>Propose shortlist ({selectedIds.length})</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
          {driveId && (
            <button
              type="button"
              disabled={proposing || runningAgent}
              onClick={runAutoShortlist}
              className="btn-emerald disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              <span>{proposing ? "Running agent..." : "Auto-shortlist top 5"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Step 1: Role-First Selector Bar */}
      <section className="studio-desk p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-7 space-y-1.5">
            <label htmlFor="role-select" className="text-[13px] font-bold uppercase tracking-wide text-[#5C6860]">
              Select hiring role
            </label>
            <select
              id="role-select"
              aria-label="Select hiring role"
              value={driveId}
              onChange={(e) => handleRoleChange(e.target.value)}
              className="w-full min-h-[46px] rounded-xl border border-[#DDD6C7] bg-[#FAF9F6] px-4 text-[15px] font-semibold text-[#15201A] focus:bg-white focus:border-[#1E4D3B] focus:outline-none transition-colors"
            >
              <option value="">Choose a role (e.g. Systems Engineer, SDE, Data Scientist)...</option>
              {allowedDrives.map((d) => (
                <option key={d.driveId} value={d.driveId}>
                  {d.roleTitle} — {d.companyName} ({d.packageRange})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5 flex flex-wrap items-center justify-end gap-2.5">
            {driveId && (
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className="btn-outline"
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>{showFilters ? "Hide overrides" : "Manual overrides"}</span>
              </button>
            )}
            <Link href="/recruiter/shortlist" className="btn-moondust">
              Shortlist status
            </Link>
          </div>
        </div>

        {/* Optional Manual Overrides (collapsed by default — automation first!) */}
        {driveId && showFilters && (
          <div className="pt-4 border-t border-[#E5E0D5] grid grid-cols-1 sm:grid-cols-3 gap-3 items-end animate-archetype-fade">
            <div className="space-y-1">
              <label className="text-[12.5px] font-semibold text-[#5C6860]">Branch override</label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#DDD6C7] bg-white px-3 text-[14px]"
              >
                <option value="All">All branches</option>
                <option value="CSE">CSE</option>
                <option value="IT">IT</option>
                <option value="ECE">ECE</option>
                <option value="Mechanical">Mechanical</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[12.5px] font-semibold text-[#5C6860]">Require verified skill</label>
              <select
                value={selectedSkill}
                onChange={(e) => setSelectedSkill(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#DDD6C7] bg-white px-3 text-[14px]"
              >
                <option value="">Any required skill</option>
                {skillOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => runAutomatedDiscovery(driveId)}
              className="btn-emerald w-full"
            >
              Re-run matching
            </button>
          </div>
        )}

        {/* Live Automation Stepper */}
        <AgentPipelineStepper
          activeStep={pipelineStep}
          running={runningAgent}
          fairnessStatus={fairness?.status}
        />
      </section>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-[#EAF2EE] border border-[#C5DDD2] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[14px] font-semibold text-[#1E4D3B]">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {notice}
          </span>
          <Link href="/recruiter/shortlist" className="btn-text text-[14px] min-h-[32px]">
            View shortlist status →
          </Link>
        </div>
      )}

      {/* Role-Not-Selected Empty State */}
      {!driveId && (
        <div className="studio-card p-8 sm:p-10 text-center space-y-5">
          <div className="max-w-lg mx-auto space-y-2">
            <h2 className="text-[22px] font-extrabold text-[#15201A]">
              Pick a role to launch automated matching
            </h2>
            <p className="text-[14.5px] text-[#5C6860]">
              The agent checks consent, scores verified skills, runs an aggregate fairness check, and ranks top matches before final officer approval.
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-2.5">
            {allowedDrives.map((d) => (
              <button
                key={d.driveId}
                type="button"
                onClick={() => handleRoleChange(d.driveId)}
                className="btn-moondust rounded-full"
              >
                <span>{d.roleTitle}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Visual Funnel & Skill Pool Charts */}
      {driveId && funnel && roleSummary && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-stagger-in">
          <div className="lg:col-span-6">
            <HiringFunnelChart funnel={funnel} />
          </div>
          <div className="lg:col-span-6">
            <SkillPoolCoverageChart skills={roleSummary.requiredSkills} />
          </div>
        </div>
      )}

      {/* Aggregate Fairness Pre-Check Banner */}
      {driveId && fairness && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13.5px] font-semibold ${
            fairness.status === "flagged"
              ? "bg-[#FBF3E7] border-[#EAD4B3] text-[#9A5E19]"
              : "bg-[#EAF2EE] border-[#C5DDD2] text-[#1E4D3B]"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Scale className="w-4 h-4 shrink-0" />
            <span>{fairness.summary}</span>
          </span>
          <span className="text-[12.5px] opacity-80">
            Demographics stay hidden
          </span>
        </div>
      )}

      {/* Ranked Candidate Dossiers */}
      {driveId && (
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13.5px] font-semibold text-[#5C6860]">
              {candidates.length} consented candidate(s) ranked for{" "}
              <strong className="text-[#15201A]">{roleSummary?.roleTitle ?? "selected role"}</strong>
            </p>
            {roleSummary && (
              <span className="pill-stone text-[12.5px]">
                Min CGPA {roleSummary.minCgpa.toFixed(1)} · Max backlogs {roleSummary.maxBacklogs}
              </span>
            )}
          </div>

          {candidates.map((c) => {
            const isSelected = selectedIds.includes(c.id);
            return (
              <DossierStrip
                key={c.id}
                name={c.name}
                summary={`${c.branch} ${c.batch} · CGPA ${c.cgpa.toFixed(1)} · ${c.activeBacklogs} backlog(s) · ${c.matchedSkillCount}/${c.requiredSkillCount} role skills verified`}
                selected={isSelected}
                onSelect={() => toggleSelect(c.id)}
                reasonCodes={[
                  ...c.verifiedSkills.slice(0, 4).map((s) => ({
                    label: `${s.skillName} ${Math.round(s.confidence * 100)}%`,
                    skillId: s.skillId,
                  })),
                  ...(c.recommended ? [{ label: "Agent recommended" }] : []),
                  ...(!c.meetsEligibility ? [{ label: "Below role cutoff" }] : []),
                  ...(c.applicationStage ? [{ label: c.applicationStage.replace(/_/g, " ") }] : []),
                ]}
                actionSlot={
                  <div className="flex items-center gap-3 shrink-0">
                    <MatchScoreRing score={c.matchScore} eligible={c.meetsEligibility} />
                    <button
                      type="button"
                      onClick={() => toggleSelect(c.id)}
                      className={isSelected ? "btn-emerald" : "btn-moondust"}
                    >
                      {isSelected ? "Selected" : "Select"}
                    </button>
                  </div>
                }
              />
            );
          })}

          {candidates.length === 0 && !runningAgent && (
            <div className="studio-card p-8 text-center text-[14.5px] text-[#5C6860]">
              No consented candidates match these overrides.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
